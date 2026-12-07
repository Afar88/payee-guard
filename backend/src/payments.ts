import { createPublicClient, createWalletClient, formatUnits, http, keccak256, parseUnits, stringToHex, type Address, type Hash, type PublicClient, type WalletClient } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { payeeGuardAbi } from './payeeGuardAbi.js'
import type { ParsedInvoice } from './invoice.js'

export type ReceiptStatus = 'submitted' | 'confirmed' | 'failed'

export type Receipt = {
  invoiceId: string
  invoiceHash: Hash
  payeeName: string
  payee: Address
  agentId: string
  amount: string
  verdict: 'Match'
  txHash: Hash
  status: ReceiptStatus
  /** why a payment failed (reverted, timed out, blocked on-chain); a failed receipt can be retried safely */
  error?: string
  attempts: number
  createdAt: string
  updatedAt: string
}

/** Thrown when an invoice ID is reused with a different payee, amount or registry agent ID. */
export class InvoiceConflictError extends Error {
  readonly code = 'INVOICE_CONFLICT'
  constructor(message: string) { super(message); this.name = 'InvoiceConflictError' }
}

/** Thrown when the parser refused the invoice (e.g. several candidate wallets) or the verdict is not Match. */
export class PaymentRefusedError extends Error {
  readonly code = 'PAYMENT_REFUSED'
  constructor(message: string) { super(message); this.name = 'PaymentRefusedError' }
}

/** Thrown when a submitted transaction reverted, timed out, or was blocked on-chain. The receipt is marked failed and a retry is allowed. */
export class PaymentFailedError extends Error {
  readonly code = 'PAYMENT_FAILED'
  constructor(message: string, readonly receipt: Receipt) { super(message); this.name = 'PaymentFailedError' }
}

export type SessionCaps = { invoiceCap: bigint; dailyCap: bigint; expiry: bigint; sessionActive: boolean; spentToday: bigint }

export interface ChainAdapter {
  verdict(invoice: ParsedInvoice): Promise<number>
  caps(): Promise<SessionCaps>
  pay(invoice: ParsedInvoice, invoiceHash: Hash, amountUnits: bigint): Promise<Hash>
  /** resolves when mined successfully; rejects on revert or timeout */
  wait(hash: Hash): Promise<void>
  isPaid(invoiceHash: Hash): Promise<boolean>
}

export class ViemChainAdapter implements ChainAdapter {
  constructor(private publicClient: PublicClient, private walletClient: WalletClient, private contract: Address, private timeoutMs = 120_000) {}
  verdict(invoice: ParsedInvoice) {
    return this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'verdict', args: [invoice.payeeName, invoice.payeeAddress, invoice.agentId] }).then(Number)
  }
  async pay(invoice: ParsedInvoice, invoiceHash: Hash, amountUnits: bigint) {
    // Aevum tooling uses legacy (type 0) transactions, like the starter kit.
    return this.walletClient.writeContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'payInvoice', args: [invoiceHash, invoice.payeeName, invoice.payeeAddress, invoice.agentId, amountUnits], account: this.walletClient.account!, chain: this.walletClient.chain, type: 'legacy' })
  }
  async caps(): Promise<SessionCaps> {
    const day = BigInt(Math.floor(Date.now() / 86_400_000))
    const [invoiceCap, dailyCap, expiry, sessionActive, spentToday] = await Promise.all([
      this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'invoiceCap' }),
      this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'dailyCap' }),
      this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'expiry' }),
      this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'sessionActive' }),
      this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'spentByDay', args: [day] }),
    ])
    return { invoiceCap, dailyCap, expiry, sessionActive, spentToday }
  }
  async wait(hash: Hash) {
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash, timeout: this.timeoutMs, retryCount: 12, retryDelay: 1_500 })
    if (receipt.status !== 'success') throw new Error('Transaction reverted')
  }
  isPaid(invoiceHash: Hash) {
    return this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'paidInvoices', args: [invoiceHash] })
  }
}

export const aevumTestnet = (rpcUrl: string) => ({ id: 44005, name: 'QDay Aevum Testnet', nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } }) as const

export function makeAevumClients(rpcUrl: string, privateKey: `0x${string}`) {
  const chain = aevumTestnet(rpcUrl)
  const account = privateKeyToAccount(privateKey)
  return {
    account,
    publicClient: createPublicClient({ chain, transport: http(rpcUrl) }),
    walletClient: createWalletClient({ chain, transport: http(rpcUrl), account }),
  }
}

export function invoiceHash(invoiceId: string): Hash {
  return keccak256(stringToHex(invoiceId))
}

type Fingerprint = { payee: string; units: bigint; agentId: string }

function fingerprint(invoice: ParsedInvoice): Fingerprint {
  return { payee: invoice.payeeAddress.toLowerCase(), units: parseUnits(invoice.amount, 6), agentId: invoice.agentId.toString() }
}

function sameDetails(a: Fingerprint, b: Fingerprint) {
  return a.payee === b.payee && a.units === b.units && a.agentId === b.agentId
}

function conflict(invoiceId: string, previous: Fingerprint, next: Fingerprint) {
  const diffs: string[] = []
  if (previous.payee !== next.payee) diffs.push('payee')
  if (previous.units !== next.units) diffs.push('amount')
  if (previous.agentId !== next.agentId) diffs.push('registry agent ID')
  return new InvoiceConflictError(`Invoice ID ${invoiceId} was already used with a different ${diffs.join(' and ')}; refusing to treat it as the same invoice.`)
}

function errorText(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /timed? ?out|timeout/i.test(message) ? `Timed out waiting for confirmation: ${message}` : message
}

export class PaymentService {
  private receipts = new Map<string, Receipt>()
  private fingerprints = new Map<string, Fingerprint>()
  private pending = new Map<string, { details: Fingerprint; job: Promise<Receipt> }>()
  constructor(private chain: ChainAdapter) {}

  async check(invoice: ParsedInvoice) {
    if (invoice.refusalReason) {
      return { invoice, verdict: 'Refused' as const, verdictCode: null, payable: false, reason: invoice.refusalReason, warnings: invoice.warnings }
    }
    const verdictCode = await this.chain.verdict(invoice)
    const verdict = verdictCode === 2 ? 'Match' : verdictCode === 1 ? 'CloseMatch' : 'NoMatch'
    const capReason = verdictCode === 2 ? await this.capViolation(invoice) : undefined
    return { invoice, verdict, verdictCode, payable: verdictCode === 2 && !capReason, reason: capReason, warnings: invoice.warnings }
  }

  async pay(invoice: ParsedInvoice): Promise<Receipt> {
    if (invoice.refusalReason) throw new PaymentRefusedError(`Payment refused: ${invoice.refusalReason}`)
    const details = fingerprint(invoice)
    const id = invoice.invoiceId

    const running = this.pending.get(id)
    if (running) {
      if (!sameDetails(running.details, details)) throw conflict(id, running.details, details)
      return running.job
    }
    const known = this.fingerprints.get(id)
    if (known && !sameDetails(known, details)) throw conflict(id, known, details)
    const existing = this.receipts.get(id)
    if (existing && existing.status !== 'failed') return existing

    const job = this.payFresh(invoice, existing)
    this.pending.set(id, { details, job })
    try { return await job } finally { this.pending.delete(id) }
  }

  private async capViolation(invoice: ParsedInvoice): Promise<string | undefined> {
    const caps = await this.chain.caps()
    if (!caps.sessionActive) return 'agent session is inactive'
    if (Number(caps.expiry) * 1000 <= Date.now()) return 'agent session is expired'
    const amountUnits = parseUnits(invoice.amount, 6)
    if (amountUnits > caps.invoiceCap) return `amount ${formatUnits(amountUnits, 6)} tUSD8 exceeds the per-invoice cap of ${formatUnits(caps.invoiceCap, 6)} tUSD8`
    if (caps.spentToday + amountUnits > caps.dailyCap) return `amount ${formatUnits(amountUnits, 6)} tUSD8 exceeds the remaining daily cap of ${formatUnits(caps.dailyCap > caps.spentToday ? caps.dailyCap - caps.spentToday : 0n, 6)} tUSD8`
    return undefined
  }

  private async payFresh(invoice: ParsedInvoice, previous: Receipt | undefined): Promise<Receipt> {
    const hash = invoiceHash(invoice.invoiceId)
    // Safe retry: a previous attempt may have timed out but still been mined. Check the chain first.
    if (await this.chain.isPaid(hash)) {
      if (previous) {
        previous.status = 'confirmed'
        previous.error = undefined
        previous.updatedAt = new Date().toISOString()
        return previous
      }
      throw new PaymentRefusedError('Invoice is already paid on-chain')
    }
    const verdictCode = await this.chain.verdict(invoice)
    if (verdictCode !== 2) throw new PaymentRefusedError(`Payment blocked: ${verdictCode === 1 ? 'close match' : 'no match'}`)
    const capReason = await this.capViolation(invoice)
    if (capReason) throw new PaymentRefusedError(`Payment blocked: ${capReason}`)
    const amountUnits = parseUnits(invoice.amount, 6)
    const txHash = await this.chain.pay(invoice, hash, amountUnits)
    const now = new Date().toISOString()
    const receipt: Receipt = {
      invoiceId: invoice.invoiceId, invoiceHash: hash, payeeName: invoice.payeeName, payee: invoice.payeeAddress, agentId: invoice.agentId.toString(),
      amount: invoice.amount, verdict: 'Match', txHash, status: 'submitted', attempts: (previous?.attempts ?? 0) + 1,
      createdAt: previous?.createdAt ?? now, updatedAt: now,
    }
    this.receipts.set(invoice.invoiceId, receipt)
    this.fingerprints.set(invoice.invoiceId, fingerprint(invoice))
    try {
      await this.chain.wait(txHash)
      // payInvoice returns without reverting when the on-chain verdict blocks the payment, so confirm it really paid.
      if (!(await this.chain.isPaid(hash))) throw new Error('Blocked on-chain: the contract emitted PaymentBlocked and did not pay')
    } catch (error) {
      receipt.status = 'failed'
      receipt.error = errorText(error)
      receipt.updatedAt = new Date().toISOString()
      throw new PaymentFailedError(`Payment failed: ${receipt.error}. Marked failed; retrying is safe because the contract rejects a second payment for the same invoice.`, receipt)
    }
    receipt.status = 'confirmed'
    receipt.updatedAt = new Date().toISOString()
    return receipt
  }

  listReceipts() { return [...this.receipts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }
}
