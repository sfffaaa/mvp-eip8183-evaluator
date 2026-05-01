import { createPublicClient, createWalletClient, http } from "viem"
import { privateKeyToAccount } from "viem/accounts"
import { avalancheFuji, hardhat } from "viem/chains"
import * as dotenv from "dotenv"
import { readFileSync } from "fs"
import { fileURLToPath } from "url"
import { dirname, join } from "path"

dotenv.config()

const __dir = dirname(fileURLToPath(import.meta.url))

function loadABI(filePath: string): unknown[] {
  try {
    const content = readFileSync(filePath, "utf-8")
    return (JSON.parse(content) as { abi: unknown[] }).abi
  } catch (err) {
    const isENOENT = err instanceof Error && (err as NodeJS.ErrnoException).code === "ENOENT"
    throw new Error(isENOENT ? `ABI not found at ${filePath} — run 'npm run compile' first` : String(err))
  }
}

export const AGENTIC_COMMERCE_ABI = loadABI(
  join(__dir, "../artifacts/contracts/AgenticCommerce.sol/AgenticCommerce.json")
)
export const ERC20_ABI = loadABI(
  join(__dir, "../artifacts/contracts/MockERC20.sol/MockERC20.json")
)

const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8545"
const isLocal = rpcUrl.includes("localhost") || rpcUrl.includes("127.0.0.1")
const chain = isLocal ? hardhat : avalancheFuji

export const publicClient = createPublicClient({ chain, transport: http(rpcUrl) })

export function makeWalletClient(privateKey: `0x${string}`) {
  const account = privateKeyToAccount(privateKey)
  return createWalletClient({ account, chain, transport: http(rpcUrl) })
}

export const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS as `0x${string}`
export const TOKEN_ADDRESS = process.env.TOKEN_ADDRESS as `0x${string}`
