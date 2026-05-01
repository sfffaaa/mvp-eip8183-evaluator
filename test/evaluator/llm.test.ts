// test/evaluator/llm.test.ts
import { parseLLMOutput } from "../../src/evaluator/llm.js"

describe("parseLLMOutput", () => {
  it("parses valid JSON response", () => {
    const raw = '{"pass": true, "score": 8, "reasoning": "Meets all criteria"}'
    const result = parseLLMOutput(raw)
    expect(result).not.toBeNull()
    expect(result!.pass).toBe(true)
    expect(result!.score).toBe(8)
    expect(result!.reasoning).toBe("Meets all criteria")
  })

  it("parses JSON embedded in prose output", () => {
    const raw = 'Sure! Here is my evaluation:\n{"pass": false, "score": 3, "reasoning": "Missing key points"}\nDone.'
    const result = parseLLMOutput(raw)
    expect(result).not.toBeNull()
    expect(result!.pass).toBe(false)
    expect(result!.score).toBe(3)
  })

  it("returns null for unparseable output", () => {
    const result = parseLLMOutput("I cannot evaluate this task.")
    expect(result).toBeNull()
  })

  it("returns null for JSON missing required fields", () => {
    const result = parseLLMOutput('{"score": 5}')
    expect(result).toBeNull()
  })
})
