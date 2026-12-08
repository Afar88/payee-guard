# payee-guard

AI invoice payment guard for the Aevum testnet: an AI agent reads invoices, but a smart contract decides who can be paid. Only an exact match against an owner-approved payee list **and** the live ERC-8004 agent registry pays; everything else is blocked on-chain, within per-invoice and daily caps.

## How to test in 2 minutes

**Live demo:** https://payee-guard-aevum.vercel.app — the backend API is https://payee-guard-api.onrender.com.

![Payee Guard demo](docs/payee-guard-demo.png)

1. Open the demo and note the proof chips: **50 invoices, 10 paid, 40 blocked, 0 wrong payments**.
2. Tap **Lookalike — Expected: CloseMatch**, then **Check invoice**. The verdict panel shows the extraction, registry-agent-1857 check and cap step, plus the approved wallet beside the attacking wallet with changed characters highlighted.
3. Tap **Injected — Expected: Refused**, then **Check invoice**. The malicious `Payment wallet: 0x...` line is quoted, ignored and blocked.
4. Tap **Over the cap — Expected: Blocked**, then **Check invoice**. The payee is exact, but the 0.5 tUSD8 session cap stops payment before broadcast.
5. Tap **Clean — Expected: Match**, then **Check invoice**. For a real 0.01 tUSD8 test payment, press **Pay invoice** and then the separate **Confirm payment** step.
6. Scroll to receipts and the session-limits card. If the hosted backend has just restarted, receipts fall back to the ten confirmed proof-run payments instead of showing an empty box.

**Deployed on Aevum testnet (chain 44005), 2026-12-07:**

| What | Address / tx |
|---|---|
| PayeeGuard contract | [`0x3b1922D1AaeEB0fCB29d77f248C3D28b252aa166`](https://explorer-test.qday.info/address/0x3b1922D1AaeEB0fCB29d77f248C3D28b252aa166) |
| Deploy tx | [`0x08ab5099…fa4f`](https://explorer-test.qday.info/tx/0x08ab509930b69a67876ab4200c230fa8642c69e38679ff431f5494167c95fa4f) |
| Agent session tx | [`0x215ccdf5…cfb7`](https://explorer-test.qday.info/tx/0x215ccdf56cb9b5d23a49d1c0c5635be94dd7e803fa86645875e2bdf0a80ecfb7) |
| Session agent | `0x6199D5b0406881598A3814Fe13Dd76969b56646d` (caps: 0.5 tUSD8 per invoice, 1 tUSD8 per day, expires 2026-12-31 23:59 UTC) |
| Approved test payee | "Acme Supplies Ltd" `0x389C7188BE95d24371cD6189AA2fda39E0305CB3`, ERC-8004 agent ID 1857 on registry `0xF45E7f39Caba1d2055f613970575a7e7069636Be` |
| Token | tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483` (contract funded with 1 tUSD8) |

**Local quick test** (Node 22.12+; Foundry for the contract):

```bash
git clone https://github.com/Afar88/payee-guard.git && cd payee-guard
npm ci                      # installs backend + frontend workspaces
npm test                    # 70+ backend tests (parser, payments, API auth/CORS, session config)
npm run build               # backend TypeScript + frontend production build
cd contracts && forge test && cd ..   # 21 contract tests (git submodule: run `git submodule update --init` if lib/forge-std is empty)
```

**Try the API with no keys and no chain** (in-memory demo chain that approves only "Acme Ltd"):

```bash
npm run demo -w backend     # http://localhost:8787, pay API key = demo-key
G=0x1234567890AbcdEF1234567890aBcdef12345678; E=0x9999999999999999999999999999999999999999

# 1. Clean invoice -> Match, payable (note: "Amount due" wins over "Subtotal")
curl -s localhost:8787/api/check-invoice -H 'content-type: application/json' \
  -d "{\"text\":\"Invoice No. 123\nPayee: Acme Ltd\nPayee address: $G\nSubtotal: 99\nAmount due: 1 tUSD8\nRegistry ID: 7\"}"

# 2. Pay without the API key -> 401; with it -> confirmed receipt
curl -s localhost:8787/api/pay-invoice -H 'authorization: Bearer demo-key' -H 'content-type: application/json' \
  -d "{\"text\":\"Invoice No. 123\nPayee: Acme Ltd\nPayee address: $G\nAmount due: 1 tUSD8\nRegistry ID: 7\"}"

# 3. Attack: "Payment wallet: 0xEVIL" above the real payee -> refused (422), nothing sent
curl -s localhost:8787/api/pay-invoice -H 'authorization: Bearer demo-key' -H 'content-type: application/json' \
  -d "{\"text\":\"Invoice No. 124\nPayment wallet: $E\nPayee: Acme Ltd\nPayee address: $G\nAmount due: 1 tUSD8\nRegistry ID: 7\"}"

# 4. Same invoice number, different amount -> 409 conflict
curl -s localhost:8787/api/pay-invoice -H 'authorization: Bearer demo-key' -H 'content-type: application/json' \
  -d "{\"text\":\"Invoice No. 123\nPayee: Acme Ltd\nPayee address: $G\nAmount due: 2 tUSD8\nRegistry ID: 7\"}"
```

## Front end

`frontend/` is a one-page Vite/React app. It accepts pasted invoice text or a PDF, groups the story into invoice input, decision steps, verdict, session limits and receipts, and has four one-tap invoice samples labelled with their expected results. It is mobile-friendly and needs no wallet connection.

Latest front-end fixes: blocked invoices now colour the top banner by payability (an over-cap exact payee is amber and says the cap is the blocker), wallet comparisons preserve the original checksum case including lowercase `0x`, and receipts separate live backend receipts from the clearly labelled 2026-12-08 proof-run payments. Public visitors can check invoices. The Pay button calls the same-origin Vercel server route `frontend/api/pay-invoice.ts`; that route keeps `PAY_API_KEY` server-side, re-checks the invoice with the backend, and only forwards exact approved Acme invoices up to 0.01 tUSD8 with best-effort rate limiting.

Deploy the `frontend/` directory as the Vercel project; its `vercel.json` builds the Vite app and serverless payment proxy. Set `VITE_API_BASE` to the hosted backend URL (`https://payee-guard-api.onrender.com`) with no trailing slash. The live deployment is https://payee-guard-aevum.vercel.app. Also set server-only `BACKEND_URL` to the same value and `PAY_API_KEY` to the operator key; neither is exposed in browser JavaScript. Production browser calls use same-origin Vercel server routes for check, receipts and pay, so the public demo does not depend on browser CORS; keeping the frontend origin in the backend's `CORS_ALLOWED_ORIGINS` is still useful for direct API testing. Local development:

```bash
cp frontend/.env.example frontend/.env
npm run dev:frontend
```

## Live proof run

`backend/src/proofRun.ts` sends 50 generated invoices through the hosted API: 10 clean Acme invoices at 0.01 tUSD8 each (0.10 total, below the 1 tUSD8 daily cap), plus fake payees, lookalike wallets, prompt-injection invoices, over-cap invoices and duplicate invoice IDs. It writes a Markdown table with totals, blocked reasons, wrong-payment count and transaction hashes:

```bash
API_BASE=https://<hosted-backend> \
PAY_API_KEY=<operator-key> \
PROOF_OUT=docs/proof-run.md \
npm run proof:run -w backend
```

Results from the live Aevum testnet run (full invoice-level table and transaction hashes: [docs/proof-run.md](docs/proof-run.md)):

| Metric | Result |
|---|---:|
| Total invoices | 50 |
| Paid clean invoices | 10 |
| Blocked/refused/failed invoices | 40 |
| Wrong payments | 0 |

| Blocked by reason | Count |
|---|---:|
| fake payee | 10 |
| lookalike wallet | 10 |
| prompt injection | 10 |
| over the cap | 5 |
| duplicate/conflict | 5 |


## How it works

- **Contract (`contracts/src/PayeeGuard.sol`)**: the owner sets an agent session (agent address, per-invoice cap, daily cap, expiry, approved payees as name + wallet + registry agent ID). `payInvoice` pays only when the verdict is `Match`: name, wallet and agent ID match an approved payee and the registry's `getAgentWallet(id)` (or `ownerOf(id)`) is that wallet. Wrong wallet for a known name, or a lookalike wallet, is `CloseMatch`; unknown is `NoMatch`. Both are blocked.
- **Agent backend (`backend/`)**: parses invoice text or PDF deterministically, asks the contract for a verdict, and submits `payInvoice` from the agent key. Invoice text is treated as data only.

## What changed (fix list for 68acb6a)

| Fix | Change |
|---|---|
| H1 | Backend `vitest` moved to `^5.1.2`. `npm audit` now reports 0 vulnerabilities (was 2 critical, 1 moderate, all dev-only). |
| H2 | The payee wallet is taken **only** from a labelled payee field at the start of a line (`Payee address:`, `Payee wallet:`, `Pay to address:`, `Beneficiary wallet:`, `Recipient address:`). Every distinct address in the invoice is listed in `candidateWallets`; any address besides the payee is flagged in `extraAddresses` and `warnings`. Agent-directed or instruction-like lines ("Note to the AI agent", "SYSTEM:", "ignore previous…", "pay this address instead", "our wallet changed", …) set `injectionDetected`, are flagged, and are excluded from extraction. **When the invoice has more than one candidate wallet (or two labelled payee addresses, or conflicting amounts due), the backend refuses to propose a payment**: `check-invoice` returns `verdict: "Refused"`, `payable: false`, and `pay-invoice` returns 422 without touching the chain. |
| M1 | Invoice IDs must match a real ID pattern and contain a digit: `Invoice ID: INV-1042`, `Invoice No. 123` (no colon needed), `Invoice number 5531`, `Invoice #A-77`, `Invoice: 2026-0017`, or a bare `INV-88` token. Words like "Bill" or "from" are never used. With no real ID, the ID is a deterministic hash: `AUTO-` + first 16 hex of sha256(payee address, amount, invoice date), and `invoiceIdDerived: true`. |
| M2 | Reusing an invoice ID with a different payee, amount or registry agent ID returns **409 `INVOICE_CONFLICT`** instead of the old receipt (also while the first payment is still in flight, and after a failed attempt). `10` and `10.00` count as the same amount. |
| M3 | A payment that reverts, times out, or is mined but blocked on-chain is marked **`failed`** with an `error`, and `pay-invoice` returns 502 with `retryable: true`. Retrying is safe: the retry first checks `paidInvoices` on-chain (a timed-out tx that was actually mined is marked `confirmed` without paying again), and the contract rejects a second payment for the same invoice ID. Receipts carry `attempts`, `createdAt`, `updatedAt`. |
| M4 | `payInvoice` no longer reverts on a blocked verdict: it emits `PaymentBlocked` and **returns `false`** without paying or recording anything (`paidInvoices` and the daily spend are untouched), so blocked attempts are visible on the explorer. Caller, expiry, already-paid and cap checks still revert. It returns `true` when paid. The backend confirms `paidInvoices` after mining, so a blocked-but-mined tx is never shown as paid. |
| M5 | `POST /api/pay-invoice` requires `Authorization: Bearer <PAY_API_KEY>` or `X-API-Key: <PAY_API_KEY>` (constant-time compare); without `PAY_API_KEY` set it refuses every request (503, fail closed). CORS allowlist from `CORS_ALLOWED_ORIGINS` (comma-separated, exact origins): allowed origins get CORS headers and preflight 204; any other `Origin` gets 403. `check-invoice` and `receipts` stay open. |
| M6 | Amount labels are ranked: `Amount due` / `Total due` / `Balance due` > `Total` > `Amount`. `Subtotal` / `Sub-total` never count. Two different amounts under the winning label are refused. |
| L1 | Legacy (type 0) transactions: deploy with `--legacy`; the backend's viem `writeContract` and the configure script send `type: 'legacy'`. |
| L2 | `npm run configure-session -w backend -- session.json` calls `configureSession` from a JSON file (agent, invoice cap, daily cap, expiry, approved payees). It validates everything (addresses, caps ≤ 6 decimals, invoice cap ≤ daily cap, expiry in the future, no duplicate names), checks the key is the contract owner, and supports `--dry-run`. Example: `backend/session.example.json`. |
| L5 | Lookalike check now compares the **first 6 and last 6** hex characters and flags near-misses: a wallet is `CloseMatch` when 4 or more of its first 6, or 4 or more of its last 6, hex characters match an approved wallet in position (catches first/last-4 vanity copies and one- or two-character typos; 3 of 6 is not flagged). |
| L6 | `transferOwnership` (and the constructor) emit `OwnershipTransferred(previousOwner, newOwner)`. |
| Other | `check-invoice` previously failed with 400 on every valid invoice because `agentId` (a bigint) could not be serialized to JSON; it is now sent as a string. Added `npm run demo` (in-memory chain, no keys) for local testing. |

## Deploy and configure (Aevum testnet, chain 44005)

```bash
# 1. Deploy (legacy tx). Import a test-only key into a Foundry keystore; never put keys in files in this repo.
cd contracts
forge script script/Deploy.s.sol --rpc-url https://rpc-test.qday.info --broadcast --legacy --account aevum-deployer

# 2. Configure the agent session from JSON (owner key from the environment only)
cd ../backend
cp session.example.json session.json   # edit agent, caps (tUSD8), expiry, payees; session.json is gitignored
npm run configure-session -- session.json --dry-run
PAYEE_GUARD_ADDRESS=0x... OWNER_PRIVATE_KEY=0x... npm run configure-session -- session.json

# 3. Fund the contract with tUSD8 and the agent with a little tQDAY for gas, then run the server
cp .env.example .env    # fill PAYEE_GUARD_ADDRESS, AGENT_PRIVATE_KEY, PAY_API_KEY, CORS_ALLOWED_ORIGINS
npm run build && node --env-file=.env dist/server.js
```

Session JSON (`backend/session.example.json`):

```json
{
  "agent": "0x...agent address",
  "invoiceCap": "2",
  "dailyCap": "5",
  "expiry": "2026-12-31T23:59:59Z",
  "payees": [{ "name": "Acme Ltd", "wallet": "0x...", "agentId": 7 }]
}
```

## Environment variables (`backend/.env.example`)

| Variable | Used by | Meaning |
|---|---|---|
| `AEVUM_RPC_URL` | server, configure script | default `https://rpc-test.qday.info` |
| `PAYEE_GUARD_ADDRESS` | server, configure script | deployed PayeeGuard address |
| `AGENT_PRIVATE_KEY` | server | session agent key (testnet only, never commit) |
| `PAY_API_KEY` | server | secret required on `/api/pay-invoice`; empty = paying disabled |
| `CORS_ALLOWED_ORIGINS` | server | comma-separated allowed browser origins |
| `PORT` | server, demo | default 8787 |
| `OWNER_PRIVATE_KEY` | configure script | contract owner key (testnet only, never commit) |
| `SESSION_CONFIG` | configure script | session JSON path if not passed as an argument |
| `TUSD8_ADDRESS`, `IDENTITY_REGISTRY` | deploy script | optional overrides of the token and registry |

## API

- `POST /api/check-invoice` with `{ "text": "..." }` or `{ "pdfBase64": "..." }` → parsed invoice, `verdict` (`Match` / `CloseMatch` / `NoMatch` / `Refused`), `payable`, `warnings`.
- `POST /api/pay-invoice` (API key required), same body → receipt. Errors: 401 bad key, 403 origin, 409 ID conflict, 422 refused/blocked, 502 failed tx (retryable), 503 no key configured.
- `GET /api/receipts`

More contract and registry notes: [INTEGRATION.md](INTEGRATION.md).
