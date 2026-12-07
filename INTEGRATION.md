# Payee Guard integration notes

Aevum testnet chain ID `44005`, RPC `https://rpc-test.qday.info`.

On-chain registry checked on 2026-12-07:
`0xF45E7f39Caba1d2055f613970575a7e7069636Be` is an EIP-1967 proxy. It answers `getVersion()` as `2.0.0`, supports ERC-721 (`0x80ac58cd`), and exposes the ERC-8004-style `ownerOf(uint256)` and `getAgentWallet(uint256)` used by `PayeeGuard`.

## Contracts

```bash
cd contracts
forge test
forge script script/Deploy.s.sol --rpc-url https://rpc-test.qday.info --broadcast --legacy --account aevum-deployer
```

Never put deployer keys in files. Import a test-only key with `cast wallet import aevum-deployer --interactive`.

Aevum tooling uses legacy (type 0) transactions, so deploy with `--legacy`; the backend and configure script send `type: 'legacy'`.

After deployment, the owner configures the agent session with `configureSession(agent, dailyCap, invoiceCap, expiry, payees)`. Amounts are tUSD8 base units (6 decimals). Each payee input is `(name,wallet,agentId)`. Use `npm run configure-session -w backend -- session.json` (see `backend/session.example.json`; `--dry-run` validates and prints the args without sending).

`PayeeGuard` pays only when all of these are true:

- caller is the configured agent and session is active/unexpired
- invoice ID has not been paid
- amount is within invoice and daily caps
- name, wallet, and registry agent ID exactly match an owner-approved payee
- registry `getAgentWallet(agentId)` or `ownerOf(agentId)` equals the invoice wallet

Wrong address for a known name, or a lookalike address (4 or more of the first 6, or 4 or more of the last 6, hex characters matching an approved wallet in position), is `CloseMatch` and cannot be paid. Unknown payees are `NoMatch` and cannot be paid.

A blocked verdict does not revert: `payInvoice` emits `PaymentBlocked` and returns `false` with no state change, so blocks show on the explorer. Caller, expiry, already-paid and cap failures revert. `transferOwnership` emits `OwnershipTransferred`.

The contract must hold enough tUSD8 to pay invoices. The owner can recover unused tokens with `recoverToken`.

## Backend

```bash
cd backend
npm install
npm test
npm run build
cp .env.example .env   # fill server-side values locally; never commit .env
npm run build && node --env-file=.env dist/server.js
npm run demo           # in-memory chain, no keys, API key demo-key
```

API:

- `POST /api/check-invoice` with `{ "text": "..." }` or `{ "pdfBase64": "..." }`
- `POST /api/pay-invoice` with the same body, plus `Authorization: Bearer $PAY_API_KEY` (or `X-API-Key`). Browser origins must be in `CORS_ALLOWED_ORIGINS`.
- `GET /api/receipts`

The parser is deterministic. Invoice text is data only: the payee wallet comes only from a labelled payee field, agent-directed or instruction-like lines are flagged in `warnings`/`injectionDetected` and excluded from extraction, and an invoice with more than one candidate wallet is refused (no payment proposed). Invoice IDs must match a real pattern, otherwise a deterministic `AUTO-` hash of payee, amount and date is used. Payments are idempotent in memory per invoice ID (a reused ID with different payee/amount/agent ID is a 409 conflict; failed payments are marked `failed` and can be retried safely), and the contract is the final on-chain idempotency boundary.
