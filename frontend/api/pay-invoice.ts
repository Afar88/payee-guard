const BACKEND_URL = (process.env.BACKEND_URL ?? 'https://payee-guard-api.onrender.com').replace(/\/+$/, '')
const APPROVED_NAME = 'Acme Supplies Ltd'
const APPROVED_WALLET = '0x389C7188BE95d24371cD6189AA2fda39E0305CB3'
const APPROVED_AGENT_ID = '1857'
const MAX_PUBLIC_AMOUNT = 0.01
const WINDOW_MS = 60 * 60 * 1000
const MAX_PUBLIC_PAYMENTS_PER_WINDOW = 5

const hits = new Map<string, number[]>()

type Invoice = {
  payeeName: string
  payeeAddress: string
  amount: string
  agentId: string
  injectionDetected: boolean
  extraAddresses: string[]
}

function limited(key: string) {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((time) => now - time < WINDOW_MS)
  if (recent.length >= MAX_PUBLIC_PAYMENTS_PER_WINDOW) return true
  recent.push(now)
  hits.set(key, recent)
  return false
}

async function readJson(response: Response) {
  return response.json().catch(() => ({})) as Promise<Record<string, unknown>>
}

export default async function handler(req: any, res: any) {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const key = process.env.PAY_API_KEY
  if (!key) return res.status(503).json({ error: 'Public demo payment is not configured' })

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body
  if (!body?.text && !body?.pdfBase64) return res.status(400).json({ error: 'Provide invoice text or pdfBase64' })

  const checkResponse = await fetch(`${BACKEND_URL}/api/check-invoice`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const check = await readJson(checkResponse)
  if (!checkResponse.ok) return res.status(checkResponse.status).json(check)
  const invoice = check.invoice as Invoice | undefined
  const amount = Number(invoice?.amount)
  const exactApproved = invoice
    && check.verdict === 'Match'
    && check.payable === true
    && invoice.payeeName === APPROVED_NAME
    && invoice.payeeAddress.toLowerCase() === APPROVED_WALLET.toLowerCase()
    && String(invoice.agentId) === APPROVED_AGENT_ID
    && Number.isFinite(amount)
    && amount > 0
    && amount <= MAX_PUBLIC_AMOUNT
    && !invoice.injectionDetected
    && invoice.extraAddresses.length === 0
  if (!exactApproved) {
    return res.status(422).json({ error: `Public demo payments are limited to exact approved Acme invoices of at most ${MAX_PUBLIC_AMOUNT} tUSD8` })
  }

  const ip = String(req.headers['x-forwarded-for'] ?? 'unknown').split(',')[0].trim()
  if (limited(`ip:${ip}`) || limited('global')) {
    return res.status(429).json({ error: 'Public demo payment rate limit reached; use check-only or retry later' })
  }

  const payResponse = await fetch(`${BACKEND_URL}/api/pay-invoice`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  })
  const receipt = await readJson(payResponse)
  return res.status(payResponse.status).json(receipt)
}
