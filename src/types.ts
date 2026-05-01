import type { Address, Hash } from "viem"

export interface JobInfo {
  id: bigint
  client: Address
  provider: Address
  evaluator: Address
  hook: Address
  description: string
  budget: bigint
  expiredAt: bigint
  status: number   // 0=Open 1=Funded 2=Submitted 3=Completed 4=Rejected 5=Expired
}

export interface EvalResult {
  jobId: number
  pass: boolean
  score: number
  reasoning: string
  evaluator: string
  ts: string
  txHash?: Hash
}

export interface LLMOutput {
  pass: boolean
  score: number
  reasoning: string
}

export const JOB_STATUS = ["Open", "Funded", "Submitted", "Completed", "Rejected", "Expired"] as const
