import { ethers, network, run } from "hardhat";

async function main() {
  console.log("Deploying FieldCert to", network.name, "...");

  const fieldCert = await ethers.deployContract("FieldCert");
  await fieldCert.waitForDeployment();

  const address = await fieldCert.getAddress();
  console.log("FieldCert deployed to:", address);

  // Verify on Etherscan (skip on localhost)
  if (network.name !== "hardhat" && network.name !== "localhost") {
    console.log("Waiting for block confirmations...");
    const deployTx = fieldCert.deploymentTransaction();
    if (deployTx) {
      await deployTx.wait(5);
    }

    console.log("Verifying on Etherscan...");
    try {
      await run("verify:verify", {
        address: address,
        constructorArguments: [],
      });
      console.log("Verified on Etherscan!");
    } catch (err: any) {
      if (err.message.includes("Already Verified")) {
        console.log("Contract already verified.");
      } else {
        console.error("Verification failed:", err.message);
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
