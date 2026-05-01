export function parseDescription(description: string): { task: string; rubric: string } {
  const taskMatch = description.match(/TASK:\s*([\s\S]*?)(?:\n\nRUBRIC:|$)/)
  const rubricMatch = description.match(/RUBRIC:\s*([\s\S]*)$/)
  return {
    task: taskMatch?.[1]?.trim() ?? description,
    rubric: rubricMatch?.[1]?.trim() ?? "",
  }
}

export function buildPrompt(task: string, rubric: string, output: string): string {
  return `You are a task evaluator for an on-chain job marketplace.
Evaluate whether the provider's output meets the rubric.

Task: ${task}
Rubric: ${rubric}
Provider output: ${output}

Respond with valid JSON only, no other text:
{"pass": true|false, "score": 0-10, "reasoning": "one paragraph explanation"}`
}
