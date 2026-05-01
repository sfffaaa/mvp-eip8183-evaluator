import { parseUnits } from "viem"
import {
  publicClient, makeWalletClient, CONTRACT_ADDRESS, TOKEN_ADDRESS,
  AGENTIC_COMMERCE_ABI, ERC20_ABI,
} from "../chain.js"
import { arg, argOpt } from "./utils.js"

async function main(): Promise<void> {
  if (!CONTRACT_ADDRESS) throw new Error("CONTRACT_ADDRESS not set")
  if (!TOKEN_ADDRESS) throw new Error("TOKEN_ADDRESS not set")
  if (!process.env.CLIENT_PK) throw new Error("CLIENT_PK not set")
  if (!process.env.EVALUATOR_PK) throw new Error("EVALUATOR_PK not set")

  const task = arg("task")
  const rubric = arg("rubric")
  const budgetStr = arg("budget")
  const providerAddr = arg("provider") as `0x${string}`
  const expirySeconds = Number(argOpt("expiry", "3600"))
  if (!Number.isFinite(expirySeconds) || expirySeconds <= 0) {
    throw new Error(`Invalid --expiry value: ${argOpt("expiry", "3600")}`)
  }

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
  if (createReceipt.status !== "success") throw new Error("createJob transaction reverted")
  // Find JobCreated log: 4 topics (selector + 3 indexed args) from our contract
  const jobCreatedLog = createReceipt.logs.find(
    l => l.topics.length === 4 && l.address.toLowerCase() === CONTRACT_ADDRESS.toLowerCase()
  )
  if (!jobCreatedLog?.topics[1]) throw new Error("JobCreated log not found in receipt")
  const jobId = BigInt(jobCreatedLog.topics[1])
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
