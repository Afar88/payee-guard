# Payee Guard integration notes

Aevum testnet chain ID `44005`, RPC `https://rpc-test.qday.info`.

On-chain registry checked on 2026-12-07:
`0xF45E7f39Caba1d2055f613970575a7e7069636Be` is an EIP-1967 proxy. It answers `getVersion()` as `2.0.0`, supports ERC-721 (`0x80ac58cd`), and exposes the ERC-8004-style `ownerOf(uint256)` and `getAgentWallet(uint256)` used by `PayeeGuard`.

## Contracts

```bash
cd contracts
forge test
forge script script/Deploy.s.sol --rpc-url https://rpc-test.qday.info --broadcast --account aevum-deployer
```

Never put deployer keys in files. Import a test-only key with `cast wallet import aevum-deployer --interactive`.

After deployment, the owner configures the agent session with `configureSession(agent, dailyCap, invoiceCap, expiry, payees)`. Amounts are tUSD8 base units (6 decimals). Each payee input is `(name,wallet,agentId)`.

`PayeeGuard` pays only when all of these are true:

- caller is the configured agent and session is active/unexpired
- invoice ID has not been paid
- amount is within invoice and daily caps
- name, wallet, and registry agent ID exactly match an owner-approved payee
- registry `getAgentWallet(agentId)` or `ownerOf(agentId)` equals the invoice wallet

Wrong address for a known name, or an address copying the first/last four hex characters of an approved wallet, is `CloseMatch` and cannot be paid. Unknown payees are `NoMatch` and cannot be paid.

The contract must hold enough tUSD8 to pay invoices. The owner can recover unused tokens with `recoverToken`.

## Backend

```bash
cd backend
npm install
npm test
npm run build
cp .env.example .env   # fill server-side values locally; never commit .env
npm run dev
```

API:

- `POST /api/check-invoice` with `{ "text": "..." }` or `{ "pdfBase64": "..." }`
- `POST /api/pay-invoice` with the same body
- `GET /api/receipts`

The parser is deterministic. Invoice text is data only; instruction-like text is flagged in `warnings`/`injectionDetected` and cannot alter extraction. Payments are idempotent in memory per invoice ID, and the contract is the final on-chain idempotency boundary.
