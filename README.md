# EIP-8183 AI Evaluator

An AI-powered evaluator daemon for [EIP-8183 (Agentic Commerce)](https://eips.ethereum.org/EIPS/eip-8183) on-chain job markets. Clients post tasks with rubrics and budgets; providers submit work; an evaluator daemon automatically evaluates deliverables using codex or claude CLI, then settles the job on-chain with `complete()` or `reject()`.

## Architecture

```
┌─────────────┐     ┌────────────────┐     ┌──────────────┐
│ Client CLI  │     │ Provider CLI    │     │ Dashboard    │
│ create-job  │     │ submit-work     │     │ list-jobs    │
└──────┬──────┘     └────────┬────────┘     └──────┬───────┘
       │                     │                      │
       └─────────────────────┼──────────────────────┘
                             │
                    ┌────────▼────────┐
                    │ AgenticCommerce │
                    │ EIP-8183 Escrow │
                    └────────┬────────┘
                             │
                 ┌───────────▼──────────────┐
                 │ AI Evaluator Daemon      │
                 ├──────────────────────────┤
                 │ 1. Poll JobSubmitted     │
                 │ 2. Fetch job & rubric   │
                 │ 3. Build prompt         │
                 │ 4. Call LLM (codex CLI/ │
                 │    claude CLI)          │
                 │ 5. Parse {pass,score,   │
                 │    reasoning}           │
                 │ 6. complete() or        │
                 │    reject() on-chain    │
                 │ 7. Log evaluation       │
                 └──────────────────────────┘
```

## Quick Start

### Prerequisites

- Node.js 18+
- A local Hardhat node or access to Avalanche Fuji testnet

### 1. Install & compile

```bash
npm install
npm run compile
```

### 2. Deploy contracts

For local testing:

```bash
# Terminal 1: Start local Hardhat node (persists for ~20 minutes)
npx hardhat node

# Terminal 2: Deploy contracts
npm run deploy:local

# You'll see two addresses in the output:
#   AgenticCommerce: 0x...
#   MockERC20: 0x...
# 
# Copy these into .env
cp .env.example .env
# Edit .env with CONTRACT_ADDRESS and TOKEN_ADDRESS from deploy output
```

For Avalanche Fuji:

```bash
# Set DEPLOYER_PK, CLIENT_PK, EVALUATOR_PK in .env
# Set RPC_URL to a Fuji endpoint
npm run deploy:fuji
```

### 3. Run the full demo (local)

```bash
# Terminal 1: Start Hardhat node (if not running)
npx hardhat node

# Terminal 2: Deploy contracts and start evaluator daemon
npm run deploy:local
# Edit .env with addresses from output
EVALUATOR=codex npm run evaluator

# Terminal 3: Create a job
npm run create-job -- \
  --task "Write a haiku about blockchain" \
  --rubric "Must be 5-7-5 syllables. Must mention chain or block." \
  --budget 10 \
  --provider 0x70997970C51812e339D9B73b0245ad59ba6A025D

# Terminal 4: Submit work
npm run submit-work -- \
  --job-id 1 \
  --output "Blocks form a long chain, / Cryptography seals each link, / Truth lives forever."

# Wait ~30 seconds for daemon to poll and evaluate
# View results:
npm run list-jobs

# Evaluation results saved to evaluation.jsonl
cat evaluation.jsonl | jq .
```

### Environment Setup

Copy `.env.example` to `.env` and fill in:

```bash
# Chain RPC
RPC_URL=http://127.0.0.1:8545

# Contract addresses (from deploy output)
CONTRACT_ADDRESS=0x...
TOKEN_ADDRESS=0x...

# Private keys (test accounts from `npx hardhat node`)
DEPLOYER_PK=0x...          # Account 0 (can be any account for deploy)
CLIENT_PK=0x...            # Account 1 (posts jobs)
PROVIDER_PK=0x...          # Account 2 (submits work)
EVALUATOR_PK=0x...         # Account 3 (runs daemon)

# AI backend
EVALUATOR=codex            # "codex" or "claude"

# Polling
POLL_INTERVAL_MS=30000     # 30 seconds
```

To get test accounts and keys from Hardhat:

```bash
npx hardhat node

# Output shows:
# Account #0: 0x... (10000 ETH)
#   Private Key: 0x...
# Account #1: 0x... (10000 ETH)
#   Private Key: 0x...
# ... (copy 4 accounts for DEPLOYER, CLIENT, PROVIDER, EVALUATOR)
```

## CLI Reference

| Command | Purpose | Flags | Example |
|---------|---------|-------|---------|
| `npm run create-job` | Create job and fund escrow | `--task`, `--rubric`, `--budget`, `--provider` | `npm run create-job -- --task "Fix bug" --rubric "Must pass tests" --budget 5 --provider 0x70...` |
| `npm run submit-work` | Submit deliverable to job | `--job-id`, `--output` | `npm run submit-work -- --job-id 1 --output "Fixed XYZ in file.ts"` |
| `npm run list-jobs` | Print all jobs (read-only) | — | `npm run list-jobs` |
| `npm run evaluator` | Start AI evaluator daemon | `EVALUATOR` env var | `EVALUATOR=codex npm run evaluator` |

## Evaluator Daemon Behavior

The daemon runs in a loop, polling for `JobSubmitted` events:

1. **Poll interval** (default 30s): Check for new job submissions
2. **For each submission**:
   - Verify job is assigned to this evaluator (skip others)
   - Check job status is `Submitted` (skip already-settled or expired jobs)
   - Reject oversized content (>32 KB description or deliverable)
   - Fetch job metadata and rubric from contract
   - Build a prompt: `[TASK] + [RUBRIC] + [DELIVERABLE]`
   - Call LLM (codex CLI or claude CLI) to evaluate
   - Parse JSON response: `{ pass: bool, score: 0-10, reasoning: string }`
   - Call `complete(jobId)` if pass, or `reject(jobId)` if fail — verify tx receipt
   - Log evaluation result to `evaluation.jsonl`

3. **Graceful error handling**:
   - LLM errors: Skip job, log warning, continue polling
   - Transaction reverts: Detected via receipt status, logged as error
   - Job isolation: One failing job does not abort processing of others
   - Network errors: Retry on next poll interval

## Logging

Evaluation results are logged to `evaluation.jsonl` (one JSON object per line):

```json
{
  "jobId": 1,
  "pass": true,
  "score": 9,
  "reasoning": "The haiku follows 5-7-5 structure perfectly and poetically captures blockchain concepts.",
  "evaluator": "codex",
  "ts": "2025-05-01T12:34:56.789Z",
  "txHash": "0x..."
}
```

## Testing

```bash
# Run all unit tests (14 tests across 4 files)
npm run test

# Unit tests:
# - prompt.test.ts: 4 tests (task/rubric parsing, prompt building)
# - llm.test.ts: 4 tests (LLM output parsing, subprocess handling)
# - log.test.ts: 3 tests (evaluation result logging)
# - daemon.test.ts: 3 tests (job processing, complete/reject, error handling)
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Contracts** | Solidity 0.8.20, Hardhat |
| **Chain Client** | viem v2 |
| **Runtime** | Node.js 18+, TypeScript ESM |
| **LLM Integration** | codex CLI / claude CLI (subprocess) |
| **Dashboard** | Vanilla HTML + viem CDN |
| **Test Framework** | Jest |
| **Chain Targets** | Localhost Hardhat, Avalanche Fuji |

## Deployment Checklist

Before deploying to production:

- [ ] Set strong private keys (not test keys from `hardhat node`)
- [ ] Deploy contracts: `npm run deploy:fuji`
- [ ] Set all 7 env vars in `.env` (do not commit `.env`)
- [ ] Start daemon: `EVALUATOR=codex npm run evaluator`
- [ ] Monitor logs: Watch for `[daemon] job X: complete/reject`
- [ ] Verify evaluations: Check `evaluation.jsonl`

## Common Issues

**LLM subprocess not found**

```
[llm] spawn error: ENOENT
```

Solution: Ensure codex or claude CLI is installed globally:

```bash
# For codex (OpenAI)
npm install -g @openai/codex-cli

# For claude (Anthropic)
npm install -g @anthropic-ai/claude-cli
```

**Hardhat node exited**

The local Hardhat node times out after ~20 minutes. Restart it:

```bash
npx hardhat node
# Re-deploy contracts and restart daemon
```

**Job not evaluated**

Check that daemon is running and RPC_URL is correct:

```bash
# Verify daemon is polling
grep "\[daemon\]" <output> | tail -5

# Check RPC connectivity
curl -X POST http://127.0.0.1:8545 \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"eth_blockNumber","params":[],"id":1}'
```

## File Structure

```
.
├── contracts/
│   ├── AgenticCommerce.sol       # EIP-8183 escrow contract
│   ├── MockERC20.sol             # Test token
│   └── interfaces/
│       ├── IAgenticCommerce.sol
│       └── IACPHook.sol
├── src/
│   ├── cli/
│   │   ├── create-job.ts         # Client: create job
│   │   ├── submit-work.ts        # Provider: submit deliverable
│   │   └── list-jobs.ts          # Dashboard: view jobs
│   ├── evaluator/
│   │   ├── daemon.ts             # Main polling loop
│   │   ├── prompt.ts             # Prompt builder
│   │   ├── llm.ts                # LLM subprocess handler
│   │   └── log.ts                # evaluation.jsonl logger
│   ├── chain.ts                  # viem clients + contract ABI
│   └── types.ts                  # TypeScript interfaces
├── test/
│   ├── evaluator/
│   │   ├── prompt.test.ts
│   │   ├── llm.test.ts
│   │   ├── log.test.ts
│   │   └── daemon.test.ts
│   └── integration/
│       └── e2e.test.ts           # Full flow test
├── scripts/
│   └── deploy.ts                 # Hardhat deployment script
└── dashboard/
    └── index.html                # Web UI (viem CDN)
```

## References

- [EIP-8183 Specification](https://eips.ethereum.org/EIPS/eip-8183)
- [Hardhat Docs](https://hardhat.org)
- [viem Documentation](https://viem.sh)
- [Solidity 0.8.20](https://docs.soliditylang.org)
