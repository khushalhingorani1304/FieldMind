"""
Alert configuration, triggering, and history endpoints.

Trigger flow: generate message → generate image → POST to n8n webhook.
"""

import logging
import uuid

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select, update, String
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.analysis.models import Analysis
from app.alerts.models import AlertConfig, AlertHistory
from app.alerts.alert_generator import generate_alert_message, generate_alert_image

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/alerts", tags=["alerts"])


# ── Schemas ──────────────────────────────────────────────────────────────


class ConfigureAlertRequest(BaseModel):
    analysis_id: str
    phone_number: str
    channel: str  # "whatsapp" | "telegram"
    enabled: bool


class ConfigureAlertResponse(BaseModel):
    id: str
    status: str = "configured"


class TriggerAlertRequest(BaseModel):
    analysis_id: str


class TriggerAlertResponse(BaseModel):
    alert_id: str
    status: str = "sent"


class AlertHistoryItem(BaseModel):
    alert_id: str
    sent_at: str
    channel: str
    severity: str
    message_preview: str


# ── Endpoints ────────────────────────────────────────────────────────────


@router.post("/configure", response_model=ConfigureAlertResponse)
async def configure_alert(
    body: ConfigureAlertRequest,
    db: AsyncSession = Depends(get_db),
):
    """Save or update alert preferences for a field."""
    if body.channel not in ("whatsapp", "telegram"):
        raise HTTPException(status_code=400, detail="Channel must be 'whatsapp' or 'telegram'")

    # Check if config already exists for this analysis + channel
    stmt = select(AlertConfig).where(
        AlertConfig.analysis_id == body.analysis_id,
        AlertConfig.channel == body.channel,
    )
    result = await db.execute(stmt)
    existing = result.scalar_one_or_none()

    if existing:
        existing.phone_number = body.phone_number
        existing.enabled = body.enabled
        await db.commit()
        return ConfigureAlertResponse(id=str(existing.id))

    config = AlertConfig(
        analysis_id=body.analysis_id,
        phone_number=body.phone_number,
        channel=body.channel,
        enabled=body.enabled,
    )
    db.add(config)
    await db.commit()
    await db.refresh(config)

    return ConfigureAlertResponse(id=str(config.id))


@router.post("/trigger", response_model=TriggerAlertResponse)
async def trigger_alert(
    body: TriggerAlertRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    Generate alert content and send via n8n webhook.

    Flow: generate message → generate image → POST to n8n.
    """
    # Get analysis result
    try:
        uid = uuid.UUID(body.analysis_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Analysis not found")

    analysis = await db.get(Analysis, uid)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found")
    if analysis.status != "completed" or analysis.result_json is None:
        raise HTTPException(status_code=422, detail="Analysis not yet complete")

    # Get alert config
    stmt = select(AlertConfig).where(
        AlertConfig.analysis_id == body.analysis_id,
        AlertConfig.enabled == True,
    )
    result = await db.execute(stmt)
    config = result.scalar_one_or_none()

    if config is None:
        raise HTTPException(
            status_code=404,
            detail="No active alert config for this analysis. Configure alerts first.",
        )

    analysis_result = analysis.result_json
    weather_data = analysis_result.get("weather", {})
    soil_data = analysis_result.get("soil", {})
    market_data = analysis_result.get("market", {})

    # 1. Generate bilingual message
    message = await generate_alert_message(
        analysis_result=analysis_result,
        weather_data=weather_data,
        soil_data=soil_data,
        market_data=market_data,
    )

    # 2. Generate infographic image
    image_path = None
    try:
        image_path = generate_alert_image(
            analysis_result=analysis_result,
            weather_data=weather_data,
        )
    except Exception as exc:
        logger.warning("Alert image generation failed: %s", exc)

    # 3. POST to n8n webhook
    webhook_status = "sent"
    if settings.N8N_WEBHOOK_URL:
        try:
            payload = {
                "phone": config.phone_number,
                "channel": config.channel,
                "title": message.get("title", "FieldMind Alert"),
                "message_en": message.get("message_body_en", ""),
                "message_hi": message.get("message_body_hi", ""),
                "severity": message.get("severity", "caution"),
                "action_summary": message.get("action_summary", ""),
                "image_path": image_path,
                "analysis_id": body.analysis_id,
                "field_name": analysis.field_name or "",
            }

            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.post(settings.N8N_WEBHOOK_URL, json=payload)

            if resp.status_code not in (200, 201, 204):
                logger.warning(
                    "n8n webhook returned %d: %s", resp.status_code, resp.text
                )
                webhook_status = "failed"

        except Exception as exc:
            logger.error("n8n webhook call failed: %s", exc)
            webhook_status = "failed"
    else:
        logger.info("N8N_WEBHOOK_URL not configured — alert generated but not dispatched")
        webhook_status = "no_webhook"

    # 4. Save to history
    preview = message.get("message_body_en", "")[:200]
    history_entry = AlertHistory(
        analysis_id=body.analysis_id,
        channel=config.channel,
        severity=message.get("severity", "caution"),
        title=message.get("title", "Alert"),
        message_preview=preview,
        message_body_en=message.get("message_body_en"),
        message_body_hi=message.get("message_body_hi"),
        image_path=image_path,
        webhook_status=webhook_status,
    )
    db.add(history_entry)
    await db.commit()
    await db.refresh(history_entry)

    return TriggerAlertResponse(
        alert_id=str(history_entry.id),
        status=webhook_status,
    )


@router.get("/history/{analysis_id}", response_model=list[AlertHistoryItem])
async def alert_history(
    analysis_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Return past alerts for a field."""
    stmt = (
        select(AlertHistory)
        .where(AlertHistory.analysis_id == analysis_id)
        .order_by(AlertHistory.sent_at.desc())
    )
    result = await db.execute(stmt)
    entries = result.scalars().all()

    return [
        AlertHistoryItem(
            alert_id=str(e.id),
            sent_at=e.sent_at.isoformat() if e.sent_at else "",
            channel=e.channel,
            severity=e.severity,
            message_preview=e.message_preview or "",
        )
        for e in entries
    ]


@router.get("/recent", response_model=list[AlertHistoryItem])
async def recent_alerts(
    user_id: str = Query(...),
    db: AsyncSession = Depends(get_db),
):
    """Return the most recent alerts across all fields for a user."""
    stmt = (
        select(AlertHistory)
        .join(Analysis, AlertHistory.analysis_id == Analysis.id.cast(String))
        .where(Analysis.user_id == user_id)
        .order_by(AlertHistory.sent_at.desc())
        .limit(20)
    )
    result = await db.execute(stmt)
    entries = result.scalars().all()

    return [
        AlertHistoryItem(
            alert_id=str(e.id),
            sent_at=e.sent_at.isoformat() if e.sent_at else "",
            channel=e.channel,
            severity=e.severity,
            message_preview=e.message_preview or "",
        )
        for e in entries
    ]
