import express from 'express'
import { parseInvoiceInput } from './invoice.js'
import type { PaymentService } from './payments.js'

export function makeApp(payments: PaymentService) {
  const app = express()
  app.use(express.json({ limit: '5mb' }))

  app.post('/api/check-invoice', async (req, res) => {
    try {
      const invoice = await parseInvoiceInput(req.body)
      res.json(await payments.check(invoice))
    } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid invoice' }) }
  })

  app.post('/api/pay-invoice', async (req, res) => {
    try {
      const invoice = await parseInvoiceInput(req.body)
      res.json(await payments.pay(invoice))
    } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Payment failed' }) }
  })

  app.get('/api/receipts', (_req, res) => res.json({ receipts: payments.listReceipts() }))
  app.get('/health', (_req, res) => res.json({ ok: true }))
  return app
}
