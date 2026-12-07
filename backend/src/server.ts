import { makeApp, optionsFromEnv } from './app.js'
import { makeAevumClients, PaymentService, ViemChainAdapter } from './payments.js'

const rpcUrl = process.env.AEVUM_RPC_URL ?? 'https://rpc-test.qday.info'
const key = process.env.AGENT_PRIVATE_KEY as `0x${string}` | undefined
const contract = process.env.PAYEE_GUARD_ADDRESS as `0x${string}` | undefined
if (!key || !contract) throw new Error('Set AGENT_PRIVATE_KEY and PAYEE_GUARD_ADDRESS in the server environment')
const options = optionsFromEnv()
if (!options.apiKey) console.warn('PAY_API_KEY is not set: /api/pay-invoice will refuse every request')
if (!options.corsOrigins?.length) console.warn('CORS_ALLOWED_ORIGINS is empty: browser requests from other origins will be refused')
const { account, publicClient, walletClient } = makeAevumClients(rpcUrl, key)
const chain = new ViemChainAdapter(publicClient, walletClient, contract, account.address)
const app = makeApp(new PaymentService(chain), options)
app.listen(Number(process.env.PORT ?? 8787), () => console.log('payee-guard backend listening'))
