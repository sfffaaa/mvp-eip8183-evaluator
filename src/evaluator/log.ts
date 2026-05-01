import { appendFile } from "fs/promises"
import type { EvalResult } from "../types.js"

const DEFAULT_LOG = "evaluation.jsonl"

export function formatLogEntry(entry: EvalResult): string {
  return JSON.stringify(entry)
}

export async function appendLog(entry: EvalResult, logPath = DEFAULT_LOG): Promise<void> {
  await appendFile(logPath, formatLogEntry(entry) + "\n", "utf-8")
}
