import * as dotenv from "dotenv"
import { parseUnits } from "viem"
import {
  publicClient, makeWalletClient, CONTRACT_ADDRESS, TOKEN_ADDRESS,
  AGENTIC_COMMERCE_ABI, ERC20_ABI,
} from "../chain.js"

dotenv.config()

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`)
  if (i === -1 || !process.argv[i + 1]) throw new Error(`Missing --${name}`)
  return process.argv[i + 1]
}

function argOpt(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback
}

async function main(): Promise<void> {
  const task = arg("task")
  const rubric = arg("rubric")
  const budgetStr = arg("budget")
  const providerAddr = arg("provider") as `0x${string}`
  const expirySeconds = Number(argOpt("expiry", "3600"))

  const clientWallet = makeWalletClient(process.env.CLIENT_PK as `0x${string}`)
  const evaluatorAddr = makeWalletClient(
    process.env.EVALUATOR_PK as `0x${string}`
  ).account.address

  const description = `TASK: ${task}\n\nRUBRIC: ${rubric}`
  const budget = parseUnits(budgetStr, 18)
  const expiredAt = BigInt(Math.floor(Date.now() / 1000) + expirySeconds)
  const ZERO_ADDR = "0x0000000000000000000000000000000000000000" as `0x${string}`

  // 1. createJob
  const createHash = await clientWallet.writeContract({
    address: CONTRACT_ADDRESS,
    abi: AGENTIC_COMMERCE_ABI,
    functionName: "createJob",
    args: [providerAddr, evaluatorAddr, expiredAt, description, ZERO_ADDR],
  })
  const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash })
  // Job ID is the first indexed topic in the JobCreated event (topics[1])
  const jobId = BigInt(createReceipt.logs[0].topics![1] ?? "0x1")
  console.log(`Job created: #${jobId}`)

  // 2. setBudget
  await publicClient.waitForTransactionReceipt({
    hash: await clientWallet.writeContract({
      address: CONTRACT_ADDRESS,
      abi: AGENTIC_COMMERCE_ABI,
      functionName: "setBudget",
      args: [jobId, budget],
    }),
  })
  console.log(`Budget set: ${budgetStr} MUSD`)

  // 3. approve token transfer
  await publicClient.waitForTransactionReceipt({
    hash: await clientWallet.writeContract({
      address: TOKEN_ADDRESS,
      abi: ERC20_ABI,
      functionName: "approve",
      args: [CONTRACT_ADDRESS, budget],
    }),
  })

  // 4. fund escrow
  await publicClient.waitForTransactionReceipt({
    hash: await clientWallet.writeContract({
      address: CONTRACT_ADDRESS,
      abi: AGENTIC_COMMERCE_ABI,
      functionName: "fund",
      args: [jobId, budget],
    }),
  })
  console.log(`Escrow funded. Job #${jobId} ready for provider.`)
}

main().catch(console.error)
