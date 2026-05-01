// test/evaluator/daemon.test.ts
jest.mock("../../src/chain.js", () => ({
  publicClient: {},
  makeWalletClient: jest.fn(),
  CONTRACT_ADDRESS: "0x0000000000000000000000000000000000000001",
  AGENTIC_COMMERCE_ABI: [],
  ERC20_ABI: [],
}))

import { processJob } from "../../src/evaluator/daemon.js"
import type { LLMOutput } from "../../src/types.js"

describe("processJob", () => {
  it("calls complete() and returns pass=true when LLM approves", async () => {
    const mockLLM = async (_prompt: string): Promise<LLMOutput | null> => ({
      pass: true, score: 8, reasoning: "Meets criteria",
    })
    const mockComplete = jest.fn().mockResolvedValue("0xabc" as `0x${string}`)
    const mockReject = jest.fn()

    const result = await processJob({
      jobId: 1n,
      task: "Write summary",
      rubric: "Must include X",
      deliverable: "Summary with X",
      runLLM: mockLLM,
      complete: mockComplete,
      reject: mockReject,
    })

    expect(result?.pass).toBe(true)
    expect(mockComplete).toHaveBeenCalledWith(1n)
    expect(mockReject).not.toHaveBeenCalled()
  })

  it("calls reject() when LLM returns pass=false", async () => {
    const mockLLM = async (_prompt: string): Promise<LLMOutput | null> => ({
      pass: false, score: 2, reasoning: "Missing X",
    })
    const mockComplete = jest.fn()
    const mockReject = jest.fn().mockResolvedValue("0xdef" as `0x${string}`)

    const result = await processJob({
      jobId: 2n,
      task: "Write summary",
      rubric: "Must include X",
      deliverable: "Summary without it",
      runLLM: mockLLM,
      complete: mockComplete,
      reject: mockReject,
    })

    expect(result?.pass).toBe(false)
    expect(mockReject).toHaveBeenCalledWith(2n)
    expect(mockComplete).not.toHaveBeenCalled()
  })

  it("returns null and skips chain calls when LLM output is unparseable", async () => {
    const mockLLM = async (): Promise<LLMOutput | null> => null
    const mockComplete = jest.fn()
    const mockReject = jest.fn()

    const result = await processJob({
      jobId: 3n,
      task: "task",
      rubric: "rubric",
      deliverable: "output",
      runLLM: mockLLM,
      complete: mockComplete,
      reject: mockReject,
    })

    expect(result).toBeNull()
    expect(mockComplete).not.toHaveBeenCalled()
    expect(mockReject).not.toHaveBeenCalled()
  })
})
