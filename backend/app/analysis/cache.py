"""
Smart geo-aware analysis cache.

- Analyses within 1km of existing results less than 7 days old return cached
- New coordinates or stale data always get fresh analysis
- Adds cache metadata banner to response when serving cached results
"""

import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.analysis.models import Analysis

CACHE_RADIUS_KM = 1.0
CACHE_MAX_AGE_DAYS = 7


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two points in km."""
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = (
        math.sin(dlat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(dlon / 2) ** 2
    )
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


async def find_cached_analysis(
    db: AsyncSession,
    lat: float,
    lon: float,
    user_id: str,
) -> Analysis | None:
    """
    Find a completed analysis within CACHE_RADIUS_KM of (lat, lon)
    that is less than CACHE_MAX_AGE_DAYS old for this user.

    Returns the Analysis row if found, None otherwise.
    Uses a bounding-box pre-filter in SQL, then refines with haversine.
    """
    cutoff = datetime.now(timezone.utc) - timedelta(days=CACHE_MAX_AGE_DAYS)

    # Rough bounding box (~0.01 deg ≈ 1.1 km at equator)
    delta = 0.01
    stmt = (
        select(Analysis)
        .where(
            Analysis.user_id == user_id,
            Analysis.status == "completed",
            Analysis.completed_at >= cutoff,
            Analysis.result_json.isnot(None),
            Analysis.lat.between(lat - delta, lat + delta),
            Analysis.lon.between(lon - delta, lon + delta),
        )
        .order_by(Analysis.completed_at.desc())
    )

    result = await db.execute(stmt)
    candidates = result.scalars().all()

    for row in candidates:
        dist = _haversine_km(lat, lon, row.lat, row.lon)
        if dist <= CACHE_RADIUS_KM:
            return row

    return None


def build_cache_banner(cached_row: Analysis) -> dict:
    """Build a cache metadata banner to inject into the response."""
    completed = cached_row.completed_at
    return {
        "cached": True,
        "cached_date": completed.isoformat() if completed else None,
        "cached_analysis_id": str(cached_row.id),
        "distance_note": "Within 1km of a recent analysis",
        "message": "Showing cached analysis. Click Re-analyze for fresh data.",
    }
