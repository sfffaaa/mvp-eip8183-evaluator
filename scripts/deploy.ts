import hre from "hardhat"
const { ethers } = hre

async function main() {
  const [deployer] = await ethers.getSigners()
  console.log("Deploying with:", deployer.address)

  const Token = await ethers.getContractFactory("MockERC20")
  const token = await Token.deploy("MockUSD", "MUSD", ethers.parseUnits("1000000", 18))
  await token.waitForDeployment()
  const tokenAddress = await token.getAddress()
  console.log("MockERC20:", tokenAddress)

  const AC = await ethers.getContractFactory("AgenticCommerce")
  const ac = await AC.deploy(tokenAddress)
  await ac.waitForDeployment()
  const contractAddress = await ac.getAddress()
  console.log("AgenticCommerce:", contractAddress)

  if (process.env.CLIENT_PK) {
    const clientWallet = new ethers.Wallet(process.env.CLIENT_PK, ethers.provider)
    await token.transfer(clientWallet.address, ethers.parseUnits("10000", 18))
    console.log("Minted 10000 MUSD to client:", clientWallet.address)
  }

  console.log("\nAdd to .env:")
  console.log(`CONTRACT_ADDRESS=${contractAddress}`)
  console.log(`TOKEN_ADDRESS=${tokenAddress}`)
}

main().catch(console.error)
