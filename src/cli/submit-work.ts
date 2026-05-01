import { publicClient, makeWalletClient, CONTRACT_ADDRESS, AGENTIC_COMMERCE_ABI } from "../chain.js"
import { arg } from "./utils.js"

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
