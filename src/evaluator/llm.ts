import { spawn } from "child_process"
import type { LLMOutput } from "../types.js"

export function parseLLMOutput(raw: string): LLMOutput | null {
  const candidates = raw.match(/\{[\s\S]*?\}/g) ?? []
  for (const candidate of candidates) {
    try {
      const obj = JSON.parse(candidate) as Record<string, unknown>
      if (
        typeof obj.pass === "boolean" &&
        typeof obj.score === "number" &&
        typeof obj.reasoning === "string" &&
        obj.score >= 0 && obj.score <= 10
      ) {
        return { pass: obj.pass, score: obj.score, reasoning: obj.reasoning }
      }
    } catch {
      // continue to next candidate
    }
  }
  return null
}

export async function runLLM(prompt: string): Promise<LLMOutput | null> {
  const evaluator = process.env.EVALUATOR ?? "codex"
  // Use spawn (not exec) — fixed args array, no shell injection risk
  const [cmd, ...args]: [string, ...string[]] = evaluator === "claude"
    ? ["claude", "-p", prompt]
    : ["codex", "exec", prompt]

  const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 60000)

  return new Promise((resolve) => {
    const chunks: string[] = []
    const proc = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] })

    const timer = setTimeout(() => {
      proc.kill()
      console.error(`[llm] ${cmd} timed out after ${LLM_TIMEOUT_MS}ms`)
      resolve(null)
    }, LLM_TIMEOUT_MS)

    proc.stdout.on("data", (d: Buffer) => chunks.push(d.toString()))
    proc.stderr.on("data", (d: Buffer) => process.stderr.write(d))
    proc.on("close", (code) => {
      clearTimeout(timer)
      if (code !== 0) {
        console.error(`[llm] ${cmd} exited with code ${code}`)
        resolve(null)
        return
      }
      resolve(parseLLMOutput(chunks.join("")))
    })
    proc.on("error", (err) => {
      clearTimeout(timer)
      console.error(`[llm] spawn error: ${(err as Error).message}`)
      resolve(null)
    })
  })
}
