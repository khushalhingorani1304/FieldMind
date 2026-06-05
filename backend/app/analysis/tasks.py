"""
Eight-step background analysis pipeline.

Steps 1-4 run concurrently via asyncio.gather().
Steps 5-8 run sequentially (each depends on prior results).

Each step:
  - Updates the Analysis row (current_step, progress_pct, counters)
  - Publishes progress via the SSE event bus
  - Degrades gracefully if a data source fails
"""

import asyncio
import logging
import uuid
from datetime import datetime, timezone
from typing import Any

from app.database import async_session
from app.analysis.models import Analysis

from app.analysis import satellite, weather, soil, indices, classifier, forecaster
from app.analysis.crop_calendar import get_crop_calendar, get_pest_disease_risk
from app.analysis.market import fetch_mandi_prices, estimate_revenue
from app.analysis.soil import classify_soil_type, compute_soil_health_score, estimate_water_holding_capacity
from app.analysis.weather import compute_weather_indices

logger = logging.getLogger(__name__)

MAX_RETRIES = 2
RETRY_DELAY_S = 3


async def _retry(coro_fn, *args, label: str = "API call", **kwargs):
    """Retry an async callable up to MAX_RETRIES times with delay."""
    last_exc = None
    for attempt in range(1, MAX_RETRIES + 2):  # 1 initial + MAX_RETRIES
        try:
            return await coro_fn(*args, **kwargs)
        except Exception as exc:
            last_exc = exc
            if attempt <= MAX_RETRIES:
                logger.info(
                    "%s attempt %d failed: %s — retrying in %ds...",
                    label, attempt, exc, RETRY_DELAY_S,
                )
                await asyncio.sleep(RETRY_DELAY_S)
            else:
                raise last_exc

# ════════════════════════════════════════════════════════════════════════
# SSE EVENT BUS  (in-process pub/sub for progress streaming)
# ════════════════════════════════════════════════════════════════════════

# {analysis_id: asyncio.Queue}
_sse_queues: dict[str, list[asyncio.Queue]] = {}


def subscribe(analysis_id: str) -> asyncio.Queue:
    """Create a new SSE subscriber queue for an analysis."""
    q: asyncio.Queue = asyncio.Queue()
    _sse_queues.setdefault(analysis_id, []).append(q)
    return q


def unsubscribe(analysis_id: str, q: asyncio.Queue) -> None:
    """Remove a subscriber queue."""
    queues = _sse_queues.get(analysis_id, [])
    if q in queues:
        queues.remove(q)
    if not queues:
        _sse_queues.pop(analysis_id, None)


async def _publish(analysis_id: str, event: dict) -> None:
    """Push a progress event to all subscribers."""
    for q in _sse_queues.get(analysis_id, []):
        try:
            q.put_nowait(event)
        except asyncio.QueueFull:
            pass


# ════════════════════════════════════════════════════════════════════════
# DB PROGRESS UPDATE
# ════════════════════════════════════════════════════════════════════════

STEP_MESSAGES = {
    1: "Fetching Sentinel-2 optical imagery…",
    2: "Fetching SAR and land surface temperature…",
    3: "Fetching weather history and forecast…",
    4: "Fetching soil profile…",
    5: "Computing spectral indices…",
    6: "Classifying crop and growth stage…",
    7: "Analyzing health, stress, and yield…",
    8: "Generating market data and report…",
}


async def _update_progress(
    uid: uuid.UUID,
    analysis_id: str,
    step: int,
    progress_pct: int,
    *,
    satellite_count: int | None = None,
    weather_count: int | None = None,
    soil_count: int | None = None,
) -> None:
    """Update DB row and publish SSE event."""
    async with async_session() as db:
        row = await db.get(Analysis, uid)
        if row is None:
            return
        row.current_step = step
        row.progress_pct = progress_pct
        if satellite_count is not None:
            row.satellite_images_count = satellite_count
        if weather_count is not None:
            row.weather_records_count = weather_count
        if soil_count is not None:
            row.soil_points_count = soil_count
        await db.commit()

    await _publish(analysis_id, {
        "event": "progress",
        "step": step,
        "message": STEP_MESSAGES.get(step, "Processing…"),
        "progress_pct": progress_pct,
        "data_counters": {
            "satellite": satellite_count,
            "weather": weather_count,
            "soil": soil_count,
        },
    })


# ════════════════════════════════════════════════════════════════════════
# MAIN PIPELINE
# ════════════════════════════════════════════════════════════════════════


async def run_analysis_pipeline(
    analysis_id: str,
) -> None:
    """
    Run the full 8-step analysis pipeline.

    Called as a background task from the router. Reads analysis params
    from the DB row created at /start time.
    """
    uid = uuid.UUID(analysis_id)

    # Load analysis params from DB
    async with async_session() as db:
        row = await db.get(Analysis, uid)
        if row is None:
            logger.error("Analysis %s not found in DB", analysis_id)
            return
        lat = row.lat
        lon = row.lon
        polygon = row.polygon_geojson
        crop_hint = row.crop_hint
        irrigation_type = row.irrigation_type
        soil_hint = row.soil_hint

    # Accumulator for all results
    result: dict[str, Any] = {
        "location": {"lat": lat, "lon": lon, "polygon": polygon},
    }
    data_sources: dict[str, bool] = {
        "satellite": False,
        "weather": False,
        "soil": False,
        "crop_calendar": False,
        "market": False,
    }
    counters = {"satellite": 0, "weather": 0, "soil": 0}
    errors: list[str] = []

    try:
        # ────────────────────────────────────────────────────────────
        # STEPS 1-4: CONCURRENT DATA FETCHING
        # ────────────────────────────────────────────────────────────

        await _update_progress(uid, analysis_id, 1, 5)

        (
            sentinel_result,
            sar_result,
            lst_result,
            weather_history,
            weather_forecast_data,
            soil_profile,
        ) = await _fetch_all_data(
            uid, analysis_id, lat, lon, polygon, counters, errors
        )

        # Update data source flags
        data_sources["satellite"] = sentinel_result is not None
        data_sources["weather"] = weather_history is not None
        data_sources["soil"] = soil_profile is not None

        # ────────────────────────────────────────────────────────────
        # STEP 5: COMPUTE SPECTRAL INDICES
        # ────────────────────────────────────────────────────────────

        await _update_progress(
            uid, analysis_id, 5, 55,
            satellite_count=counters["satellite"],
            weather_count=counters["weather"],
            soil_count=counters["soil"],
        )

        spectral_ts: list[dict] = []
        latest_indices: dict = {}

        if sentinel_result is not None:
            try:
                collection = sentinel_result["collection"]
                geometry = sentinel_result["geometry"]
                spectral_ts = await indices.compute_time_series(collection, geometry)

                if spectral_ts:
                    latest_indices = {
                        k: v for k, v in spectral_ts[-1].items() if k != "date"
                    }
            except Exception as exc:
                logger.warning("Index computation failed: %s", exc)
                errors.append(f"Index computation: {exc}")

        result["satellite"] = {
            "ndvi_heatmap_tiles": [],
            "ndvi_timeseries": [
                {"date": pt["date"], "value": pt.get("ndvi")}
                for pt in spectral_ts if pt.get("ndvi") is not None
            ],
            "indices": latest_indices,
            "sar_data": sar_result,
            "lst_data": lst_result,
            "image_count": counters["satellite"],
        }

        # Generate NDVI heatmap tiles if we have data
        if sentinel_result is not None and spectral_ts:
            try:
                tiles = await satellite.generate_ndvi_heatmap_tiles(
                    sentinel_result["collection"],
                    sentinel_result["geometry"],
                )
                result["satellite"]["ndvi_heatmap_tiles"] = tiles
            except Exception as exc:
                logger.warning("NDVI heatmap generation failed: %s", exc)

        # ────────────────────────────────────────────────────────────
        # STEP 6: CROP CLASSIFICATION + GROWTH STAGE
        # ────────────────────────────────────────────────────────────

        await _update_progress(uid, analysis_id, 6, 70)

        # Prepare soil classification
        soil_classification = ""
        soil_health_data: dict = {}
        whc_data: dict = {}

        if soil_profile is not None:
            try:
                soil_classification = classify_soil_type(soil_profile)
                soil_health_data = compute_soil_health_score(soil_profile)
                whc_data = estimate_water_holding_capacity(soil_profile)
            except Exception as exc:
                logger.warning("Soil analysis failed: %s", exc)
                errors.append(f"Soil analysis: {exc}")

        # Weather indices
        weather_indices: dict = {}
        if weather_history is not None:
            try:
                weather_indices = compute_weather_indices(
                    weather_history,
                    crop=crop_hint,
                    season=None,  # determined after classification
                )
            except Exception as exc:
                logger.warning("Weather index computation failed: %s", exc)

        # Classify crop
        soil_for_classifier = {
            **(soil_profile or {}),
            "classification": soil_classification,
        }
        crop_result = classifier.classify_crop(
            spectral_time_series=spectral_ts,
            weather_data=weather_history or {"daily": []},
            soil_data=soil_for_classifier,
            lat=lat,
            lon=lon,
            crop_hint=crop_hint,
        )

        crop_type = crop_result["crop_type"]
        growth_stage = crop_result["growth_stage"]

        # Re-compute weather indices with correct crop + season
        if weather_history is not None:
            weather_indices = compute_weather_indices(
                weather_history,
                crop=crop_type,
                season=crop_result.get("season"),
            )

        # Get full crop calendar
        crop_calendar = get_crop_calendar(lat, lon, crop_type)
        data_sources["crop_calendar"] = bool(crop_calendar.get("stages"))

        # Refine growth stage with multi-signal detection
        stage_detail = classifier.detect_growth_stage(
            ndvi_series=spectral_ts,
            crop_type=crop_type,
            crop_calendar=crop_calendar,
            gdd_accumulated=weather_indices.get("gdd", 0),
        )

        result["crop"] = {
            "type": crop_type,
            "confidence": crop_result["confidence"],
            "season": crop_result.get("season", "unknown"),
            "growth_stage": stage_detail["stage"],
            "stage_progress_pct": stage_detail["stage_progress_pct"],
            "days_after_sowing": stage_detail["days_after_sowing_estimate"],
            "harvest_window": crop_calendar.get("harvest_window"),
        }

        result["weather"] = {
            "history": (weather_history or {}).get("daily", [])[-30:],
            "forecast_7day": (weather_forecast_data or {}).get("daily", []),
            "indices": weather_indices,
        }

        result["soil"] = {
            "profile": (soil_profile or {}).get("profile", []),
            "classification": soil_classification,
            "health_score": soil_health_data.get("score", 0),
            "water_holding_capacity": whc_data.get("available_water_capacity", 0),
            "limiting_factors": soil_health_data.get("limiting_factors", []),
            "recommendations": soil_health_data.get("recommendations", []),
        }

        # ────────────────────────────────────────────────────────────
        # STEP 7: HEALTH + STRESS + YIELD + ACTION PLAN
        # ────────────────────────────────────────────────────────────

        await _update_progress(uid, analysis_id, 7, 85)

        health_result = forecaster.analyze_health(
            spectral_ts=spectral_ts,
            weather_data=weather_history or {"daily": []},
            soil_data={**(soil_profile or {}), "health_score": soil_health_data.get("score", 50)},
            crop_type=crop_type,
            growth_stage=stage_detail["stage"],
            crop_calendar=crop_calendar,
            sar_data=sar_result,
        )

        recent_weather = (weather_history or {}).get("daily", [])[-7:]
        stress_result = forecaster.detect_stress(
            latest_indices=latest_indices,
            weather_recent=recent_weather,
            soil_data=soil_profile or {},
            crop_type=crop_type,
            growth_stage=stage_detail["stage"],
        )

        yield_result = forecaster.forecast_yield(
            spectral_ts=spectral_ts,
            weather_data=weather_history or {"daily": []},
            soil_data={**(soil_profile or {}), "health_score": soil_health_data.get("score", 50)},
            crop_type=crop_type,
            health_score=health_result["score"],
            weather_indices=weather_indices,
        )

        action_plan = forecaster.generate_action_plan(
            health_result=health_result,
            stress_result=stress_result,
            forecast_result=yield_result,
            weather_forecast=weather_forecast_data or {"daily": []},
            crop_type=crop_type,
            growth_stage=stage_detail["stage"],
        )

        result["health"] = health_result
        result["forecast"] = yield_result
        result["action_plan"] = action_plan

        # ────────────────────────────────────────────────────────────
        # STEP 8: MARKET + NARRATIVE + SAVE
        # ────────────────────────────────────────────────────────────

        await _update_progress(uid, analysis_id, 8, 92)

        # Market data
        market_data: dict = {}
        revenue_data: dict = {}
        try:
            market_data = await fetch_mandi_prices(
                crop_type=crop_type, lat=lat, lon=lon,
            )
            data_sources["market"] = True

            revenue_data = estimate_revenue(
                yield_quintals_per_ha=yield_result["yield_quintals_per_ha"],
                market_data=market_data,
            )
        except Exception as exc:
            logger.warning("Market data fetch failed: %s", exc)
            errors.append(f"Market data: {exc}")

        result["market"] = {
            "modal_price_per_quintal": market_data.get("modal_price_per_quintal", 0),
            "msp": market_data.get("msp", 0),
            "price_trend": market_data.get("price_trend", "unknown"),
            "revenue_per_hectare": revenue_data.get("gross_revenue_per_hectare", 0),
            "best_mandi": market_data.get("best_mandi"),
        }

        # LLM narrative
        narrative: dict = {}
        try:
            narrative = await forecaster.generate_analysis_narrative({
                "health": health_result,
                "crop": result["crop"],
                "forecast": yield_result,
                "weather_indices": weather_indices,
                "soil": result["soil"],
                "market": result["market"],
                "action_plan": action_plan,
            })
        except Exception as exc:
            logger.warning("Narrative generation failed: %s", exc)
            errors.append(f"Narrative: {exc}")
            score = health_result.get("score", 50)
            narrative = {
                "en": "Analysis complete. Review the detailed results above.",
                "hi": "विश्लेषण पूरा हुआ। ऊपर विस्तृत परिणाम देखें।",
                "one_liner": f"Health {score}/100 — see full report",
                "severity": (
                    "good" if score > 80
                    else "caution" if score > 60
                    else "warning" if score > 40
                    else "critical"
                ),
            }

        result["narrative"] = narrative
        result["data_sources"] = data_sources

        # Human-readable source summary
        source_labels = {
            "satellite": "Satellite",
            "weather": "Weather",
            "soil": "Soil",
            "crop_calendar": "Crop Calendar",
            "market": "Market",
        }
        result["source_summary"] = " ".join(
            f"{source_labels[k]} {'✓' if v else '✗'}"
            for k, v in data_sources.items()
        )

        if errors:
            result["_warnings"] = errors

        # ── Save to DB ──────────────────────────────────────────────

        async with async_session() as db:
            row = await db.get(Analysis, uid)
            if row:
                row.status = "completed"
                row.progress_pct = 100
                row.current_step = 8
                row.result_json = result
                row.completed_at = datetime.now(timezone.utc)
                await db.commit()

        await _publish(analysis_id, {
            "event": "done",
            "step": 8,
            "message": "Analysis complete",
            "progress_pct": 100,
            "data_counters": counters,
        })

    except Exception as exc:
        logger.exception("Pipeline failed for %s", analysis_id)
        async with async_session() as db:
            row = await db.get(Analysis, uid)
            if row:
                row.status = "failed"
                row.error_message = str(exc)
                await db.commit()

        await _publish(analysis_id, {
            "event": "error",
            "step": 0,
            "message": f"Analysis failed: {exc}",
            "progress_pct": 0,
            "data_counters": counters,
        })


# ════════════════════════════════════════════════════════════════════════
# CONCURRENT DATA FETCHING  (Steps 1-4)
# ════════════════════════════════════════════════════════════════════════


async def _fetch_all_data(
    uid: uuid.UUID,
    analysis_id: str,
    lat: float,
    lon: float,
    polygon: dict | None,
    counters: dict,
    errors: list[str],
) -> tuple:
    """
    Run Steps 1-4 concurrently. Each source degrades independently.

    Returns:
        (sentinel_result, sar_result, lst_result,
         weather_history, weather_forecast, soil_profile)
    """

    async def _step1_sentinel():
        await _update_progress(uid, analysis_id, 1, 8)
        try:
            result = await _retry(
                satellite.fetch_sentinel_data,
                lat, lon, polygon_geojson=polygon,
                label="Sentinel-2",
            )
            counters["satellite"] = result.get("image_count", 0)
            await _update_progress(
                uid, analysis_id, 1, 12, satellite_count=counters["satellite"],
            )
            return result
        except Exception as exc:
            logger.warning("Sentinel-2 fetch failed after retries: %s", exc)
            errors.append(f"Sentinel-2: {exc}")
            await _publish(analysis_id, {
                "event": "source_status",
                "source": "satellite",
                "status": "unavailable",
                "message": "Satellite data unavailable — analysis will continue without it",
            })
            return None

    async def _step2_sar_lst():
        await _update_progress(uid, analysis_id, 2, 15)
        sar = None
        lst = None
        try:
            sar_raw = await _retry(
                satellite.fetch_sentinel1_sar,
                lat, lon, polygon_geojson=polygon,
                label="Sentinel-1 SAR",
            )
            sar = {
                "vh_timeseries": sar_raw.get("timeseries", []),
                "waterlogging_detected": sar_raw.get("waterlogging_detected", False),
            }
        except Exception as exc:
            logger.warning("Sentinel-1 SAR fetch failed after retries: %s", exc)
            errors.append(f"Sentinel-1 SAR: {exc}")

        try:
            lst = await _retry(
                satellite.fetch_land_surface_temperature,
                lat, lon,
                label="MODIS LST",
            )
        except Exception as exc:
            logger.warning("MODIS LST fetch failed after retries: %s", exc)
            errors.append(f"MODIS LST: {exc}")

        await _update_progress(uid, analysis_id, 2, 25)
        return sar, lst

    async def _step3_weather():
        await _update_progress(uid, analysis_id, 3, 28)
        history = None
        forecast_data = None
        try:
            history = await _retry(
                weather.fetch_weather_history, lat, lon,
                label="Weather history",
            )
            counters["weather"] = history.get("record_count", 0)
        except Exception as exc:
            logger.warning("Weather history fetch failed after retries: %s", exc)
            errors.append(f"Weather history: {exc}")
            await _publish(analysis_id, {
                "event": "source_status",
                "source": "weather",
                "status": "unavailable",
                "message": "Weather data unavailable — skipping weather tab",
            })

        try:
            forecast_data = await _retry(
                weather.fetch_weather_forecast, lat, lon,
                label="Weather forecast",
            )
        except Exception as exc:
            logger.warning("Weather forecast fetch failed after retries: %s", exc)
            errors.append(f"Weather forecast: {exc}")

        await _update_progress(
            uid, analysis_id, 3, 35, weather_count=counters["weather"],
        )
        return history, forecast_data

    async def _step4_soil():
        await _update_progress(uid, analysis_id, 4, 38)
        try:
            profile = await _retry(
                soil.fetch_soil_profile, lat, lon,
                label="SoilGrids",
            )
            counters["soil"] = len(profile.get("profile", []))
            await _update_progress(
                uid, analysis_id, 4, 42, soil_count=counters["soil"],
            )
            return profile
        except Exception as exc:
            logger.warning("Soil fetch failed after retries: %s", exc)
            errors.append(f"Soil: {exc}")
            await _publish(analysis_id, {
                "event": "source_status",
                "source": "soil",
                "status": "unavailable",
                "message": "Soil data unavailable — skipping soil section",
            })
            return None

    # Run all four concurrently
    sentinel_task = asyncio.create_task(_step1_sentinel())
    sar_lst_task = asyncio.create_task(_step2_sar_lst())
    weather_task = asyncio.create_task(_step3_weather())
    soil_task = asyncio.create_task(_step4_soil())

    sentinel_result = await sentinel_task
    sar_result, lst_result = await sar_lst_task
    weather_history, weather_forecast_data = await weather_task
    soil_profile = await soil_task

    return (
        sentinel_result,
        sar_result,
        lst_result,
        weather_history,
        weather_forecast_data,
        soil_profile,
    )
