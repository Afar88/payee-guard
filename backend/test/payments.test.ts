import { describe, expect, it } from 'vitest'
import { parseInvoiceText } from '../src/invoice.js'
import { InvoiceConflictError, PaymentFailedError, PaymentRefusedError, PaymentService } from '../src/payments.js'
import { evil, good, invoiceText, MockChain, other } from './helpers.js'

describe('payment idempotency', () => {
  it('does not double-pay when concurrent retries happen', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    const invoice = parseInvoiceText(invoiceText({ id: 'INV-2001', amount: '10' }))
    const [a, b] = await Promise.all([service.pay(invoice), service.pay(invoice)])
    expect(chain.payCount).toBe(1)
    expect(a.txHash).toBe(b.txHash)
    const c = await service.pay(invoice)
    expect(chain.payCount).toBe(1)
    expect(c.status).toBe('confirmed')
  })

  it('treats 10 and 10.00 as the same amount', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    await service.pay(parseInvoiceText(invoiceText({ id: 'INV-2002', amount: '10' })))
    const again = await service.pay(parseInvoiceText(invoiceText({ id: 'INV-2002', amount: '10.00' })))
    expect(again.status).toBe('confirmed')
    expect(chain.payCount).toBe(1)
  })
})

describe('M2: reused invoice ID with different details is a conflict', () => {
  it('different payee -> conflict, no chain call', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    await service.pay(parseInvoiceText(invoiceText({ id: 'INV-9', amount: '5' })))
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-9', payee: 'Beta Co', address: other, amount: '5' })))).rejects.toThrow(InvoiceConflictError)
    expect(chain.payCount).toBe(1)
  })

  it('different amount -> conflict', async () => {
    const service = new PaymentService(new MockChain())
    await service.pay(parseInvoiceText(invoiceText({ id: 'INV-10', amount: '5' })))
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-10', amount: '50' })))).rejects.toThrow(/different amount/)
  })

  it('different registry agent ID -> conflict', async () => {
    const service = new PaymentService(new MockChain())
    await service.pay(parseInvoiceText(invoiceText({ id: 'INV-11' })))
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-11', agentId: '8' })))).rejects.toThrow(/registry agent ID/)
  })

  it('conflict is detected while the first payment is still in flight', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    const first = service.pay(parseInvoiceText(invoiceText({ id: 'INV-12', amount: '5' })))
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-12', amount: '6' })))).rejects.toThrow(InvoiceConflictError)
    await first
    expect(chain.payCount).toBe(1)
  })

  it('a failed receipt cannot be retried with different details', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    chain.nextWait = 'revert'
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-13', amount: '5' })))).rejects.toThrow(PaymentFailedError)
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-13', amount: '9' })))).rejects.toThrow(InvoiceConflictError)
  })
})

describe('M3: reverted or timed-out payments are marked failed and can be retried safely', () => {
  it('reverted tx -> failed receipt, retry pays and confirms', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    const invoice = parseInvoiceText(invoiceText({ id: 'INV-3001' }))
    chain.nextWait = 'revert'
    const error = await service.pay(invoice).catch((e) => e)
    expect(error).toBeInstanceOf(PaymentFailedError)
    expect(service.listReceipts()[0].status).toBe('failed')
    expect(service.listReceipts()[0].error).toMatch(/reverted/)
    const retried = await service.pay(invoice)
    expect(retried.status).toBe('confirmed')
    expect(retried.attempts).toBe(2)
    expect(chain.payCount).toBe(2)
    expect(service.listReceipts()).toHaveLength(1)
  })

  it('timed-out tx -> failed with a timeout reason', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    chain.nextWait = 'timeout'
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-3002' })))).rejects.toThrow(/Timed out/)
    expect(service.listReceipts()[0].status).toBe('failed')
  })

  it('timed out but actually mined -> retry sees it paid on-chain and confirms without paying again', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    const invoice = parseInvoiceText(invoiceText({ id: 'INV-3003' }))
    chain.nextWait = 'timeout-but-mined'
    await expect(service.pay(invoice)).rejects.toThrow(PaymentFailedError)
    const retried = await service.pay(invoice)
    expect(retried.status).toBe('confirmed')
    expect(chain.payCount).toBe(1)
  })

  it('tx mined but blocked on-chain (PaymentBlocked, no revert) -> failed, not confirmed', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    chain.nextWait = 'blocked'
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-3004' })))).rejects.toThrow(/Blocked on-chain/)
    expect(service.listReceipts()[0].status).toBe('failed')
  })

  it('a confirmed receipt is returned on retry, never re-paid', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    const invoice = parseInvoiceText(invoiceText({ id: 'INV-3005' }))
    await service.pay(invoice)
    await service.pay(invoice)
    expect(chain.payCount).toBe(1)
  })
})

describe('refusals', () => {
  it('H2: refuses to pay an invoice with more than one candidate wallet, without touching the chain', async () => {
    const chain = new MockChain()
    const service = new PaymentService(chain)
    const invoice = parseInvoiceText(`Invoice ID: INV-4001\nPayment wallet: ${evil}\nPayee: Acme Ltd\nPayee address: ${good}\nAmount due: 5\nRegistry ID: 7`)
    await expect(service.pay(invoice)).rejects.toThrow(PaymentRefusedError)
    const check = await service.check(invoice)
    expect(check.payable).toBe(false)
    expect(check.verdict).toBe('Refused')
    expect(chain.payCount).toBe(0)
  })

  it('non-Match verdict is refused before sending', async () => {
    const chain = new MockChain()
    chain.verdictCode = 1
    const service = new PaymentService(chain)
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-4002' })))).rejects.toThrow(/close match/)
    expect(chain.payCount).toBe(0)
  })
})

describe('session caps', () => {
  it('check reports an over-cap Match as blocked and not payable', async () => {
    const chain = new MockChain()
    chain.caps = async () => ({ invoiceCap: 1_000_000n, dailyCap: 2_000_000n, expiry: BigInt(Math.floor(Date.now() / 1000) + 3600), sessionActive: true, spentToday: 0n })
    const service = new PaymentService(chain)
    const result = await service.check(parseInvoiceText(invoiceText({ id: 'INV-CAP-1', amount: '2' })))
    expect(result.verdict).toBe('Match')
    expect(result.payable).toBe(false)
    expect(result.reason).toMatch(/per-invoice cap/)
  })

  it('pay refuses an over-cap invoice before sending a transaction', async () => {
    const chain = new MockChain()
    chain.caps = async () => ({ invoiceCap: 1_000_000n, dailyCap: 2_000_000n, expiry: BigInt(Math.floor(Date.now() / 1000) + 3600), sessionActive: true, spentToday: 0n })
    const service = new PaymentService(chain)
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-CAP-2', amount: '2' })))).rejects.toThrow(/per-invoice cap/)
    expect(chain.payCount).toBe(0)
  })

  it('pay refuses when the remaining daily cap is too small', async () => {
    const chain = new MockChain()
    chain.caps = async () => ({ invoiceCap: 10_000_000n, dailyCap: 2_000_000n, expiry: BigInt(Math.floor(Date.now() / 1000) + 3600), sessionActive: true, spentToday: 1_500_000n })
    const service = new PaymentService(chain)
    await expect(service.pay(parseInvoiceText(invoiceText({ id: 'INV-CAP-3', amount: '1' })))).rejects.toThrow(/remaining daily cap/)
    expect(chain.payCount).toBe(0)
  })
})
