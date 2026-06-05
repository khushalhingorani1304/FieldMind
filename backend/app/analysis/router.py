import asyncio
import json
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db, async_session
from app.analysis.models import Analysis
from app.analysis.tasks import run_analysis_pipeline, subscribe, unsubscribe, STEP_MESSAGES
from app.analysis.cache import find_cached_analysis, build_cache_banner

router = APIRouter(prefix="/api/analysis", tags=["analysis"])
fields_router = APIRouter(prefix="/api/fields", tags=["fields"])


# ── Request / Response schemas ──────────────────────────────────────────


class AnalysisStartRequest(BaseModel):
    lat: float
    lon: float
    polygon: dict | None = None
    name: str | None = None
    user_id: str
    crop_hint: str | None = None
    irrigation_type: str | None = None
    soil_hint: str | None = None


class AnalysisStartResponse(BaseModel):
    analysis_id: str
    status: str = "processing"
    cached: bool = False
    cache_info: dict | None = None


class AnalysisStatusResponse(BaseModel):
    step: int
    progress_pct: int
    satellite_images_processed: int
    weather_records: int
    soil_points: int


class FieldSummary(BaseModel):
    analysis_id: str
    field_name: str | None
    lat: float
    lon: float
    last_analyzed: str | None
    health_score: int | None
    crop_type: str | None
    growth_stage: str | None
    fieldcert_status: str = "none"


# ── Endpoints ───────────────────────────────────────────────────────────


@router.post("/start", response_model=AnalysisStartResponse, status_code=202)
async def start_analysis(
    body: AnalysisStartRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    force: bool = Query(False, description="Skip cache and force fresh analysis"),
):
    # Check cache unless force=True
    if not force:
        cached = await find_cached_analysis(db, body.lat, body.lon, body.user_id)
        if cached:
            banner = build_cache_banner(cached)
            return AnalysisStartResponse(
                analysis_id=str(cached.id),
                status="completed",
                cached=True,
                cache_info=banner,
            )

    analysis = Analysis(
        user_id=body.user_id,
        lat=body.lat,
        lon=body.lon,
        polygon_geojson=body.polygon,
        field_name=body.name,
        crop_hint=body.crop_hint,
        irrigation_type=body.irrigation_type,
        soil_hint=body.soil_hint,
    )
    db.add(analysis)
    await db.commit()
    await db.refresh(analysis)

    background_tasks.add_task(run_analysis_pipeline, str(analysis.id))

    return AnalysisStartResponse(analysis_id=str(analysis.id))


@router.get("/{analysis_id}/status", response_model=AnalysisStatusResponse)
async def get_status(analysis_id: str, db: AsyncSession = Depends(get_db)):
    analysis = await _get_analysis_or_404(analysis_id, db)
    return AnalysisStatusResponse(
        step=analysis.current_step,
        progress_pct=analysis.progress_pct,
        satellite_images_processed=analysis.satellite_images_count,
        weather_records=analysis.weather_records_count,
        soil_points=analysis.soil_points_count,
    )


@router.get("/{analysis_id}/stream")
async def stream_progress(analysis_id: str, db: AsyncSession = Depends(get_db)):
    """
    Server-Sent Events endpoint for real-time analysis progress.

    Uses an in-process pub/sub queue populated by the background pipeline.
    Falls back to DB polling if the pipeline already finished.
    """
    analysis = await _get_analysis_or_404(analysis_id, db)

    # If already done, send final event immediately
    if analysis.status in ("completed", "failed"):
        async def _immediate():
            data = json.dumps({
                "step": analysis.current_step,
                "message": "Analysis complete" if analysis.status == "completed" else "Analysis failed",
                "progress_pct": analysis.progress_pct,
                "data_counters": {
                    "satellite": analysis.satellite_images_count,
                    "weather": analysis.weather_records_count,
                    "soil": analysis.soil_points_count,
                },
            })
            yield f"event: done\ndata: {data}\n\n"

        return StreamingResponse(_immediate(), media_type="text/event-stream")

    # Subscribe to live events from the pipeline
    queue = subscribe(analysis_id)

    async def event_generator():
        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=30)
                except asyncio.TimeoutError:
                    # Send keepalive comment to prevent client timeout
                    yield ": keepalive\n\n"

                    # Check DB in case we missed the completion
                    async with async_session() as session:
                        row = await session.get(Analysis, uuid.UUID(analysis_id))
                        if row and row.status in ("completed", "failed"):
                            done_data = json.dumps({"analysis_id": analysis_id})
                            yield f"event: done\ndata: {done_data}\n\n"
                            return
                    continue

                event_type = event.get("event", "progress")
                data = json.dumps({
                    "step": event.get("step", 0),
                    "message": event.get("message", ""),
                    "progress_pct": event.get("progress_pct", 0),
                    "data_counters": event.get("data_counters", {}),
                })
                yield f"event: {event_type}\ndata: {data}\n\n"

                if event_type in ("done", "error"):
                    return
        finally:
            unsubscribe(analysis_id, queue)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@router.get("/{analysis_id}/result")
async def get_result(analysis_id: str, db: AsyncSession = Depends(get_db)):
    analysis = await _get_analysis_or_404(analysis_id, db)

    if analysis.status == "processing":
        raise HTTPException(
            status_code=422,
            detail={"detail": "Analysis still processing", "code": "PROCESSING"},
        )

    if analysis.status == "failed":
        raise HTTPException(
            status_code=500,
            detail={
                "detail": analysis.error_message or "Analysis failed",
                "code": "INTERNAL_ERROR",
            },
        )

    return analysis.result_json


@fields_router.get("", response_model=list[FieldSummary])
async def list_fields(
    user_id: str = Query(...), db: AsyncSession = Depends(get_db)
):
    stmt = (
        select(Analysis)
        .where(Analysis.user_id == user_id)
        .order_by(Analysis.created_at.desc())
    )
    result = await db.execute(stmt)
    analyses = result.scalars().all()

    fields = []
    for a in analyses:
        r = a.result_json or {}
        health = r.get("health", {})
        crop = r.get("crop", {})
        fields.append(
            FieldSummary(
                analysis_id=str(a.id),
                field_name=a.field_name,
                lat=a.lat,
                lon=a.lon,
                last_analyzed=a.completed_at.isoformat() if a.completed_at else None,
                health_score=health.get("score"),
                crop_type=crop.get("type"),
                growth_stage=crop.get("growth_stage"),
            )
        )
    return fields


# ── Helpers ─────────────────────────────────────────────────────────────


async def _get_analysis_or_404(
    analysis_id: str, db: AsyncSession
) -> Analysis:
    try:
        uid = uuid.UUID(analysis_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="Analysis not found")

    analysis = await db.get(Analysis, uid)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found")
    return analysis
