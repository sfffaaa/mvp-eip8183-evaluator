import { parseAbiItem } from "viem"
import { publicClient, CONTRACT_ADDRESS, AGENTIC_COMMERCE_ABI } from "../chain.js"
import { JOB_STATUS, type EvalResult } from "../types.js"
import { readFileSync } from "fs"

function loadEvalLog(): Map<number, EvalResult> {
  const map = new Map<number, EvalResult>()
  try {
    const lines = readFileSync("evaluation.jsonl", "utf-8").trim().split("\n")
    for (const line of lines) {
      if (!line) continue
      const entry = JSON.parse(line) as EvalResult
      map.set(entry.jobId, entry)
    }
  } catch { /* no log yet */ }
  return map
}

async function main(): Promise<void> {
  const logs = await publicClient.getLogs({
    address: CONTRACT_ADDRESS,
    event: parseAbiItem(
      "event JobCreated(uint256 indexed jobId, address indexed client, address indexed evaluator)"
    ),
    fromBlock: 0n,
  })

  const evalLog = loadEvalLog()

  const jobs = await Promise.all(
    logs.map(async (log) => {
      const jobId = log.args.jobId!
      const job = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: AGENTIC_COMMERCE_ABI,
        functionName: "getJob",
        args: [jobId],
      }) as { status: number; description: string }
      return { jobId, status: job.status }
    })
  )

  console.log("\nJob ID | Status      | AI Score | Reasoning")
  console.log("-------|-------------|----------|----------")

  for (const { jobId, status } of jobs) {
    const statusStr = JOB_STATUS[status] ?? "Unknown"
    const ev = evalLog.get(Number(jobId))
    const scoreStr = ev ? `${ev.score}/10` : "-"
    const reasonStr = ev ? ev.reasoning.slice(0, 50) + "..." : "-"

    console.log(
      `${String(jobId).padEnd(6)} | ${statusStr.padEnd(11)} | ${scoreStr.padEnd(8)} | ${reasonStr}`
    )
  }
}

main().catch(console.error)
