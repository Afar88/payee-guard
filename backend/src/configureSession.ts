/**
 * Calls PayeeGuard.configureSession after deploy, from a JSON file.
 *
 *   OWNER_PRIVATE_KEY=0x... PAYEE_GUARD_ADDRESS=0x... npm run configure-session -- session.json
 *   npm run configure-session -- session.json --dry-run      # validate and print args, send nothing
 *
 * Sends a legacy (type 0) transaction, like the Aevum starter kit. The key is read from the
 * environment only and is never printed.
 */
import { readFileSync } from 'node:fs'
import { createPublicClient, createWalletClient, formatUnits, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { payeeGuardAbi } from './payeeGuardAbi.js'
import { aevumTestnet } from './payments.js'
import { buildSessionArgs, type SessionConfigFile } from './sessionConfig.js'

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const file = args.find((a) => !a.startsWith('--')) ?? process.env.SESSION_CONFIG ?? 'session.json'
  const config = JSON.parse(readFileSync(file, 'utf8')) as SessionConfigFile
  const sessionArgs = buildSessionArgs(config)
  const [agent, dailyCap, invoiceCap, expiry, payees] = sessionArgs
  console.log(`configureSession from ${file}`)
  console.log(`  agent       ${agent}`)
  console.log(`  dailyCap    ${formatUnits(dailyCap, 6)} tUSD8 (${dailyCap})`)
  console.log(`  invoiceCap  ${formatUnits(invoiceCap, 6)} tUSD8 (${invoiceCap})`)
  console.log(`  expiry      ${new Date(Number(expiry) * 1000).toISOString()} (${expiry})`)
  for (const p of payees) console.log(`  payee       ${p.name} ${p.wallet} agentId=${p.agentId}`)
  if (dryRun) { console.log('Dry run: nothing sent.'); return }

  const rpcUrl = process.env.AEVUM_RPC_URL ?? 'https://rpc-test.qday.info'
  const contract = process.env.PAYEE_GUARD_ADDRESS as `0x${string}` | undefined
  const key = process.env.OWNER_PRIVATE_KEY as `0x${string}` | undefined
  if (!contract || !key) throw new Error('Set PAYEE_GUARD_ADDRESS and OWNER_PRIVATE_KEY (owner/deployer key) in the environment')
  const chain = aevumTestnet(rpcUrl)
  const account = privateKeyToAccount(key)
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) })
  const walletClient = createWalletClient({ chain, transport: http(rpcUrl), account })
  const owner = await publicClient.readContract({ address: contract, abi: payeeGuardAbi, functionName: 'owner' })
  if (owner.toLowerCase() !== account.address.toLowerCase()) throw new Error(`OWNER_PRIVATE_KEY is for ${account.address}, but the contract owner is ${owner}`)
  const hash = await walletClient.writeContract({ address: contract, abi: payeeGuardAbi, functionName: 'configureSession', args: sessionArgs, type: 'legacy', chain, account })
  console.log(`  tx          ${hash}`)
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 })
  if (receipt.status !== 'success') throw new Error('configureSession reverted')
  console.log(`Session configured in block ${receipt.blockNumber}.`)
}

main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1) })
