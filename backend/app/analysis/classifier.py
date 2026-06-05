"""
Crop type classification and growth stage detection.

Uses rule-based phenological pattern matching on spectral time series,
cross-validated with weather seasonality and soil type priors.
"""

from datetime import date, datetime
from typing import Any

from app.analysis.crop_calendar import (
    CROP_DATABASE,
    get_crop_calendar,
    lookup_agro_climatic_zone,
    match_growth_stage,
)


# ════════════════════════════════════════════════════════════════════════
# 1.  CROP CLASSIFICATION
# ════════════════════════════════════════════════════════════════════════

# Expected NDVI phenology templates per crop.
# Each entry: list of (month, expected_ndvi) tuples representing the
# characteristic spectral signature.

_PHENOLOGY_TEMPLATES: dict[str, list[tuple[int, float]]] = {
    "wheat": [
        # Rabi: sow Oct-Nov, peak Jan-Feb, harvest Mar-Apr
        (10, 0.15), (11, 0.25), (12, 0.45), (1, 0.65),
        (2, 0.60), (3, 0.40), (4, 0.20),
    ],
    "rice": [
        # Kharif: sow Jun-Jul, peak Sep-Oct, harvest Nov
        (6, 0.15), (7, 0.30), (8, 0.55), (9, 0.70),
        (10, 0.60), (11, 0.25),
    ],
    "sugarcane": [
        # Annual: high NDVI sustained >0.5 for 10+ months
        (1, 0.40), (2, 0.50), (3, 0.55), (4, 0.60), (5, 0.65),
        (6, 0.70), (7, 0.72), (8, 0.70), (9, 0.68), (10, 0.65),
        (11, 0.55), (12, 0.45),
    ],
    "cotton": [
        # Kharif: dual peak pattern
        (5, 0.12), (6, 0.20), (7, 0.40), (8, 0.55), (9, 0.45),
        (10, 0.50), (11, 0.35), (12, 0.15),
    ],
    "mustard": [
        # Rabi short cycle: rises Nov, peaks Jan, drops Feb
        (10, 0.12), (11, 0.25), (12, 0.45), (1, 0.55),
        (2, 0.35), (3, 0.15),
    ],
    "maize": [
        # Kharif: sharp peak Aug-Sep, rapid drop Oct
        (6, 0.15), (7, 0.35), (8, 0.65), (9, 0.60),
        (10, 0.25), (11, 0.12),
    ],
    "groundnut": [
        # Kharif: gradual rise, moderate peak
        (6, 0.12), (7, 0.25), (8, 0.45), (9, 0.55),
        (10, 0.40), (11, 0.15),
    ],
    "soybean": [
        # Kharif: similar to maize but slightly lower peak
        (6, 0.12), (7, 0.30), (8, 0.55), (9, 0.50),
        (10, 0.20), (11, 0.10),
    ],
}

# Season assignment
_SEASON_MAP = {
    "wheat": "rabi",
    "rice": "kharif",
    "sugarcane": "annual",
    "cotton": "kharif",
    "mustard": "rabi",
    "maize": "kharif",
    "groundnut": "kharif",
    "soybean": "kharif",
}

# Soil type affinity: crops that strongly prefer certain soils
_SOIL_AFFINITY: dict[str, list[str]] = {
    "sugarcane": ["alluvial", "inceptisol", "loam", "clay loam"],
    "cotton": ["black", "vertisol", "clay"],
    "rice": ["clay", "alluvial", "loam"],
    "groundnut": ["sandy", "sandy loam", "red", "alfisol"],
}


def classify_crop(
    spectral_time_series: list[dict],
    weather_data: dict,
    soil_data: dict,
    lat: float,
    lon: float,
    crop_hint: str | None = None,
) -> dict:
    """
    Classify the crop type from spectral, weather, and soil signals.

    Args:
        spectral_time_series: [{date, ndvi, ndwi, ...}, ...]
        weather_data: Output of fetch_weather_history().
        soil_data: Output of fetch_soil_profile() + classify_soil_type().
        lat, lon: Field coordinates.
        crop_hint: User-provided crop name (skips classification).

    Returns:
        {
            "crop_type": str,
            "confidence": float (0-1),
            "season": str,
            "growth_stage": str,
            "stage_progress_pct": float,
            "days_after_sowing_estimate": int,
            "runner_up": str | None,
            "runner_up_confidence": float,
        }
    """
    # If user tells us, trust them
    if crop_hint:
        crop_key = crop_hint.lower().strip()
        if crop_key in CROP_DATABASE:
            calendar = get_crop_calendar(lat, lon, crop_key)
            stage_info = match_growth_stage(calendar)
            return {
                "crop_type": crop_key,
                "confidence": 0.95,
                "season": _SEASON_MAP.get(crop_key, "unknown"),
                "growth_stage": stage_info["stage"],
                "stage_progress_pct": stage_info["stage_progress_pct"],
                "days_after_sowing_estimate": stage_info["days_after_sowing"],
                "runner_up": None,
                "runner_up_confidence": 0.0,
            }

    # Score each candidate crop
    candidates: list[dict] = []

    for crop_name, template in _PHENOLOGY_TEMPLATES.items():
        score = 0.0

        # 1. NDVI pattern matching (0-50 points)
        ndvi_score = _score_ndvi_pattern(spectral_time_series, template)
        score += ndvi_score * 50

        # 2. Season-weather consistency (0-25 points)
        season_score = _score_season_match(crop_name, weather_data)
        score += season_score * 25

        # 3. Soil affinity (0-15 points)
        soil_score = _score_soil_affinity(crop_name, soil_data)
        score += soil_score * 15

        # 4. Zone plausibility (0-10 points)
        zone_score = _score_zone_plausibility(crop_name, lat, lon)
        score += zone_score * 10

        candidates.append({"crop": crop_name, "score": score})

    candidates.sort(key=lambda c: c["score"], reverse=True)

    best = candidates[0]
    runner_up = candidates[1] if len(candidates) > 1 else None

    # Normalize confidence: score is 0-100, map to 0-1
    total_score = best["score"]
    confidence = min(0.95, max(0.10, total_score / 100))

    crop_key = best["crop"]
    calendar = get_crop_calendar(lat, lon, crop_key)
    stage_info = match_growth_stage(calendar)

    return {
        "crop_type": crop_key,
        "confidence": round(confidence, 2),
        "season": _SEASON_MAP.get(crop_key, "unknown"),
        "growth_stage": stage_info["stage"],
        "stage_progress_pct": stage_info["stage_progress_pct"],
        "days_after_sowing_estimate": stage_info["days_after_sowing"],
        "runner_up": runner_up["crop"] if runner_up else None,
        "runner_up_confidence": round(
            min(0.95, max(0.0, runner_up["score"] / 100)), 2
        ) if runner_up else 0.0,
    }


# ════════════════════════════════════════════════════════════════════════
# 2.  GROWTH STAGE DETECTION (multi-signal)
# ════════════════════════════════════════════════════════════════════════


def detect_growth_stage(
    ndvi_series: list[dict],
    crop_type: str,
    crop_calendar: dict,
    gdd_accumulated: float,
    current_date: date | str | None = None,
) -> dict:
    """
    Multi-signal growth stage detection using NDVI curve, GDD, and calendar.

    Args:
        ndvi_series: [{date, ndvi}, ...] sorted by date.
        crop_type: Classified crop name.
        crop_calendar: Output of get_crop_calendar().
        gdd_accumulated: Growing Degree Days accumulated so far.
        current_date: Override for testing.

    Returns:
        {
            "stage": str,
            "stage_progress_pct": float,
            "days_after_sowing_estimate": int,
            "expected_days_to_next_stage": int,
            "confidence": float,
            "method": str,
        }
    """
    if current_date is None:
        current_date = date.today()
    elif isinstance(current_date, str):
        current_date = date.fromisoformat(current_date)

    stages = crop_calendar.get("stages", [])
    if not stages:
        return {
            "stage": "unknown",
            "stage_progress_pct": 0.0,
            "days_after_sowing_estimate": 0,
            "expected_days_to_next_stage": 0,
            "confidence": 0.0,
            "method": "none",
        }

    # Signal 1: Calendar-based stage (from crop_calendar module)
    calendar_result = match_growth_stage(crop_calendar, current_date)
    cal_stage = calendar_result["stage"]
    cal_das = calendar_result["days_after_sowing"]

    # Signal 2: NDVI curve position
    ndvi_stage = _stage_from_ndvi(ndvi_series, stages)

    # Signal 3: GDD-based stage
    gdd_stage = _stage_from_gdd(gdd_accumulated, crop_type, stages)

    # Vote: pick the stage that appears most, weighted by reliability
    votes: dict[str, float] = {}
    votes[cal_stage] = votes.get(cal_stage, 0) + 0.40
    if ndvi_stage:
        votes[ndvi_stage] = votes.get(ndvi_stage, 0) + 0.35
    if gdd_stage:
        votes[gdd_stage] = votes.get(gdd_stage, 0) + 0.25

    best_stage = max(votes, key=lambda s: votes[s])
    confidence = votes[best_stage]

    # Method used
    methods = []
    if cal_stage == best_stage:
        methods.append("calendar")
    if ndvi_stage == best_stage:
        methods.append("ndvi")
    if gdd_stage == best_stage:
        methods.append("gdd")

    # Find stage index for remaining-days calc
    stage_idx = None
    cumulative_days = 0
    for i, s in enumerate(stages):
        if s["stage"] == best_stage:
            stage_idx = i
            break
        cumulative_days += s["duration_days"]

    days_to_next = 0
    progress = calendar_result["stage_progress_pct"]
    if stage_idx is not None:
        remaining_in_stage = stages[stage_idx]["duration_days"] - calendar_result["days_in_stage"]
        days_to_next = max(0, remaining_in_stage)

    return {
        "stage": best_stage,
        "stage_progress_pct": round(progress, 1),
        "days_after_sowing_estimate": cal_das,
        "expected_days_to_next_stage": days_to_next,
        "confidence": round(confidence, 2),
        "method": "+".join(methods),
    }


# ════════════════════════════════════════════════════════════════════════
# SCORING HELPERS
# ════════════════════════════════════════════════════════════════════════


def _score_ndvi_pattern(
    observed: list[dict], template: list[tuple[int, float]]
) -> float:
    """
    Score how well observed NDVI matches a crop's expected phenology.
    Returns 0.0 – 1.0.
    """
    if not observed:
        return 0.0

    # Group observed NDVI by month
    monthly_obs: dict[int, list[float]] = {}
    for pt in observed:
        d = pt.get("date", "")
        ndvi = pt.get("ndvi")
        if ndvi is None or not d:
            continue
        try:
            month = int(d.split("-")[1])
        except (IndexError, ValueError):
            continue
        monthly_obs.setdefault(month, []).append(ndvi)

    if not monthly_obs:
        return 0.0

    # Compare template months
    matches = 0
    total = 0
    for month, expected_ndvi in template:
        if month in monthly_obs:
            total += 1
            obs_avg = sum(monthly_obs[month]) / len(monthly_obs[month])
            diff = abs(obs_avg - expected_ndvi)
            if diff < 0.10:
                matches += 1.0
            elif diff < 0.20:
                matches += 0.5
            elif diff < 0.30:
                matches += 0.2

    if total == 0:
        return 0.3  # No overlapping months — inconclusive

    return matches / total


def _score_season_match(crop: str, weather_data: dict) -> float:
    """Check if weather pattern matches expected season."""
    season = _SEASON_MAP.get(crop)
    daily = weather_data.get("daily", [])
    if not daily or season is None:
        return 0.5

    # Check recent 90 days of weather
    recent = daily[-90:] if len(daily) >= 90 else daily
    avg_temp = _avg([r.get("temp_mean") for r in recent])
    total_rain = sum(r.get("precipitation") or 0 for r in recent)

    if season == "rabi":
        # Winter crop: expect cooler temps, moderate rain
        if avg_temp is not None and 10 <= avg_temp <= 25 and total_rain < 300:
            return 1.0
        elif avg_temp is not None and avg_temp <= 30:
            return 0.6
        return 0.2

    if season == "kharif":
        # Monsoon crop: expect warm temps, heavy rain
        if avg_temp is not None and avg_temp >= 25 and total_rain > 200:
            return 1.0
        elif total_rain > 100:
            return 0.6
        return 0.2

    if season == "annual":
        return 0.8  # sugarcane grows year-round

    return 0.5


def _score_soil_affinity(crop: str, soil_data: dict) -> float:
    """Check if soil type matches crop preference."""
    affinity = _SOIL_AFFINITY.get(crop)
    if affinity is None:
        return 0.7  # No strong preference

    soil_class = soil_data.get("classification", "").lower()
    if not soil_class:
        return 0.5

    for keyword in affinity:
        if keyword in soil_class:
            return 1.0

    return 0.3


def _score_zone_plausibility(crop: str, lat: float, lon: float) -> float:
    """Check if crop is commonly grown in this agro-climatic zone."""
    zone = lookup_agro_climatic_zone(lat, lon)
    zone_id = zone["zone_id"]

    crop_info = CROP_DATABASE.get(crop)
    if crop_info is None:
        return 0.3

    overrides = crop_info.get("zone_overrides", {})
    if zone_id in overrides:
        return 1.0  # Crop has zone-specific data → commonly grown

    # Check if season makes sense for the zone
    return 0.5


def _stage_from_ndvi(
    ndvi_series: list[dict], stages: list[dict]
) -> str | None:
    """Infer growth stage from NDVI level relative to stage templates."""
    if not ndvi_series:
        return None

    # Get recent NDVI (last 3 observations average)
    recent_ndvi_values = [
        pt["ndvi"] for pt in ndvi_series[-3:] if pt.get("ndvi") is not None
    ]
    if not recent_ndvi_values:
        return None

    current_ndvi = sum(recent_ndvi_values) / len(recent_ndvi_values)

    # Find the stage whose expected NDVI is closest
    best_stage = None
    best_diff = float("inf")
    for s in stages:
        diff = abs(current_ndvi - s["ndvi_expected"])
        if diff < best_diff:
            best_diff = diff
            best_stage = s["stage"]

    return best_stage


def _stage_from_gdd(
    gdd: float, crop: str, stages: list[dict]
) -> str | None:
    """Infer growth stage from accumulated GDD."""
    if gdd <= 0:
        return None

    # Approximate GDD thresholds from stage durations and typical daily GDD
    # Assume ~15 GDD/day average for rabi, ~20 for kharif
    season = _SEASON_MAP.get(crop, "kharif")
    daily_gdd = 15.0 if season == "rabi" else 20.0

    cumulative = 0.0
    for s in stages:
        stage_gdd = s["duration_days"] * daily_gdd
        if gdd < cumulative + stage_gdd:
            return s["stage"]
        cumulative += stage_gdd

    # Past all stages
    return stages[-1]["stage"] if stages else None


def _avg(values: list) -> float | None:
    clean = [v for v in values if v is not None]
    if not clean:
        return None
    return sum(clean) / len(clean)
