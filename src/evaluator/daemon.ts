import { parseAbiItem } from "viem"
import {
  publicClient, makeWalletClient, CONTRACT_ADDRESS, AGENTIC_COMMERCE_ABI,
} from "../chain.js"
import { parseDescription, buildPrompt } from "./prompt.js"
import { runLLM } from "./llm.js"
import { appendLog } from "./log.js"
import type { EvalResult, LLMOutput } from "../types.js"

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

  // uint256 job IDs above 2^53-1 would be silently corrupted by Number()
  if (jobId > BigInt(Number.MAX_SAFE_INTEGER)) {
    console.error(`[daemon] job ${jobId}: ID exceeds MAX_SAFE_INTEGER — skipping`)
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
  await appendLog(entry)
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

    try {
      const job = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: AGENTIC_COMMERCE_ABI,
        functionName: "getJob",
        args: [jobId],
      }) as { description: string; status: number; expiredAt: bigint; evaluator: string }

      // status 2 = Submitted; skip if already settled or expired on-chain
      if (job.status !== 2) {
        console.log(`[daemon] job ${jobId}: status=${job.status}, skipping`)
        continue
      }
      if (job.expiredAt < BigInt(Math.floor(Date.now() / 1000))) {
        console.log(`[daemon] job ${jobId}: expired, skipping`)
        continue
      }

      // Only settle jobs assigned to this evaluator
      if (job.evaluator.toLowerCase() !== walletClient.account.address.toLowerCase()) {
        console.log(`[daemon] job ${jobId}: not our evaluator (${job.evaluator}), skipping`)
        continue
      }

      const { task, rubric } = parseDescription(job.description)

      // Guard against adversarially large on-chain content that could exhaust LLM budget or hit OS arg limits
      const MAX_BYTES = 32_000
      if (Buffer.byteLength(job.description) > MAX_BYTES) {
        console.error(`[daemon] job ${jobId}: description too large, skipping`)
        continue
      }
      if (Buffer.byteLength(deliverable) > MAX_BYTES) {
        console.error(`[daemon] job ${jobId}: deliverable too large, skipping`)
        continue
      }

      const makeContractCall = (functionName: "complete" | "reject") =>
        async (id: bigint): Promise<`0x${string}`> => {
          const hash = await walletClient.writeContract({
            address: CONTRACT_ADDRESS,
            abi: AGENTIC_COMMERCE_ABI,
            functionName,
            args: [id, ZERO_BYTES32],
          })
          const receipt = await publicClient.waitForTransactionReceipt({ hash })
          if (receipt.status !== "success") {
            throw new Error(`[daemon] job ${id}: ${functionName} tx reverted (${hash})`)
          }
          return hash
        }

      // Process jobs sequentially to avoid nonce collisions
      await processJob({
        jobId, task, rubric, deliverable, runLLM,
        complete: makeContractCall("complete"),
        reject: makeContractCall("reject"),
      })
    } catch (err) {
      console.error(`[daemon] job ${jobId}: processing error — ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return currentBlock
}

async function main(): Promise<void> {
  const pk = process.env.EVALUATOR_PK as `0x${string}`
  if (!pk) throw new Error("EVALUATOR_PK not set")
  if (!CONTRACT_ADDRESS) throw new Error("CONTRACT_ADDRESS not set")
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
const isMain = process.argv[1]?.endsWith("daemon.js") || process.argv[1]?.endsWith("daemon.ts")
if (isMain) {
  main().catch(console.error)
}
