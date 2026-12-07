/**
 * Local demo server with an in-memory chain (no keys, no RPC, no transactions).
 *   npm run demo        -> http://localhost:8787, API key "demo-key"
 * The fake chain approves exactly one payee: "Acme Ltd" / 0x1234567890AbcdEF1234567890aBcdef12345678 / registry ID 7,
 * mirroring PayeeGuard's verdicts (same name + other wallet = CloseMatch, unknown = NoMatch).
 */
import type { Hash } from 'viem'
import { makeApp } from './app.js'
import type { ParsedInvoice } from './invoice.js'
import { PaymentService, type ChainAdapter } from './payments.js'

const APPROVED = { name: 'acme ltd', wallet: '0x1234567890abcdef1234567890abcdef12345678', agentId: 7n }

class DemoChain implements ChainAdapter {
  private paid = new Set<string>()
  private last?: Hash
  private count = 0
  async caps() { return { invoiceCap: 1_000_000_000n, dailyCap: 2_000_000_000n, expiry: BigInt(Math.floor(Date.now() / 1000) + 3600), sessionActive: true, spentToday: 0n } }
  async verdict(invoice: ParsedInvoice) {
    const name = invoice.payeeName.toLowerCase().replace(/\s+/g, ' ').trim()
    const wallet = invoice.payeeAddress.toLowerCase()
    if (name === APPROVED.name && wallet === APPROVED.wallet && invoice.agentId === APPROVED.agentId) return 2
    if (name === APPROVED.name || wallet === APPROVED.wallet) return 1
    return 0
  }
  async pay(_invoice: ParsedInvoice, invoiceHash: Hash): Promise<Hash> {
    this.last = invoiceHash
    this.count += 1
    return `0x${'d'.repeat(56)}${this.count.toString(16).padStart(8, '0')}` as Hash
  }
  async wait() { if (this.last) this.paid.add(this.last) }
  async isPaid(hash: Hash) { return this.paid.has(hash) }
}

const port = Number(process.env.PORT ?? 8787)
const apiKey = process.env.PAY_API_KEY || 'demo-key'
const corsOrigins = (process.env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean)
makeApp(new PaymentService(new DemoChain()), { apiKey, corsOrigins }).listen(port, () => {
  console.log(`payee-guard DEMO (in-memory chain, nothing on-chain) on http://localhost:${port}`)
  console.log(`pay-invoice API key: ${apiKey === 'demo-key' ? 'demo-key' : '(from PAY_API_KEY)'}`)
})
