import { describe, expect, it } from 'vitest'
import type { Hash } from 'viem'
import { parseInvoiceText } from '../src/invoice.js'
import { ViemChainAdapter } from '../src/payments.js'
import { good, invoiceText } from './helpers.js'

describe('ViemChainAdapter transaction signing', () => {
  it('passes the wallet client local account object so viem uses eth_sendRawTransaction', async () => {
    const account = { address: '0x6199D5b0406881598A3814Fe13Dd76969b56646d' }
    let captured: Record<string, unknown> | undefined
    const walletClient = {
      account,
      chain: { id: 44005 },
      writeContract: async (args: Record<string, unknown>) => { captured = args; return `0x${'1'.repeat(64)}` as Hash },
    }
    const adapter = new ViemChainAdapter({} as never, walletClient as never, good)
    await adapter.pay(parseInvoiceText(invoiceText({ id: 'INV-SIGN-1' })), `0x${'2'.repeat(64)}` as Hash, 1n)
    expect(captured?.account).toBe(account)
    expect(captured?.type).toBe('legacy')
  })
})
