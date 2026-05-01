import * as dotenv from "dotenv"
import { publicClient, makeWalletClient, CONTRACT_ADDRESS, AGENTIC_COMMERCE_ABI } from "../chain.js"

dotenv.config()

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`)
  if (i === -1 || !process.argv[i + 1]) throw new Error(`Missing --${name}`)
  return process.argv[i + 1]
}

async function main(): Promise<void> {
  const jobId = BigInt(arg("job-id"))
  const output = arg("output")

  const providerWallet = makeWalletClient(process.env.PROVIDER_PK as `0x${string}`)
  console.log(`Provider: ${providerWallet.account.address}`)
  console.log(`Submitting to job #${jobId}...`)

  const hash = await providerWallet.writeContract({
    address: CONTRACT_ADDRESS,
    abi: AGENTIC_COMMERCE_ABI,
    functionName: "submit",
    args: [jobId, output],
  })
  await publicClient.waitForTransactionReceipt({ hash })
  console.log(`Work submitted. Tx: ${hash}`)
  console.log(`AI evaluator will review within the next poll interval.`)
}

main().catch(console.error)
