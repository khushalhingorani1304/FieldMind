"""
Blockchain API endpoints for FieldCert NFT interaction.

- POST /prepare-mint — uploads metadata to IPFS, returns data for MetaMask tx
- GET /certs/{wallet_address} — reads on-chain cert data for a wallet
- GET /credit-score/{wallet_address} — calls computeCreditScore() view function
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.analysis.models import Analysis
from app.blockchain.minter import prepare_mint_data, get_certs_for_wallet, get_credit_score

router = APIRouter(prefix="/api/blockchain", tags=["blockchain"])


# ── Request / Response schemas ────────────────────────────────────────


class PrepareMintRequest(BaseModel):
    analysis_id: str


class PrepareMintResponse(BaseModel):
    ipfs_url: str
    ipfs_cid: str
    contract_address: str
    contract_abi: list
    encoded_cert_data: dict


class CertItem(BaseModel):
    token_id: int
    gps_lat: float
    gps_lon: float
    crop_type: str
    health_score: int
    yield_percentile: int
    analysis_timestamp: int
    season_id: str
    ipfs_hash: str
    ipfs_url: str


class CreditScoreResponse(BaseModel):
    score: int
    num_seasons: int
    avg_health: float


# ── Endpoints ─────────────────────────────────────────────────────────


@router.post("/prepare-mint", response_model=PrepareMintResponse)
async def prepare_mint(body: PrepareMintRequest, db: AsyncSession = Depends(get_db)):
    """
    Upload analysis metadata to IPFS and return everything the frontend
    needs to send the mintCert() transaction via MetaMask.
    """
    try:
        uid = uuid.UUID(body.analysis_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid analysis_id format")

    row = await db.get(Analysis, uid)
    if not row:
        raise HTTPException(status_code=404, detail="Analysis not found")
    if row.status != "completed":
        raise HTTPException(status_code=400, detail="Analysis not yet completed")
    if not row.result_json:
        raise HTTPException(status_code=400, detail="Analysis has no results")

    try:
        result = await prepare_mint_data(row.result_json, row)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))

    return PrepareMintResponse(**result)


@router.get("/certs/{wallet_address}", response_model=list[CertItem])
async def list_certs(wallet_address: str):
    """Read all FieldCerts owned by a wallet from the on-chain contract."""
    try:
        certs = get_certs_for_wallet(wallet_address)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid wallet address: {exc}")

    return [CertItem(**c) for c in certs]


@router.get("/credit-score/{wallet_address}", response_model=CreditScoreResponse)
async def credit_score(wallet_address: str):
    """Call computeCreditScore() on-chain view function for a wallet."""
    try:
        result = get_credit_score(wallet_address)
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid wallet address: {exc}")

    return CreditScoreResponse(**result)
