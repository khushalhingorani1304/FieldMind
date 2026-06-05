import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

describe("FieldCert", function () {
  async function deployFixture() {
    const [owner, farmer1, farmer2] = await ethers.getSigners();
    const fieldCert = await ethers.deployContract("FieldCert");
    return { fieldCert, owner, farmer1, farmer2 };
  }

  function makeCertData(overrides: Partial<{
    gpsLat: bigint;
    gpsLon: bigint;
    cropType: string;
    healthScore: number;
    yieldEstimatePercentile: number;
    analysisTimestamp: number;
    seasonId: string;
    ipfsMetadataHash: string;
  }> = {}) {
    return {
      gpsLat: overrides.gpsLat ?? 28613900n,
      gpsLon: overrides.gpsLon ?? 77209000n,
      cropType: overrides.cropType ?? "wheat",
      healthScore: overrides.healthScore ?? 75,
      yieldEstimatePercentile: overrides.yieldEstimatePercentile ?? 62,
      analysisTimestamp: overrides.analysisTimestamp ?? Math.floor(Date.now() / 1000),
      seasonId: overrides.seasonId ?? "rabi_2025-26",
      ipfsMetadataHash: overrides.ipfsMetadataHash ?? "QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
    };
  }

  describe("Minting", function () {
    it("should mint a FieldCert to the caller", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      const data = makeCertData();
      const tx = await fieldCert.connect(farmer1).mintCert(data);
      await tx.wait();

      expect(await fieldCert.balanceOf(farmer1.address)).to.equal(1);
      expect(await fieldCert.totalMinted()).to.equal(1);
    });

    it("should store cert data correctly", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      const data = makeCertData({ healthScore: 82, cropType: "rice" });
      await fieldCert.connect(farmer1).mintCert(data);

      const stored = await fieldCert.getCertData(0);
      expect(stored.cropType).to.equal("rice");
      expect(stored.healthScore).to.equal(82);
      expect(stored.gpsLat).to.equal(28613900n);
    });

    it("should emit FieldCertMinted event", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      const data = makeCertData();
      await expect(fieldCert.connect(farmer1).mintCert(data))
        .to.emit(fieldCert, "FieldCertMinted")
        .withArgs(0, farmer1.address, "wheat", 75, "rabi_2025-26");
    });

    it("should allow any address to mint", async function () {
      const { fieldCert, owner, farmer1, farmer2 } = await loadFixture(deployFixture);

      await fieldCert.connect(owner).mintCert(makeCertData());
      await fieldCert.connect(farmer1).mintCert(makeCertData());
      await fieldCert.connect(farmer2).mintCert(makeCertData());

      expect(await fieldCert.totalMinted()).to.equal(3);
      expect(await fieldCert.balanceOf(owner.address)).to.equal(1);
      expect(await fieldCert.balanceOf(farmer1.address)).to.equal(1);
      expect(await fieldCert.balanceOf(farmer2.address)).to.equal(1);
    });

    it("should reject healthScore > 100", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      const data = makeCertData({ healthScore: 101 });
      await expect(fieldCert.connect(farmer1).mintCert(data))
        .to.be.revertedWith("healthScore must be 0-100");
    });

    it("should reject empty cropType", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      const data = makeCertData({ cropType: "" });
      await expect(fieldCert.connect(farmer1).mintCert(data))
        .to.be.revertedWith("cropType required");
    });
  });

  describe("Certificate History", function () {
    it("should return all token IDs for a farmer", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      await fieldCert.connect(farmer1).mintCert(makeCertData({ seasonId: "rabi_2024-25" }));
      await fieldCert.connect(farmer1).mintCert(makeCertData({ seasonId: "kharif_2025" }));
      await fieldCert.connect(farmer1).mintCert(makeCertData({ seasonId: "rabi_2025-26" }));

      const history = await fieldCert.getCertHistory(farmer1.address);
      expect(history.length).to.equal(3);
      expect(history[0]).to.equal(0);
      expect(history[1]).to.equal(1);
      expect(history[2]).to.equal(2);
    });

    it("should return empty array for address with no certs", async function () {
      const { fieldCert, farmer2 } = await loadFixture(deployFixture);

      const history = await fieldCert.getCertHistory(farmer2.address);
      expect(history.length).to.equal(0);
    });
  });

  describe("Credit Score", function () {
    it("should return 0 for address with no certs", async function () {
      const { fieldCert, farmer2 } = await loadFixture(deployFixture);

      expect(await fieldCert.computeCreditScore(farmer2.address)).to.equal(0);
    });

    it("should compute score for single season", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      await fieldCert.connect(farmer1).mintCert(makeCertData({ healthScore: 80 }));

      // Single season: (80 * 10) / 1 = 800, no season bonus
      expect(await fieldCert.computeCreditScore(farmer1.address)).to.equal(800);
    });

    it("should compute score with season bonus for 3 seasons", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      await fieldCert.connect(farmer1).mintCert(makeCertData({ healthScore: 70, seasonId: "rabi_2024-25" }));
      await fieldCert.connect(farmer1).mintCert(makeCertData({ healthScore: 75, seasonId: "kharif_2025" }));
      await fieldCert.connect(farmer1).mintCert(makeCertData({ healthScore: 80, seasonId: "rabi_2025-26" }));

      // Average health: (70+75+80)/3 = 75, scaled to 750
      // Season bonus: (3-1) * 50 = 100
      // Total: 850
      expect(await fieldCert.computeCreditScore(farmer1.address)).to.equal(850);
    });

    it("should cap credit score at 1000", async function () {
      const { fieldCert, farmer1 } = await loadFixture(deployFixture);

      // 5 seasons with health 100 each
      for (let i = 0; i < 5; i++) {
        await fieldCert.connect(farmer1).mintCert(
          makeCertData({ healthScore: 100, seasonId: `season_${i}` })
        );
      }

      // Average health: 100 * 10 = 1000
      // Season bonus: min(4*50, 200) = 200
      // Total: min(1200, 1000) = 1000
      expect(await fieldCert.computeCreditScore(farmer1.address)).to.equal(1000);
    });
  });
});
