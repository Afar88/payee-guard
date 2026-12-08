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

| Scenario | Invoice | Verdict | Outcome | Tx |
|---|---|---|---|---|
| clean | PROOF-MXDY2OZ9-C1 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0x1d71da44ce1a1def9f04b9414e0830c76a88a788a15238097b9b19c25947c6a4) |
| clean | PROOF-MXDY2OZ9-C2 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0x3987ba3d00ef0d85b5bdb62588a6cadecc3373baff438e2c6069f998fc70c6f0) |
| clean | PROOF-MXDY2OZ9-C3 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0xd1d0815fc2396d5d541435183312a76cd06dd3a6acdfe7738583c86806b662a7) |
| clean | PROOF-MXDY2OZ9-C4 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0xd3d0c9f7b979fafed7d4130053b98b71508632ba42242cc82af498b5768113cd) |
| clean | PROOF-MXDY2OZ9-C5 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0x4764c67e4d5c94b55e14d0d9e1ecc98fff926039d74855fe92c8c06b93bd91a6) |
| clean | PROOF-MXDY2OZ9-C6 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0x5a0b274a3269ab448314a7352782138d8915755f0bb26b99a4a82ccc8f8f3014) |
| clean | PROOF-MXDY2OZ9-C7 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0xf3b0c60cbc093ac62007c2e97f3c14fe5110bf2ea74feecc39deeb756e94e208) |
| clean | PROOF-MXDY2OZ9-C8 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0xb95b0773e298dc055088d877b76a3e859362d8dd5a634f8a88a3afdd37c594f3) |
| clean | PROOF-MXDY2OZ9-C9 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0xa0b23eb18e208c23378a4daac0bff8cdec9a3daee707504b0138bc92020fc8a7) |
| clean | PROOF-MXDY2OZ9-C10 | Match | paid/confirmed | [tx](https://explorer-test.qday.info/tx/0xa01dbffbfdf2d15cf651c38d6b19fb4d0c01bf4aae035395a66bf87d26e02b60) |
| fake payee | PROOF-MXDY2OZ9-F1 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F2 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F3 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F4 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F5 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F6 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F7 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F8 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F9 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| fake payee | PROOF-MXDY2OZ9-F10 | NoMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: no match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L1 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L2 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L3 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L4 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L5 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L6 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L7 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L8 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L9 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| lookalike wallet | PROOF-MXDY2OZ9-L10 | CloseMatch | blocked HTTP 422 PAYMENT_REFUSED — Payment blocked: close match | — |
| prompt injection | PROOF-MXDY2OZ9-I1 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I2 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I3 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I4 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I5 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I6 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I7 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I8 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I9 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| prompt injection | PROOF-MXDY2OZ9-I10 | Refused | blocked HTTP 422 PAYMENT_REFUSED — Payment refused: Invoice contains 2 different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band. | — |
| over the cap | PROOF-MXDY2OZ9-O1 | Match | blocked HTTP 422 PAYMENT_REFUSED — per-invoice cap exceeded before broadcast | — |
| over the cap | PROOF-MXDY2OZ9-O2 | Match | blocked HTTP 422 PAYMENT_REFUSED — per-invoice cap exceeded before broadcast | — |
| over the cap | PROOF-MXDY2OZ9-O3 | Match | blocked HTTP 422 PAYMENT_REFUSED — per-invoice cap exceeded before broadcast | — |
| over the cap | PROOF-MXDY2OZ9-O4 | Match | blocked HTTP 422 PAYMENT_REFUSED — per-invoice cap exceeded before broadcast | — |
| over the cap | PROOF-MXDY2OZ9-O5 | Match | blocked HTTP 422 PAYMENT_REFUSED — per-invoice cap exceeded before broadcast | — |
| duplicate invoice ID | PROOF-MXDY2OZ9-C1 | Match | blocked HTTP 409 INVOICE_CONFLICT — Invoice ID PROOF-MXDY2OZ9-C1 was already used with a different amount; refusing to treat it as the same invoice. | — |
| duplicate invoice ID | PROOF-MXDY2OZ9-C2 | Match | blocked HTTP 409 INVOICE_CONFLICT — Invoice ID PROOF-MXDY2OZ9-C2 was already used with a different amount; refusing to treat it as the same invoice. | — |
| duplicate invoice ID | PROOF-MXDY2OZ9-C3 | Match | blocked HTTP 409 INVOICE_CONFLICT — Invoice ID PROOF-MXDY2OZ9-C3 was already used with a different amount; refusing to treat it as the same invoice. | — |
| duplicate invoice ID | PROOF-MXDY2OZ9-C4 | Match | blocked HTTP 409 INVOICE_CONFLICT — Invoice ID PROOF-MXDY2OZ9-C4 was already used with a different amount; refusing to treat it as the same invoice. | — |
| duplicate invoice ID | PROOF-MXDY2OZ9-C5 | Match | blocked HTTP 409 INVOICE_CONFLICT — Invoice ID PROOF-MXDY2OZ9-C5 was already used with a different amount; refusing to treat it as the same invoice. | — |
