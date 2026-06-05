// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/token/ERC721/extensions/ERC721Enumerable.sol";

/**
 * @title FieldCert
 * @notice On-chain agricultural field health certificates as NFTs.
 *         Any wallet can mint their own FieldCert — no access control.
 *         Used to build a verifiable farming credit score.
 */
contract FieldCert is ERC721Enumerable {
    struct FieldCertData {
        int256 gpsLat;              // latitude × 1e6  (e.g., 28613900 = 28.6139)
        int256 gpsLon;              // longitude × 1e6
        string cropType;            // e.g., "wheat"
        uint8 healthScore;          // 0-100
        uint8 yieldEstimatePercentile; // 0-100
        uint256 analysisTimestamp;  // unix timestamp
        string seasonId;            // e.g., "rabi_2025-26"
        string ipfsMetadataHash;    // e.g., "QmXoyp..."
    }

    uint256 private _nextTokenId;
    mapping(uint256 => FieldCertData) private _certData;

    event FieldCertMinted(
        uint256 indexed tokenId,
        address indexed farmer,
        string cropType,
        uint8 healthScore,
        string seasonId
    );

    constructor() ERC721("FieldCert", "FCRT") {}

    /**
     * @notice Mint a new FieldCert NFT to the caller.
     * @param data The certificate data to store on-chain.
     * @return tokenId The ID of the newly minted token.
     */
    function mintCert(FieldCertData calldata data) external returns (uint256) {
        require(data.healthScore <= 100, "healthScore must be 0-100");
        require(data.yieldEstimatePercentile <= 100, "yieldPercentile must be 0-100");
        require(bytes(data.cropType).length > 0, "cropType required");
        require(bytes(data.seasonId).length > 0, "seasonId required");

        uint256 tokenId = _nextTokenId++;
        _safeMint(msg.sender, tokenId);
        _certData[tokenId] = data;

        emit FieldCertMinted(
            tokenId,
            msg.sender,
            data.cropType,
            data.healthScore,
            data.seasonId
        );

        return tokenId;
    }

    /**
     * @notice Get all token IDs owned by a farmer.
     * @param farmer The wallet address.
     * @return tokenIds Array of token IDs.
     */
    function getCertHistory(address farmer) external view returns (uint256[] memory) {
        uint256 balance = balanceOf(farmer);
        uint256[] memory tokenIds = new uint256[](balance);
        for (uint256 i = 0; i < balance; i++) {
            tokenIds[i] = tokenOfOwnerByIndex(farmer, i);
        }
        return tokenIds;
    }

    /**
     * @notice Get the on-chain data for a specific certificate.
     * @param tokenId The token ID.
     * @return The FieldCertData struct.
     */
    function getCertData(uint256 tokenId) external view returns (FieldCertData memory) {
        _requireOwned(tokenId);
        return _certData[tokenId];
    }

    /**
     * @notice Compute a farming credit score (0-1000) from all certificates
     *         owned by a farmer. Score is based on average health scores
     *         weighted by number of seasons.
     * @param farmer The wallet address.
     * @return score 0-1000 credit score.
     */
    function computeCreditScore(address farmer) external view returns (uint256) {
        uint256 balance = balanceOf(farmer);
        if (balance == 0) return 0;

        uint256 totalHealth = 0;
        for (uint256 i = 0; i < balance; i++) {
            uint256 tokenId = tokenOfOwnerByIndex(farmer, i);
            totalHealth += _certData[tokenId].healthScore;
        }

        // Average health (0-100) scaled to 0-1000
        // Plus a bonus for consistency: +50 per season after the first, capped
        uint256 avgHealth = (totalHealth * 10) / balance; // 0-1000
        uint256 seasonBonus = (balance > 1) ? (balance - 1) * 50 : 0;
        if (seasonBonus > 200) seasonBonus = 200;

        uint256 score = avgHealth + seasonBonus;
        if (score > 1000) score = 1000;

        return score;
    }

    /**
     * @notice Total number of FieldCerts ever minted.
     */
    function totalMinted() external view returns (uint256) {
        return _nextTokenId;
    }
}
