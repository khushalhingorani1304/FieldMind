"""
Read-only helpers for FieldCert NFT contract interaction.

NO signing or sending transactions — that happens in the frontend via MetaMask.
This module only:
  - Prepares mint data (uploads to IPFS + encodes struct for frontend)
  - Reads on-chain cert data
  - Calls view functions (computeCreditScore)
"""

import json
import logging
import math
from pathlib import Path
from typing import Any

from web3 import Web3

from app.config import settings
from app.blockchain.ipfs import upload_metadata

logger = logging.getLogger(__name__)

# ════════════════════════════════════════════════════════════════════════
# CONTRACT ABI
# ════════════════════════════════════════════════════════════════════════

_ABI_PATH = Path(__file__).resolve().parent / "FieldCert_abi.json"

_abi_cache: list[dict] | None = None


def _load_abi() -> list[dict]:
    global _abi_cache
    if _abi_cache is not None:
        return _abi_cache
    with open(_ABI_PATH) as f:
        _abi_cache = json.load(f)
    return _abi_cache


def _get_w3() -> Web3:
    """Get a Web3 instance connected to the configured RPC."""
    if not settings.ETHEREUM_RPC_URL:
        raise RuntimeError("ETHEREUM_RPC_URL not configured")
    return Web3(Web3.HTTPProvider(settings.ETHEREUM_RPC_URL))


def _get_contract(w3: Web3):
    """Get the FieldCert contract instance."""
    if not settings.FIELDCERT_CONTRACT_ADDRESS:
        raise RuntimeError("FIELDCERT_CONTRACT_ADDRESS not configured")
    address = w3.to_checksum_address(settings.FIELDCERT_CONTRACT_ADDRESS)
    return w3.eth.contract(address=address, abi=_load_abi())


# ════════════════════════════════════════════════════════════════════════
# SEASON ID HELPER
# ════════════════════════════════════════════════════════════════════════

def _compute_season_id(crop_data: dict) -> str:
    """Derive a season ID like 'rabi_2025-26' from analysis crop data."""
    season = crop_data.get("season", "unknown")
    harvest = crop_data.get("harvest_window", {})
    year = harvest.get("year", 2025) if isinstance(harvest, dict) else 2025

    if season.lower() == "rabi":
        return f"rabi_{year}-{str(year + 1)[-2:]}"
    elif season.lower() == "kharif":
        return f"kharif_{year}"
    elif season.lower() == "zaid":
        return f"zaid_{year}"
    return f"{season}_{year}"


# ════════════════════════════════════════════════════════════════════════
# PREPARE MINT DATA (for frontend to send via MetaMask)
# ════════════════════════════════════════════════════════════════════════

async def prepare_mint_data(analysis_result: dict, analysis_row: Any) -> dict:
    """
    Upload metadata to IPFS, encode FieldCertData struct for the frontend.

    Returns dict with:
      - ipfs_url: full IPFS gateway URL
      - ipfs_cid: raw CID
      - contract_address: deployed FieldCert address
      - contract_abi: full ABI (frontend needs it to call mintCert)
      - encoded_cert_data: tuple-encoded struct values for mintCert()
    """
    # Upload metadata to IPFS
    cid = await upload_metadata(analysis_result, analysis_row)

    # Extract values for the on-chain struct
    health = analysis_result.get("health", {})
    crop = analysis_result.get("crop", {})
    forecast = analysis_result.get("forecast", {})

    lat = getattr(analysis_row, "lat", 0)
    lon = getattr(analysis_row, "lon", 0)

    health_score = min(int(health.get("score", 0)), 100)
    yield_percentile = min(int(forecast.get("yield_percentile", 50)), 100)
    crop_type = crop.get("type", "unknown")
    season_id = _compute_season_id(crop)
    analysis_timestamp = int(
        getattr(analysis_row, "created_at", None).timestamp()
        if getattr(analysis_row, "created_at", None)
        else 0
    )

    # GPS scaled to int (× 1e6)
    gps_lat = int(round(lat * 1_000_000))
    gps_lon = int(round(lon * 1_000_000))

    # The struct fields in order matching FieldCertData
    cert_data = {
        "gpsLat": gps_lat,
        "gpsLon": gps_lon,
        "cropType": crop_type,
        "healthScore": health_score,
        "yieldEstimatePercentile": yield_percentile,
        "analysisTimestamp": analysis_timestamp,
        "seasonId": season_id,
        "ipfsMetadataHash": cid,
    }

    abi = _load_abi()

    return {
        "ipfs_url": f"https://gateway.pinata.cloud/ipfs/{cid}",
        "ipfs_cid": cid,
        "contract_address": settings.FIELDCERT_CONTRACT_ADDRESS,
        "contract_abi": abi,
        "encoded_cert_data": cert_data,
    }


# ════════════════════════════════════════════════════════════════════════
# READ ON-CHAIN DATA
# ════════════════════════════════════════════════════════════════════════

def get_certs_for_wallet(wallet_address: str) -> list[dict]:
    """
    Read all FieldCerts owned by a wallet from the contract.

    Returns list of dicts with token data.
    """
    w3 = _get_w3()
    contract = _get_contract(w3)
    address = w3.to_checksum_address(wallet_address)

    token_ids = contract.functions.getCertHistory(address).call()

    certs = []
    for token_id in token_ids:
        data = contract.functions.getCertData(token_id).call()
        # data is a tuple: (gpsLat, gpsLon, cropType, healthScore,
        #                    yieldEstimatePercentile, analysisTimestamp,
        #                    seasonId, ipfsMetadataHash)
        certs.append({
            "token_id": token_id,
            "gps_lat": data[0] / 1_000_000,
            "gps_lon": data[1] / 1_000_000,
            "crop_type": data[2],
            "health_score": data[3],
            "yield_percentile": data[4],
            "analysis_timestamp": data[5],
            "season_id": data[6],
            "ipfs_hash": data[7],
            "ipfs_url": f"https://gateway.pinata.cloud/ipfs/{data[7]}" if data[7] else "",
        })

    return certs


def get_credit_score(wallet_address: str) -> dict:
    """
    Call computeCreditScore() view function on-chain.

    Returns dict with score, num_seasons, and avg_health.
    """
    w3 = _get_w3()
    contract = _get_contract(w3)
    address = w3.to_checksum_address(wallet_address)

    score = contract.functions.computeCreditScore(address).call()
    balance = contract.functions.balanceOf(address).call()

    # Compute avg health by reading individual certs
    avg_health = 0.0
    if balance > 0:
        token_ids = contract.functions.getCertHistory(address).call()
        total_health = 0
        for tid in token_ids:
            data = contract.functions.getCertData(tid).call()
            total_health += data[3]  # healthScore
        avg_health = round(total_health / balance, 1)

    return {
        "score": score,
        "num_seasons": balance,
        "avg_health": avg_health,
    }
