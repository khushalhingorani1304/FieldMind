"""
Razorpay payment integration for PRO plan upgrades.

Uses the razorpay Python SDK for order creation and
HMAC SHA256 signature verification.
"""

import asyncio
import hashlib
import hmac
import logging
import uuid

import razorpay
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.payments.models import Payment

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/payments", tags=["payments"])

PRO_AMOUNT_PAISE = 49900  # ₹499


# ── Razorpay client ─────────────────────────────────────────────────────


def _get_razorpay_client() -> razorpay.Client:
    if not settings.RAZORPAY_KEY_ID or not settings.RAZORPAY_KEY_SECRET:
        raise HTTPException(
            status_code=503,
            detail="Payment service not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
        )
    return razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))


# ── Schemas ──────────────────────────────────────────────────────────────


class CreateOrderRequest(BaseModel):
    user_id: str
    plan: str = "PRO"


class CreateOrderResponse(BaseModel):
    order_id: str
    amount: int
    currency: str = "INR"


class VerifyRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


class VerifyResponse(BaseModel):
    verified: bool
    plan: str | None = None


# ── Endpoints ────────────────────────────────────────────────────────────


@router.post("/create-order", response_model=CreateOrderResponse, status_code=201)
async def create_order(
    body: CreateOrderRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create a Razorpay order for the PRO plan."""
    client = _get_razorpay_client()
    receipt = f"fm_{uuid.uuid4().hex[:12]}"

    try:
        order = await asyncio.to_thread(
            client.order.create,
            {
                "amount": PRO_AMOUNT_PAISE,
                "currency": "INR",
                "receipt": receipt,
                "notes": {"user_id": body.user_id, "plan": body.plan},
            },
        )
    except razorpay.errors.BadRequestError as exc:
        logger.error("Razorpay order creation failed: %s", exc)
        raise HTTPException(status_code=400, detail=f"Razorpay error: {exc}")
    except Exception as exc:
        logger.error("Razorpay SDK error: %s", exc)
        raise HTTPException(status_code=502, detail="Payment gateway unavailable")

    order_id = order["id"]

    # Store pending payment
    try:
        payment = Payment(
            user_id=body.user_id,
            razorpay_order_id=order_id,
            amount=PRO_AMOUNT_PAISE,
            currency="INR",
            plan=body.plan,
            status="created",
            receipt=receipt,
        )
        db.add(payment)
        await db.commit()
    except Exception as exc:
        await db.rollback()
        logger.error("Failed to store payment record: %s", exc)
        raise HTTPException(status_code=500, detail=f"Database error: {exc}")

    return CreateOrderResponse(
        order_id=order_id,
        amount=PRO_AMOUNT_PAISE,
        currency="INR",
    )


@router.post("/verify", response_model=VerifyResponse)
async def verify_payment(
    body: VerifyRequest,
    db: AsyncSession = Depends(get_db),
):
    """Verify Razorpay payment signature and activate PRO plan."""

    # Look up the payment record
    stmt = select(Payment).where(Payment.razorpay_order_id == body.razorpay_order_id)
    result = await db.execute(stmt)
    payment = result.scalar_one_or_none()

    if payment is None:
        raise HTTPException(status_code=404, detail="Order not found")

    # Prevent duplicate verification
    if payment.status == "paid":
        return VerifyResponse(verified=True, plan=payment.plan)

    # Verify HMAC SHA256 signature
    message = f"{body.razorpay_order_id}|{body.razorpay_payment_id}"
    expected_signature = hmac.new(
        settings.RAZORPAY_KEY_SECRET.encode(),
        message.encode(),
        hashlib.sha256,
    ).hexdigest()

    if not hmac.compare_digest(expected_signature, body.razorpay_signature):
        payment.status = "failed"
        await db.commit()
        logger.warning(
            "Signature mismatch for order %s", body.razorpay_order_id
        )
        return VerifyResponse(verified=False, plan=None)

    # Signature valid — mark payment as paid
    payment.status = "paid"
    payment.razorpay_payment_id = body.razorpay_payment_id
    payment.razorpay_signature = body.razorpay_signature

    # Upgrade user plan in the Prisma-managed User table
    # Must CAST to the "Plan" enum type — asyncpg won't implicitly cast text→enum
    plan_value = payment.plan.upper()
    upgrade_result = await db.execute(
        text('UPDATE "User" SET plan = CAST(:plan AS "Plan"), "updatedAt" = now() WHERE id = :uid RETURNING id'),
        {"plan": plan_value, "uid": payment.user_id},
    )
    upgraded_row = upgrade_result.first()
    if upgraded_row is None:
        logger.error(
            "Plan upgrade failed — no User row matched: user_id=%s plan=%s",
            payment.user_id, plan_value,
        )

    await db.commit()

    logger.info(
        "Payment verified & plan upgraded: user=%s order=%s plan=%s",
        payment.user_id, body.razorpay_order_id, payment.plan,
    )

    return VerifyResponse(verified=True, plan=payment.plan)
