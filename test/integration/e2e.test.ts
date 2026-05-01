// test/integration/e2e.test.ts
// Mock chain.ts to avoid import.meta.url incompatibility with ts-jest CommonJS mode.
// The test loads ABIs directly from artifact JSON files and uses its own viem clients.
import { readFileSync } from "fs"
import { join } from "path"

const acArtifact = JSON.parse(readFileSync(join(__dirname, "../../artifacts/contracts/AgenticCommerce.sol/AgenticCommerce.json"), "utf-8"))
const erc20Artifact = JSON.parse(readFileSync(join(__dirname, "../../artifacts/contracts/MockERC20.sol/MockERC20.json"), "utf-8"))

jest.mock("../../src/chain.js", () => ({
  publicClient: {},
  makeWalletClient: jest.fn(),
  CONTRACT_ADDRESS: process.env.CONTRACT_ADDRESS ?? "0x0000000000000000000000000000000000000001",
  TOKEN_ADDRESS: process.env.TOKEN_ADDRESS ?? "0x0000000000000000000000000000000000000002",
  AGENTIC_COMMERCE_ABI: acArtifact.abi,
  ERC20_ABI: erc20Artifact.abi,
}))

import { createPublicClient, createWalletClient, http } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { hardhat } from "viem/chains"
import * as dotenv from "dotenv"
import { processJob } from "../../src/evaluator/daemon.js"
import type { LLMOutput } from "../../src/types.js"

dotenv.config()

const RPC = process.env.RPC_URL ?? "http://127.0.0.1:8545"
const CONTRACT = process.env.CONTRACT_ADDRESS as `0x${string}`
const TOKEN = process.env.TOKEN_ADDRESS as `0x${string}`

const AGENTIC_COMMERCE_ABI = acArtifact.abi
const ERC20_ABI = erc20Artifact.abi

const publicClient = createPublicClient({ chain: hardhat, transport: http(RPC) })

function wallet(pk: string) {
  return createWalletClient({
    account: privateKeyToAccount(pk as `0x${string}`),
    chain: hardhat,
    transport: http(RPC),
  })
}

const ZERO_BYTES32 = `0x${"0".repeat(64)}` as `0x${string}`

describe("full EIP-8183 flow", () => {
  it("create → fund → submit → AI evaluate → Completed on-chain", async () => {
    if (!CONTRACT) {
      console.log("Skipping: CONTRACT_ADDRESS not set")
      return
    }

    const clientWallet = wallet(process.env.CLIENT_PK!)
    const providerWallet = wallet(process.env.PROVIDER_PK!)
    const evaluatorWallet = wallet(process.env.EVALUATOR_PK!)

    const budget = BigInt("1000000000000000000") // 1 token (18 decimals)
    const expiredAt = BigInt(Math.floor(Date.now() / 1000) + 3600)
    const description = "TASK: Write hello\n\nRUBRIC: Must contain the word hello"

    // 1. createJob
    const createHash = await clientWallet.writeContract({
      address: CONTRACT, abi: AGENTIC_COMMERCE_ABI, functionName: "createJob",
      args: [providerWallet.account.address, evaluatorWallet.account.address, expiredAt, description, "0x0000000000000000000000000000000000000000" as `0x${string}`],
    })
    const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash })
    const jobId = BigInt(createReceipt.logs[0].topics[1] ?? "0x1")

    // 2. setBudget + approve + fund
    await publicClient.waitForTransactionReceipt({
      hash: await clientWallet.writeContract({
        address: CONTRACT, abi: AGENTIC_COMMERCE_ABI, functionName: "setBudget", args: [jobId, budget],
      }),
    })
    await publicClient.waitForTransactionReceipt({
      hash: await clientWallet.writeContract({
        address: TOKEN, abi: ERC20_ABI, functionName: "approve", args: [CONTRACT, budget],
      }),
    })
    await publicClient.waitForTransactionReceipt({
      hash: await clientWallet.writeContract({
        address: CONTRACT, abi: AGENTIC_COMMERCE_ABI, functionName: "fund", args: [jobId, budget],
      }),
    })

    // 3. submit work
    await publicClient.waitForTransactionReceipt({
      hash: await providerWallet.writeContract({
        address: CONTRACT, abi: AGENTIC_COMMERCE_ABI, functionName: "submit",
        args: [jobId, "hello evaluator!"],
      }),
    })

    // 4. processJob with mock LLM → complete()
    const mockLLM = async (_prompt: string): Promise<LLMOutput | null> => ({ pass: true, score: 9, reasoning: "Contains hello" })

    const complete = async (id: bigint): Promise<`0x${string}`> => {
      const hash = await evaluatorWallet.writeContract({
        address: CONTRACT, abi: AGENTIC_COMMERCE_ABI, functionName: "complete", args: [id, ZERO_BYTES32],
      })
      await publicClient.waitForTransactionReceipt({ hash })
      return hash
    }
    const reject = async (_id: bigint): Promise<`0x${string}`> => {
      throw new Error("should not reject")
    }

    const result = await processJob({
      jobId, task: "Write hello", rubric: "Must contain the word hello",
      deliverable: "hello evaluator!", runLLM: mockLLM, complete, reject,
    })

    expect(result).not.toBeNull()
    expect(result!.pass).toBe(true)

    // 5. Verify on-chain status = Completed (3)
    const job = await publicClient.readContract({
      address: CONTRACT, abi: AGENTIC_COMMERCE_ABI, functionName: "getJob", args: [jobId],
    }) as { status: number }
    expect(job.status).toBe(3)
  }, 60_000)
})
