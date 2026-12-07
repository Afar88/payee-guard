const BACKEND_URL = (process.env.BACKEND_URL ?? 'https://payee-guard-api.onrender.com').replace(/\/+$/, '')

export default async function handler(req: any, res: any) {
  res.setHeader('cache-control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})
  const response = await fetch(`${BACKEND_URL}/api/check-invoice`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  })
  const data = await response.text()
  res.status(response.status).setHeader('content-type', response.headers.get('content-type') ?? 'application/json').send(data)
}
