import { appendFileSync } from "fs"
import type { EvalResult } from "../types.js"

const DEFAULT_LOG = "evaluation.jsonl"

export function formatLogEntry(entry: EvalResult): string {
  return JSON.stringify(entry)
}

export function appendLog(entry: EvalResult, logPath = DEFAULT_LOG): void {
  appendFileSync(logPath, formatLogEntry(entry) + "\n", "utf-8")
}
