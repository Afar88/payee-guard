import { describe, expect, it } from 'vitest'
import { buildSessionArgs, parseExpiry } from '../src/sessionConfig.js'

const now = Date.parse('2026-12-07T00:00:00Z') / 1000
const base = {
  agent: '0x000000000000000000000000000000000000a6e7',
  invoiceCap: '2',
  dailyCap: '5.5',
  expiry: '2026-12-31T23:59:59Z',
  payees: [{ name: '  Acme   Ltd ', wallet: '0x1234567890abcdef1234567890abcdef12345678', agentId: 7 }],
}

describe('L2: configureSession JSON config', () => {
  it('builds args in contract order with 6-decimal caps', () => {
    const [agent, dailyCap, invoiceCap, expiry, payees] = buildSessionArgs(base, now)
    expect(agent).toBe('0x000000000000000000000000000000000000A6e7')
    expect(dailyCap).toBe(5_500_000n)
    expect(invoiceCap).toBe(2_000_000n)
    expect(expiry).toBe(BigInt(Date.parse('2026-12-31T23:59:59Z') / 1000))
    expect(payees).toEqual([{ name: 'Acme Ltd', wallet: '0x1234567890AbcdEF1234567890aBcdef12345678', agentId: 7n }])
  })

  it('accepts unix-seconds expiry', () => { expect(parseExpiry(now + 60, now)).toBe(BigInt(now + 60)) })

  it.each([
    [{ expiry: '2026-01-01T00:00:00Z' }, /past/],
    [{ agent: '0x123' }, /agent is not a valid address/],
    [{ invoiceCap: '10' }, /invoiceCap must not be larger/],
    [{ dailyCap: '0' }, /greater than 0/],
    [{ invoiceCap: '1.1234567' }, /at most 6 decimals/],
    [{ payees: [] }, /non-empty/],
    [{ payees: [{ name: 'A', wallet: '0x0000000000000000000000000000000000000000', agentId: 1 }] }, /zero address/],
    [{ payees: [{ name: 'A', wallet: '0x1234567890abcdef1234567890abcdef12345678', agentId: 'x' }] }, /whole number/],
    [{ payees: [base.payees[0], { ...base.payees[0], name: 'acme ltd' }] }, /listed twice/],
  ])('rejects bad config %#', (patch, error) => {
    expect(() => buildSessionArgs({ ...base, ...patch } as typeof base, now)).toThrow(error)
  })
})
