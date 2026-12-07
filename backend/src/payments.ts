import { createPublicClient, createWalletClient, http, keccak256, parseUnits, stringToHex, type Address, type Hash, type PublicClient, type WalletClient } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { payeeGuardAbi } from './payeeGuardAbi.js'
import type { ParsedInvoice } from './invoice.js'

export type Receipt = {
  invoiceId: string
  invoiceHash: Hash
  payee: Address
  amount: string
  verdict: 'Match'
  txHash: Hash
  status: 'submitted' | 'confirmed'
  createdAt: string
}

export interface ChainAdapter {
  verdict(invoice: ParsedInvoice): Promise<number>
  pay(invoice: ParsedInvoice, invoiceHash: Hash, amountUnits: bigint): Promise<Hash>
  wait(hash: Hash): Promise<void>
  isPaid(invoiceHash: Hash): Promise<boolean>
}

export class ViemChainAdapter implements ChainAdapter {
  constructor(private publicClient: PublicClient, private walletClient: WalletClient, private contract: Address, private account: Address) {}
  verdict(invoice: ParsedInvoice) {
    return this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'verdict', args: [invoice.payeeName, invoice.payeeAddress, invoice.agentId] }).then(Number)
  }
  async pay(invoice: ParsedInvoice, invoiceHash: Hash, amountUnits: bigint) {
    return this.walletClient.writeContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'payInvoice', args: [invoiceHash, invoice.payeeName, invoice.payeeAddress, invoice.agentId, amountUnits], account: this.account, chain: undefined })
  }
  async wait(hash: Hash) {
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash, timeout: 120_000, retryCount: 12, retryDelay: 1_500 })
    if (receipt.status !== 'success') throw new Error('Transaction reverted')
  }
  isPaid(invoiceHash: Hash) {
    return this.publicClient.readContract({ address: this.contract, abi: payeeGuardAbi, functionName: 'paidInvoices', args: [invoiceHash] })
  }
}

export function makeAevumClients(rpcUrl: string, privateKey: `0x${string}`) {
  const chain = { id: 44005, name: 'QDay Aevum Testnet', nativeCurrency: { name: 'tQDAY', symbol: 'tQDAY', decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } } as const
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

export class PaymentService {
  private receipts = new Map<string, Receipt>()
  private pending = new Map<string, Promise<Receipt>>()
  constructor(private chain: ChainAdapter) {}

  async check(invoice: ParsedInvoice) {
    const verdictCode = await this.chain.verdict(invoice)
    const verdict = verdictCode === 2 ? 'Match' : verdictCode === 1 ? 'CloseMatch' : 'NoMatch'
    return { invoice, verdict, verdictCode, payable: verdictCode === 2, warnings: invoice.warnings }
  }

  async pay(invoice: ParsedInvoice): Promise<Receipt> {
    const hash = invoiceHash(invoice.invoiceId)
    const existing = this.receipts.get(invoice.invoiceId)
    if (existing) return existing
    const running = this.pending.get(invoice.invoiceId)
    if (running) return running
    const job = this.payFresh(invoice, hash)
    this.pending.set(invoice.invoiceId, job)
    try { return await job } finally { this.pending.delete(invoice.invoiceId) }
  }

  private async payFresh(invoice: ParsedInvoice, hash: Hash): Promise<Receipt> {
    if (await this.chain.isPaid(hash)) throw new Error('Invoice is already paid on-chain')
    const verdictCode = await this.chain.verdict(invoice)
    if (verdictCode !== 2) throw new Error(`Payment blocked: ${verdictCode === 1 ? 'close match' : 'no match'}`)
    const amountUnits = parseUnits(invoice.amount, 6)
    const txHash = await this.chain.pay(invoice, hash, amountUnits)
    const receipt: Receipt = { invoiceId: invoice.invoiceId, invoiceHash: hash, payee: invoice.payeeAddress, amount: invoice.amount, verdict: 'Match', txHash, status: 'submitted', createdAt: new Date().toISOString() }
    this.receipts.set(invoice.invoiceId, receipt)
    await this.chain.wait(txHash)
    receipt.status = 'confirmed'
    return receipt
  }

  listReceipts() { return [...this.receipts.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }
}
