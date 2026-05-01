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
        typeof obj.reasoning === "string"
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

  return new Promise((resolve) => {
    const chunks: string[] = []
    const proc = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] })
    proc.stdout.on("data", (d: Buffer) => chunks.push(d.toString()))
    proc.stderr.on("data", (d: Buffer) => process.stderr.write(d))
    proc.on("close", (code) => {
      if (code !== 0) {
        console.error(`[llm] ${cmd} exited with code ${code}`)
        resolve(null)
        return
      }
      resolve(parseLLMOutput(chunks.join("")))
    })
    proc.on("error", (err) => {
      console.error(`[llm] spawn error: ${(err as Error).message}`)
      resolve(null)
    })
  })
}
