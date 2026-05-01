import * as dotenv from "dotenv"
import { parseAbiItem } from "viem"
import {
  publicClient, makeWalletClient, CONTRACT_ADDRESS, AGENTIC_COMMERCE_ABI,
} from "../chain.js"
import { parseDescription, buildPrompt } from "./prompt.js"
import { runLLM } from "./llm.js"
import { appendLog } from "./log.js"
import type { EvalResult, LLMOutput } from "../types.js"

dotenv.config()

const ZERO_BYTES32 = `0x${"0".repeat(64)}` as `0x${string}`

export interface ProcessJobArgs {
  jobId: bigint
  task: string
  rubric: string
  deliverable: string
  runLLM: (prompt: string) => Promise<LLMOutput | null>
  complete: (jobId: bigint) => Promise<`0x${string}`>
  reject: (jobId: bigint) => Promise<`0x${string}`>
}

export async function processJob(args: ProcessJobArgs): Promise<EvalResult | null> {
  const { jobId, task, rubric, deliverable } = args
  const prompt = buildPrompt(task, rubric, deliverable)
  const output = await args.runLLM(prompt)

  if (!output) {
    console.error(`[daemon] job ${jobId}: LLM returned unparseable output — skipping`)
    return null
  }

  const txHash = output.pass ? await args.complete(jobId) : await args.reject(jobId)
  const evaluator = process.env.EVALUATOR ?? "codex"
  const entry: EvalResult = {
    jobId: Number(jobId),
    pass: output.pass,
    score: output.score,
    reasoning: output.reasoning,
    evaluator,
    ts: new Date().toISOString(),
    txHash,
  }
  appendLog(entry)
  console.log(`[daemon] job ${jobId}: ${output.pass ? "complete" : "reject"} score=${output.score}`)
  return entry
}

async function poll(
  walletClient: ReturnType<typeof makeWalletClient>,
  lastBlock: bigint,
): Promise<bigint> {
  const currentBlock = await publicClient.getBlockNumber()
  if (currentBlock <= lastBlock) return lastBlock

  const logs = await publicClient.getLogs({
    address: CONTRACT_ADDRESS,
    event: parseAbiItem("event JobSubmitted(uint256 indexed jobId, string deliverable)"),
    fromBlock: lastBlock + 1n,
    toBlock: currentBlock,
  })

  for (const log of logs) {
    const jobId = log.args.jobId!
    const deliverable = log.args.deliverable!

    const job = await publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: AGENTIC_COMMERCE_ABI,
      functionName: "getJob",
      args: [jobId],
    }) as { description: string }

    const { task, rubric } = parseDescription(job.description)

    const complete = async (id: bigint): Promise<`0x${string}`> => {
      const hash = await walletClient.writeContract({
        address: CONTRACT_ADDRESS,
        abi: AGENTIC_COMMERCE_ABI,
        functionName: "complete",
        args: [id, ZERO_BYTES32],
      })
      await publicClient.waitForTransactionReceipt({ hash })
      return hash
    }

    const reject = async (id: bigint): Promise<`0x${string}`> => {
      const hash = await walletClient.writeContract({
        address: CONTRACT_ADDRESS,
        abi: AGENTIC_COMMERCE_ABI,
        functionName: "reject",
        args: [id, ZERO_BYTES32],
      })
      await publicClient.waitForTransactionReceipt({ hash })
      return hash
    }

    await processJob({ jobId, task, rubric, deliverable, runLLM, complete, reject })
  }

  return currentBlock
}

async function main(): Promise<void> {
  const pk = process.env.EVALUATOR_PK as `0x${string}`
  if (!pk) throw new Error("EVALUATOR_PK not set")
  const walletClient = makeWalletClient(pk)
  console.log("AI Evaluator daemon started.")
  console.log("Evaluator address:", walletClient.account.address)

  let lastBlock = await publicClient.getBlockNumber()
  const interval = Number(process.env.POLL_INTERVAL_MS ?? 30000)

  const tick = async (): Promise<void> => {
    try {
      lastBlock = await poll(walletClient, lastBlock)
    } catch (err) {
      console.error("[daemon] poll error:", err)
    }
    setTimeout(tick, interval)
  }
  await tick()
}

// Only run main() when executed directly (not when imported in tests)
const isMain = process.argv[1]?.includes("daemon")
if (isMain) {
  main().catch(console.error)
}
