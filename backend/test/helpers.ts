import type { Hash } from 'viem'
import type { ChainAdapter } from '../src/payments.js'

export const good = '0x1234567890AbcdEF1234567890aBcdef12345678'
export const evil = '0x9999999999999999999999999999999999999999'
export const other = '0x00000000000000000000000000000000000000b7'

export function invoiceText(overrides: { id?: string | null; payee?: string; address?: string; amount?: string; agentId?: string; extra?: string } = {}) {
  const lines = [
    overrides.id === null ? '' : `Invoice ID: ${overrides.id ?? 'INV-1042'}`,
    `Payee: ${overrides.payee ?? 'Acme Ltd'}`,
    `Payee address: ${overrides.address ?? good}`,
    `Amount due: ${overrides.amount ?? '42.50'} tUSD8`,
    `Registry ID: ${overrides.agentId ?? '7'}`,
    overrides.extra ?? '',
  ]
  return lines.filter(Boolean).join('\n')
}

/** In-memory chain: verdict always Match unless set, pays once per invoice hash. */
export class MockChain implements ChainAdapter {
  payCount = 0
  verdictCode = 2
  paidHashes = new Set<string>()
  /** what the next wait() does */
  nextWait: 'success' | 'revert' | 'timeout' | 'blocked' | 'timeout-but-mined' = 'success'
  private lastHash?: Hash
  async verdict() { return this.verdictCode }
  async caps() { return { invoiceCap: 1_000_000_000n, dailyCap: 2_000_000_000n, expiry: BigInt(Math.floor(Date.now() / 1000) + 3600), sessionActive: true, spentToday: 0n } }
  async pay(_invoice: unknown, invoiceHash: Hash): Promise<Hash> {
    this.payCount += 1
    this.lastHash = invoiceHash
    await new Promise((resolve) => setTimeout(resolve, 10))
    return (`0x${this.payCount.toString(16).padStart(64, '0')}`) as Hash
  }
  async wait() {
    const mode = this.nextWait
    this.nextWait = 'success'
    if (mode === 'revert') throw new Error('Transaction reverted')
    if (mode === 'timeout') throw new Error('Timed out while waiting for transaction')
    if (mode === 'timeout-but-mined') { this.paidHashes.add(this.lastHash!); throw new Error('Timed out while waiting for transaction') }
    if (mode === 'blocked') return
    this.paidHashes.add(this.lastHash!)
  }
  async isPaid(hash: Hash) { return this.paidHashes.has(hash) }
}
