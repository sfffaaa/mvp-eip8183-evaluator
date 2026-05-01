// test/evaluator/log.test.ts
import { appendLog, formatLogEntry } from "../../src/evaluator/log.js"
import { readFileSync, unlinkSync } from "fs"

const TEST_LOG = "/tmp/test-evaluation.jsonl"

afterEach(() => {
  try { unlinkSync(TEST_LOG) } catch { /* ignore */ }
})

describe("formatLogEntry", () => {
  it("serialises entry to JSON string with all fields", () => {
    const entry = formatLogEntry({
      jobId: 1, pass: true, score: 8, reasoning: "Good work",
      evaluator: "codex", ts: "2026-05-01T10:00:00Z", txHash: "0xabc" as `0x${string}`,
    })
    const parsed = JSON.parse(entry) as Record<string, unknown>
    expect(parsed.jobId).toBe(1)
    expect(parsed.pass).toBe(true)
    expect(parsed.txHash).toBe("0xabc")
  })
})

describe("appendLog", () => {
  it("creates file and appends JSONL entry", async () => {
    await appendLog(
      { jobId: 1, pass: true, score: 8, reasoning: "ok", evaluator: "codex", ts: "t" },
      TEST_LOG
    )
    const lines = readFileSync(TEST_LOG, "utf-8").trim().split("\n")
    expect(lines).toHaveLength(1)
    expect((JSON.parse(lines[0]) as Record<string, unknown>).jobId).toBe(1)
  })

  it("appends multiple entries as separate lines", async () => {
    await appendLog({ jobId: 1, pass: true,  score: 8, reasoning: "ok",   evaluator: "codex", ts: "t1" }, TEST_LOG)
    await appendLog({ jobId: 2, pass: false, score: 3, reasoning: "fail", evaluator: "codex", ts: "t2" }, TEST_LOG)
    const lines = readFileSync(TEST_LOG, "utf-8").trim().split("\n")
    expect(lines).toHaveLength(2)
    expect((JSON.parse(lines[1]) as Record<string, unknown>).jobId).toBe(2)
  })
})
