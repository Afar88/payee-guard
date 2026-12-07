import { timingSafeEqual } from 'node:crypto'
import express, { type NextFunction, type Request, type Response } from 'express'
import { parseInvoiceInput } from './invoice.js'
import { InvoiceConflictError, PaymentFailedError, PaymentRefusedError, type PaymentService } from './payments.js'

export type AppOptions = {
  /** Shared secret required on POST /api/pay-invoice as `Authorization: Bearer <key>` or `X-API-Key: <key>`. When unset, paying is disabled (fail closed). */
  apiKey?: string
  /** Browser origins allowed to call the API (exact match, e.g. https://payee-guard.netlify.app). */
  corsOrigins?: string[]
}

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? '').split(',').map((origin) => origin.trim().replace(/\/+$/, '')).filter(Boolean)
}

export function optionsFromEnv(env: NodeJS.ProcessEnv = process.env): AppOptions {
  return { apiKey: env.PAY_API_KEY?.trim() || undefined, corsOrigins: parseOrigins(env.CORS_ALLOWED_ORIGINS) }
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

function presentedKey(req: Request): string | undefined {
  const auth = req.header('authorization')
  const bearer = auth?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
  return bearer || req.header('x-api-key')?.trim() || undefined
}

export function makeApp(payments: PaymentService, options: AppOptions = {}) {
  const app = express()
  // ParsedInvoice.agentId is a bigint, which JSON.stringify cannot serialize; send it as a string.
  app.set('json replacer', (_key: string, value: unknown) => (typeof value === 'bigint' ? value.toString() : value))
  const allowed = new Set(options.corsOrigins ?? [])

  // CORS allowlist. Requests without an Origin header (curl, server-to-server) are not browser requests and pass through.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.header('origin')
    if (!origin) return next()
    res.setHeader('Vary', 'Origin')
    if (!allowed.has(origin.replace(/\/+$/, ''))) {
      return res.status(403).json({ error: 'Origin not allowed' })
    }
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key')
    res.setHeader('Access-Control-Max-Age', '600')
    if (req.method === 'OPTIONS') return res.status(204).end()
    next()
  })

  app.use(express.json({ limit: '5mb' }))

  const requireApiKey = (req: Request, res: Response, next: NextFunction) => {
    if (!options.apiKey) return res.status(503).json({ error: 'Paying is disabled: PAY_API_KEY is not set on the server' })
    const key = presentedKey(req)
    if (!key || !safeEqual(key, options.apiKey)) {
      res.setHeader('WWW-Authenticate', 'Bearer')
      return res.status(401).json({ error: 'Missing or invalid API key' })
    }
    next()
  }

  app.post('/api/check-invoice', async (req, res) => {
    try {
      const invoice = await parseInvoiceInput(req.body)
      res.json(await payments.check(invoice))
    } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Invalid invoice' }) }
  })

  app.post('/api/pay-invoice', requireApiKey, async (req, res) => {
    try {
      const invoice = await parseInvoiceInput(req.body)
      res.json(await payments.pay(invoice))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Payment failed'
      if (error instanceof InvoiceConflictError) return res.status(409).json({ error: message, code: error.code })
      if (error instanceof PaymentRefusedError) return res.status(422).json({ error: message, code: error.code })
      if (error instanceof PaymentFailedError) return res.status(502).json({ error: message, code: error.code, receipt: error.receipt, retryable: true })
      res.status(400).json({ error: message })
    }
  })

  app.get('/api/receipts', (_req, res) => res.json({ receipts: payments.listReceipts() }))
  app.get('/health', (_req, res) => res.json({ ok: true }))
  return app
}
