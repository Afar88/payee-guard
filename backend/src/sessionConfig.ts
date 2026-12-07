import { getAddress, isAddress, parseUnits, type Address } from 'viem'

/** Shape of the JSON file read by `npm run configure-session`. Caps are tUSD8 amounts as decimal strings (6 decimals on-chain). */
export type SessionConfigFile = {
  agent: string
  invoiceCap: string | number
  dailyCap: string | number
  /** ISO date/time ("2026-12-31T23:59:59Z") or unix seconds */
  expiry: string | number
  payees: { name: string; wallet: string; agentId: string | number }[]
}

export type SessionArgs = readonly [Address, bigint, bigint, bigint, readonly { name: string; wallet: Address; agentId: bigint }[]]

function units(label: string, value: string | number): bigint {
  const text = String(value).trim()
  if (!/^\d+(\.\d{1,6})?$/.test(text)) throw new Error(`${label} must be a positive tUSD8 amount with at most 6 decimals, got "${text}"`)
  const parsed = parseUnits(text, 6)
  if (parsed <= 0n) throw new Error(`${label} must be greater than 0`)
  return parsed
}

function address(label: string, value: string): Address {
  if (typeof value !== 'string' || !isAddress(value, { strict: false })) throw new Error(`${label} is not a valid address: ${value}`)
  if (/^0x0{40}$/i.test(value)) throw new Error(`${label} must not be the zero address`)
  return getAddress(value)
}

export function parseExpiry(value: string | number, nowSeconds = Math.floor(Date.now() / 1000)): bigint {
  let seconds: number
  if (typeof value === 'number' || /^\d+$/.test(String(value).trim())) seconds = Number(value)
  else {
    const ms = Date.parse(String(value))
    if (Number.isNaN(ms)) throw new Error(`expiry is not a valid date or unix timestamp: ${value}`)
    seconds = Math.floor(ms / 1000)
  }
  if (seconds <= nowSeconds) throw new Error(`expiry ${new Date(seconds * 1000).toISOString()} is in the past`)
  if (seconds >= 2 ** 64) throw new Error('expiry does not fit in uint64')
  return BigInt(seconds)
}

/** Validates the JSON config and returns the exact configureSession(agent, dailyCap, invoiceCap, expiry, payees) arguments. */
export function buildSessionArgs(config: SessionConfigFile, nowSeconds?: number): SessionArgs {
  if (!config || typeof config !== 'object') throw new Error('config must be a JSON object')
  const agent = address('agent', config.agent)
  const invoiceCap = units('invoiceCap', config.invoiceCap)
  const dailyCap = units('dailyCap', config.dailyCap)
  if (invoiceCap > dailyCap) throw new Error('invoiceCap must not be larger than dailyCap')
  const expiry = parseExpiry(config.expiry, nowSeconds)
  if (!Array.isArray(config.payees) || config.payees.length === 0) throw new Error('payees must be a non-empty array')
  const seen = new Set<string>()
  const payees = config.payees.map((payee, i) => {
    const name = String(payee?.name ?? '').replace(/\s+/g, ' ').trim()
    if (!name) throw new Error(`payees[${i}].name is required`)
    const key = name.toLowerCase()
    if (seen.has(key)) throw new Error(`payees[${i}].name "${name}" is listed twice (the contract keys payees by name)`)
    seen.add(key)
    const idText = String(payee.agentId ?? '').trim()
    if (!/^\d+$/.test(idText)) throw new Error(`payees[${i}].agentId must be a whole number`)
    return { name, wallet: address(`payees[${i}].wallet`, payee.wallet), agentId: BigInt(idText) }
  })
  // Contract argument order: configureSession(agent, dailyCap, invoiceCap, expiry, payees)
  return [agent, dailyCap, invoiceCap, expiry, payees] as const
}
