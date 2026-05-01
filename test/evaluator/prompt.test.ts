// test/evaluator/prompt.test.ts
import { buildPrompt, parseDescription } from "../../src/evaluator/prompt.js"

describe("parseDescription", () => {
  it("extracts task and rubric from description string", () => {
    const desc = "TASK: Write a summary\n\nRUBRIC: Must include X and Y"
    const result = parseDescription(desc)
    expect(result.task).toBe("Write a summary")
    expect(result.rubric).toBe("Must include X and Y")
  })

  it("returns full string as task when no RUBRIC marker", () => {
    const desc = "TASK: Just a task"
    const result = parseDescription(desc)
    expect(result.task).toBe("Just a task")
    expect(result.rubric).toBe("")
  })
})

describe("buildPrompt", () => {
  it("includes task, rubric, and output in prompt", () => {
    const prompt = buildPrompt("Write summary", "Must include X", "Here is the summary with X")
    expect(prompt).toContain("Write summary")
    expect(prompt).toContain("Must include X")
    expect(prompt).toContain("Here is the summary with X")
  })

  it("instructs LLM to respond with JSON only", () => {
    const prompt = buildPrompt("task", "rubric", "output")
    expect(prompt).toContain("JSON")
    expect(prompt).toContain("pass")
    expect(prompt).toContain("reasoning")
  })
})
