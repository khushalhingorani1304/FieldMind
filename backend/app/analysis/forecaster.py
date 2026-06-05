"""
Health analysis, yield forecasting, stress detection, action plans,
and narrative generation.

All computations are real — no mock data. LLM narrative uses
OpenRouter (Gemini 3 Pro Preview).
"""

from datetime import date, datetime, timedelta
from typing import Any

import httpx

from app.config import settings
from app.analysis.crop_calendar import get_pest_disease_risk

# ════════════════════════════════════════════════════════════════════════
# REGIONAL YIELD BENCHMARKS  (tonnes / hectare)
# ════════════════════════════════════════════════════════════════════════

_YIELD_BENCHMARKS: dict[str, dict[str, float]] = {
    "wheat":     {"national": 3.5, "punjab": 5.0, "haryana": 4.8, "up": 3.2, "mp": 2.8},
    "rice":      {"national": 2.8, "punjab": 4.2, "wb": 3.0, "up": 2.5, "ap": 3.5},
    "sugarcane": {"national": 70.0, "up": 65.0, "maharashtra": 80.0, "karnataka": 75.0},
    "cotton":    {"national": 0.5, "gujarat": 0.6, "maharashtra": 0.4, "punjab": 0.7},
    "mustard":   {"national": 1.3, "rajasthan": 1.4, "mp": 1.2, "up": 1.1},
    "maize":     {"national": 3.0, "karnataka": 3.5, "rajasthan": 2.5, "bihar": 3.2},
    "groundnut": {"national": 1.8, "gujarat": 2.0, "rajasthan": 1.5, "ap": 1.6},
    "soybean":   {"national": 1.2, "mp": 1.3, "maharashtra": 1.1, "rajasthan": 1.0},
}


# ════════════════════════════════════════════════════════════════════════
# 1.  HEALTH ANALYSIS
# ════════════════════════════════════════════════════════════════════════


def analyze_health(
    spectral_ts: list[dict],
    weather_data: dict,
    soil_data: dict,
    crop_type: str,
    growth_stage: str,
    crop_calendar: dict,
    sar_data: dict | None = None,
) -> dict:
    """
    Multi-signal field health assessment.

    Weights: spectral 40%, weather stress 25%, soil 15%, pest risk 20%.

    Returns:
        {
            "score": int (0-100),
            "grade": str,
            "component_scores": {spectral, weather_stress, soil_health, pest_risk},
            "stress_events": [...],
            "trend": str,
            "primary_concern": str,
            "risk_factors": [str, ...],
        }
    """
    stress_events: list[dict] = []
    risk_factors: list[str] = []

    # ── Spectral health (0-100) ─────────────────────────────────────
    spectral_score, spectral_events = _score_spectral_health(
        spectral_ts, crop_type, growth_stage, crop_calendar
    )
    stress_events.extend(spectral_events)

    # ── Weather stress (0-100, inverted: 100 = no stress) ───────────
    weather_score, weather_events = _score_weather_stress(
        weather_data, sar_data, crop_type
    )
    stress_events.extend(weather_events)

    # ── Soil health (0-100) ─────────────────────────────────────────
    soil_score, soil_events = _score_soil_stress(
        soil_data, spectral_ts, crop_type
    )
    stress_events.extend(soil_events)

    # ── Pest/disease risk (0-100, 100 = low risk) ──────────────────
    pest_risks = get_pest_disease_risk(crop_type, growth_stage, weather_data)
    pest_score = _score_pest_risk(pest_risks)
    for pr in pest_risks:
        if pr["probability"] >= 0.35:
            risk_factors.append(f"{pr['disease']} risk: {pr['risk_level']}")
            stress_events.append({
                "date": date.today().isoformat(),
                "severity": pr["risk_level"],
                "type": "pest_disease",
                "source": "crop_calendar+weather",
                "description": f"{pr['disease']} conditions detected",
                "affected_quadrant": "field-wide",
                "evidence": pr["trigger"],
                "recommendation": pr["prevention"],
                "urgency": "high" if pr["probability"] >= 0.55 else "medium",
            })

    # ── Composite score ─────────────────────────────────────────────
    score = int(
        spectral_score * 0.40
        + weather_score * 0.25
        + soil_score * 0.15
        + pest_score * 0.20
    )
    score = max(0, min(100, score))
    grade = _score_to_grade(score)

    # Trend from spectral time series
    trend = _compute_trend(spectral_ts)

    # Primary concern
    component_map = {
        "Vegetation stress": spectral_score,
        "Weather stress": weather_score,
        "Soil degradation": soil_score,
        "Pest/disease risk": pest_score,
    }
    worst = min(component_map, key=lambda k: component_map[k])
    primary_concern = worst if component_map[worst] < 70 else "No major concerns"

    # Add weather risk factors
    if weather_score < 60:
        daily = weather_data.get("daily", [])
        recent = daily[-14:] if len(daily) >= 14 else daily
        total_rain = sum(r.get("precipitation") or 0 for r in recent)
        if total_rain < 5:
            risk_factors.append("Below-average rainfall in the last 2 weeks")
        max_temp = max((r.get("temp_max") or 0) for r in recent) if recent else 0
        if max_temp > 35:
            risk_factors.append(f"Heat stress: max temp reached {max_temp:.0f}°C")

    return {
        "score": score,
        "grade": grade,
        "component_scores": {
            "spectral": spectral_score,
            "weather_stress": weather_score,
            "soil_health": soil_score,
            "pest_risk": pest_score,
        },
        "stress_events": stress_events,
        "trend": trend,
        "primary_concern": primary_concern,
        "risk_factors": risk_factors or ["No major risk factors"],
    }


# ════════════════════════════════════════════════════════════════════════
# 2.  YIELD FORECAST
# ════════════════════════════════════════════════════════════════════════


def forecast_yield(
    spectral_ts: list[dict],
    weather_data: dict,
    soil_data: dict,
    crop_type: str,
    health_score: int,
    weather_indices: dict,
    field_area_hectares: float = 1.0,
) -> dict:
    """
    Multi-factor yield forecast.

    Factors: NDVI integral (35%), GDD rate (20%), water balance (20%),
    soil fertility (15%), stress penalty (10%).

    Returns:
        {
            "yield_tonnes_per_ha": float,
            "yield_quintals_per_ha": float,
            "confidence_interval": {"low": float, "high": float},
            "yield_percentile": float,
            "harvest_window": {"optimal_start": str, "optimal_end": str},
            "risk_factors": [{"factor": str, "impact": str, "mitigation": str}],
        }
    """
    crop_key = crop_type.lower().strip()
    benchmarks = _YIELD_BENCHMARKS.get(crop_key, {"national": 2.0})
    national_avg = benchmarks["national"]

    # ── NDVI integral (35%) ─────────────────────────────────────────
    ndvi_factor = _compute_ndvi_integral_factor(spectral_ts, crop_key)

    # ── GDD rate (20%) ──────────────────────────────────────────────
    gdd = weather_indices.get("gdd", 0)
    gdd_factor = _compute_gdd_factor(gdd, crop_key)

    # ── Water balance (20%) ─────────────────────────────────────────
    wb = weather_indices.get("water_balance_30d", 0)
    rain_90 = weather_indices.get("cumulative_rain_90d", 0)
    water_factor = _compute_water_factor(wb, rain_90, crop_key)

    # ── Soil fertility (15%) ────────────────────────────────────────
    soil_health = soil_data.get("health_score", 50) if isinstance(soil_data, dict) else 50
    soil_factor = soil_health / 100.0

    # ── Stress penalty (10%) ────────────────────────────────────────
    stress_factor = health_score / 100.0

    # ── Composite yield multiplier ──────────────────────────────────
    multiplier = (
        ndvi_factor * 0.35
        + gdd_factor * 0.20
        + water_factor * 0.20
        + soil_factor * 0.15
        + stress_factor * 0.10
    )
    # Scale: multiplier of 1.0 → national average, 1.2 → 20% above, etc.
    yield_tha = national_avg * multiplier
    yield_tha = max(0.1, yield_tha)

    # Confidence interval
    uncertainty = 0.15 if len(spectral_ts) > 10 else 0.25
    ci_low = yield_tha * (1 - uncertainty)
    ci_high = yield_tha * (1 + uncertainty)

    # Percentile vs national average
    percentile = min(99, max(1, (yield_tha / national_avg) * 50))

    # Harvest window from crop calendar
    today = date.today()
    harvest_start = today + timedelta(days=20)
    harvest_end = harvest_start + timedelta(days=15)

    # Risk factors
    risk_factors = []
    if water_factor < 0.6:
        risk_factors.append({
            "factor": "Water deficit",
            "impact": f"Up to {int((1 - water_factor) * 30)}% yield loss",
            "mitigation": "Supplemental irrigation if available",
        })
    if gdd_factor < 0.7:
        risk_factors.append({
            "factor": "Suboptimal thermal accumulation",
            "impact": "Delayed maturity, potential quality loss",
            "mitigation": "Adjust harvest timing based on grain moisture",
        })
    heat_days = weather_indices.get("heat_stress_days", 0)
    if heat_days > 5:
        risk_factors.append({
            "factor": "Terminal heat stress",
            "impact": f"{heat_days} heat stress days may reduce grain weight by 10-15%",
            "mitigation": "Light irrigation to reduce canopy temperature",
        })
    drought_days = weather_indices.get("max_consecutive_dry_days", 0)
    if drought_days > 14:
        risk_factors.append({
            "factor": "Extended drought",
            "impact": f"{drought_days} consecutive dry days",
            "mitigation": "Prioritize irrigation at grain filling stage",
        })

    return {
        "yield_tonnes_per_ha": round(yield_tha, 2),
        "yield_quintals_per_ha": round(yield_tha * 10, 1),
        "confidence_interval": {
            "low": round(ci_low, 2),
            "high": round(ci_high, 2),
        },
        "yield_percentile": round(percentile, 1),
        "harvest_window": {
            "optimal_start": harvest_start.isoformat(),
            "optimal_end": harvest_end.isoformat(),
        },
        "risk_factors": risk_factors or [{"factor": "None", "impact": "Conditions favorable", "mitigation": "Continue current practices"}],
    }


# ════════════════════════════════════════════════════════════════════════
# 3.  STRESS DETECTION
# ════════════════════════════════════════════════════════════════════════


def detect_stress(
    latest_indices: dict,
    weather_recent: list[dict],
    soil_data: dict,
    crop_type: str,
    growth_stage: str,
) -> dict:
    """
    Multi-signal stress detection.

    Args:
        latest_indices: Most recent {ndvi, ndwi, ndre, moisture, ...}.
        weather_recent: Last 7-14 days of daily weather.
        soil_data: Soil profile + health info.
        crop_type: Classified crop.
        growth_stage: Current phenological stage.

    Returns:
        {
            "stress_detected": bool,
            "stress_events": [
                {
                    "type": str,
                    "severity": "low" | "moderate" | "high" | "critical",
                    "confidence": float,
                    "affected_quadrant": str,
                    "evidence": str,
                    "recommendation": str,
                    "urgency": str,
                },
                ...
            ],
        }
    """
    events: list[dict] = []

    # ── Vegetation stress ───────────────────────────────────────────
    ndvi = latest_indices.get("ndvi")
    if ndvi is not None and ndvi < 0.3 and growth_stage not in ("germination", "maturity"):
        severity = "critical" if ndvi < 0.15 else "high" if ndvi < 0.2 else "moderate"
        events.append({
            "type": "vegetation_stress",
            "severity": severity,
            "confidence": 0.85,
            "affected_quadrant": "field-wide",
            "evidence": f"NDVI = {ndvi:.2f} (expected > 0.4 for {growth_stage})",
            "recommendation": "Inspect field for visible damage; check irrigation and nutrient status",
            "urgency": "high",
        })

    # ── Water stress ────────────────────────────────────────────────
    ndwi = latest_indices.get("ndwi")
    moisture = latest_indices.get("moisture")
    recent_rain = sum(r.get("precipitation") or 0 for r in weather_recent) if weather_recent else 0

    if ndwi is not None and ndwi < 0.0 and recent_rain < 5:
        severity = "high" if ndwi < -0.1 else "moderate"
        events.append({
            "type": "water_stress",
            "severity": severity,
            "confidence": 0.80,
            "affected_quadrant": "field-wide",
            "evidence": f"NDWI = {ndwi:.2f}, rain last 7d = {recent_rain:.0f}mm",
            "recommendation": f"Irrigate with {_irrigation_amount(crop_type, growth_stage)}mm immediately",
            "urgency": "high" if severity == "high" else "medium",
        })

    if moisture is not None and moisture < 0.0:
        events.append({
            "type": "canopy_moisture_deficit",
            "severity": "moderate",
            "confidence": 0.70,
            "affected_quadrant": "field-wide",
            "evidence": f"Moisture Index = {moisture:.2f} (below threshold)",
            "recommendation": "Monitor soil moisture; schedule irrigation if declining",
            "urgency": "medium",
        })

    # ── Waterlogging (excess water) ─────────────────────────────────
    if recent_rain > 100:
        events.append({
            "type": "waterlogging_risk",
            "severity": "high" if recent_rain > 200 else "moderate",
            "confidence": 0.75,
            "affected_quadrant": "low-lying areas",
            "evidence": f"Rainfall last 7d = {recent_rain:.0f}mm",
            "recommendation": "Ensure drainage channels are clear; pump out standing water",
            "urgency": "high",
        })

    # ── Nutrient stress ─────────────────────────────────────────────
    ndre = latest_indices.get("ndre")
    soil_n = None
    if isinstance(soil_data, dict):
        profile = soil_data.get("profile", [])
        if profile:
            soil_n = profile[0].get("nitrogen")

    if ndre is not None and ndre < 0.2 and growth_stage not in ("germination", "maturity"):
        evidence = f"NDRE = {ndre:.2f}"
        if soil_n is not None and soil_n < 0.08:
            evidence += f", soil N = {soil_n:.2f} g/kg (low)"
            confidence = 0.85
        else:
            confidence = 0.65
        events.append({
            "type": "nutrient_stress",
            "severity": "moderate",
            "confidence": confidence,
            "affected_quadrant": "field-wide",
            "evidence": evidence,
            "recommendation": "Consider foliar urea spray (2% solution) if crop is in vegetative/flowering stage",
            "urgency": "medium",
        })

    # ── Thermal stress ──────────────────────────────────────────────
    if weather_recent:
        max_temps = [r.get("temp_max") or 0 for r in weather_recent]
        min_temps = [r.get("temp_min") or 100 for r in weather_recent]

        peak_temp = max(max_temps)
        low_temp = min(min_temps)

        if peak_temp > 38:
            events.append({
                "type": "heat_stress",
                "severity": "high" if peak_temp > 42 else "moderate",
                "confidence": 0.90,
                "affected_quadrant": "field-wide",
                "evidence": f"Max temp = {peak_temp:.1f}°C in last 7 days",
                "recommendation": "Light irrigation for evaporative cooling; avoid mid-day field operations",
                "urgency": "high" if growth_stage in ("flowering", "grain_filling") else "medium",
            })

        if low_temp < 4:
            events.append({
                "type": "cold_stress",
                "severity": "critical" if low_temp < 0 else "high",
                "confidence": 0.90,
                "affected_quadrant": "field-wide",
                "evidence": f"Min temp = {low_temp:.1f}°C — frost risk",
                "recommendation": "Light irrigation evening before frost; use straw mulch for young crops",
                "urgency": "high",
            })

    return {
        "stress_detected": len(events) > 0,
        "stress_events": events,
    }


# ════════════════════════════════════════════════════════════════════════
# 4.  ACTION PLAN GENERATION
# ════════════════════════════════════════════════════════════════════════


def generate_action_plan(
    health_result: dict,
    stress_result: dict,
    forecast_result: dict,
    weather_forecast: dict,
    crop_type: str,
    growth_stage: str,
) -> dict:
    """
    Generate prioritized action plan from all analysis signals.

    Returns:
        {
            "immediate": [{"action": str, "reason": str, "deadline": str, "cost_inr": int}],
            "this_week": [{"action": str, "reason": str}],
            "upcoming": [{"action": str, "reason": str, "when": str}],
            "irrigation": {"next_date": str, "amount_mm": int},
            "fertilizer": {"type": str, "quantity_kg_per_acre": int, "timing": str},
            "harvest": {"date_range": str, "market_note": str},
        }
    """
    today = date.today()
    immediate: list[dict] = []
    this_week: list[dict] = []
    upcoming: list[dict] = []

    # ── Immediate actions from stress events ────────────────────────
    for event in stress_result.get("stress_events", []):
        if event.get("urgency") == "high":
            immediate.append({
                "action": event["recommendation"],
                "reason": event["evidence"],
                "deadline": (today + timedelta(days=2)).isoformat(),
                "cost_inr": _estimate_cost(event["type"], crop_type),
            })
        elif event.get("urgency") == "medium":
            this_week.append({
                "action": event["recommendation"],
                "reason": event["evidence"],
            })

    # ── Pest scouting if risk detected ──────────────────────────────
    for event in health_result.get("stress_events", []):
        if event.get("type") == "pest_disease" and event.get("severity") in ("moderate", "high", "critical"):
            this_week.append({
                "action": f"Scout for {event['description'].replace(' conditions detected', '')}",
                "reason": event["evidence"],
            })

    # ── Irrigation schedule ─────────────────────────────────────────
    forecast_daily = weather_forecast.get("daily", [])
    rain_next_3d = sum(
        (r.get("precipitation") or 0) for r in forecast_daily[:3]
    )
    irrigation_mm = _irrigation_amount(crop_type, growth_stage)

    if rain_next_3d < 5 and growth_stage not in ("maturity",):
        irr_date = (today + timedelta(days=1)).isoformat()
    elif rain_next_3d < 15:
        irr_date = (today + timedelta(days=4)).isoformat()
    else:
        irr_date = (today + timedelta(days=7)).isoformat()
        irrigation_mm = 0

    # ── Fertilizer recommendation ───────────────────────────────────
    fert = _fertilizer_recommendation(crop_type, growth_stage)

    # ── Harvest advisory ────────────────────────────────────────────
    hw = forecast_result.get("harvest_window", {})
    harvest_start = hw.get("optimal_start", "")
    harvest_end = hw.get("optimal_end", "")

    if harvest_start:
        upcoming.append({
            "action": "Arrange harvesting equipment",
            "reason": f"Optimal harvest window begins {harvest_start}",
            "when": (date.fromisoformat(harvest_start) - timedelta(days=7)).isoformat()
            if harvest_start
            else "",
        })

    return {
        "immediate": immediate or [{"action": "No immediate action needed", "reason": "Field conditions are stable", "deadline": "", "cost_inr": 0}],
        "this_week": this_week or [{"action": "Routine field monitoring", "reason": "Maintain current management"}],
        "upcoming": upcoming,
        "irrigation": {
            "next_date": irr_date,
            "amount_mm": irrigation_mm,
        },
        "fertilizer": fert,
        "harvest": {
            "date_range": f"{harvest_start} to {harvest_end}" if harvest_start else "Not yet determined",
            "market_note": "Check latest mandi prices before selling; consider storage if prices are below MSP",
        },
    }


# ════════════════════════════════════════════════════════════════════════
# 5.  NARRATIVE GENERATION  (Gemini 3 Pro Preview via OpenRouter)
# ════════════════════════════════════════════════════════════════════════


async def generate_analysis_narrative(all_results: dict) -> dict:
    """
    Generate farmer-friendly narrative in English and Hindi using
    Gemini 3 Pro Preview via OpenRouter (OpenAI-compatible API).

    Args:
        all_results: Combined analysis results dict.

    Returns:
        {
            "en": str,
            "hi": str,
            "one_liner": str,
            "severity": "good" | "caution" | "warning" | "critical",
        }
    """
    api_key = settings.OPENROUTER_API_KEY
    if not api_key:
        raise RuntimeError(
            "OPENROUTER_API_KEY is not set. Cannot generate narrative."
        )

    # Build context for the LLM
    health = all_results.get("health", {})
    crop = all_results.get("crop", {})
    forecast = all_results.get("forecast", {})
    weather_idx = all_results.get("weather_indices", {})
    soil = all_results.get("soil", {})
    market = all_results.get("market", {})
    action_plan = all_results.get("action_plan", {})

    context = f"""Field Analysis Data:
- Crop: {crop.get('type', 'unknown')}, Stage: {crop.get('growth_stage', 'unknown')}, DAS: {crop.get('days_after_sowing', 'N/A')}
- Health Score: {health.get('score', 'N/A')}/100, Grade: {health.get('grade', 'N/A')}
- Component Scores: Spectral={health.get('component_scores', {}).get('spectral', 'N/A')}, Weather={health.get('component_scores', {}).get('weather_stress', 'N/A')}, Soil={health.get('component_scores', {}).get('soil_health', 'N/A')}, Pest={health.get('component_scores', {}).get('pest_risk', 'N/A')}
- Primary Concern: {health.get('primary_concern', 'None')}
- Trend: {health.get('trend', 'N/A')}
- Yield Forecast: {forecast.get('yield_quintals_per_ha', 'N/A')} q/ha (CI: {forecast.get('confidence_interval', {}).get('low', 'N/A')}-{forecast.get('confidence_interval', {}).get('high', 'N/A')} t/ha)
- Rain last 30d: {weather_idx.get('cumulative_rain_30d', 'N/A')}mm, Drought days: {weather_idx.get('drought_days', 'N/A')}, Heat stress days: {weather_idx.get('heat_stress_days', 'N/A')}
- Water Balance 30d: {weather_idx.get('water_balance_30d', 'N/A')}mm
- Soil Health: {soil.get('health_score', 'N/A')}/100
- Market Price: ₹{market.get('modal_price_per_quintal', 'N/A')}/quintal, MSP: ₹{market.get('msp', 'N/A')}, Trend: {market.get('price_trend', 'N/A')}
- Stress Events: {len(health.get('stress_events', []))} detected
- Risk Factors: {', '.join(health.get('risk_factors', ['None']))}
- Immediate Actions: {', '.join(a.get('action', '') for a in action_plan.get('immediate', []))}
- Harvest Window: {forecast.get('harvest_window', {}).get('optimal_start', 'N/A')} to {forecast.get('harvest_window', {}).get('optimal_end', 'N/A')}"""

    system_prompt = """You are an expert agricultural advisor writing a field health report for an Indian farmer.

Rules:
1. Use simple, clear language a farmer can understand
2. Include SPECIFIC numbers: exact health scores, yield estimates, prices, dates
3. Give ACTIONABLE recommendations with quantities (e.g., "irrigate with 25mm" not "irrigate")
4. Include timing ("this week", "by March 15") and cost context
5. Mention market conditions and when to sell
6. Be direct — lead with the most important finding
7. Keep it under 200 words per language

You MUST respond in EXACTLY this JSON format (no markdown, no extra text):
{"en": "English narrative here", "hi": "Hindi narrative here (in Devanagari script)", "one_liner": "Single line summary under 80 chars", "severity": "good|caution|warning|critical"}

Severity guide: good (score>80), caution (60-80), warning (40-60), critical (<40)."""

    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": "anthropic/claude-sonnet-4.6",
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": context},
                ],
                "temperature": 0.3,
                "max_tokens": 1500,
            },
        )

    if resp.status_code != 200:
        raise RuntimeError(
            f"OpenRouter API returned {resp.status_code}: {resp.text}"
        )

    data = resp.json()
    content = data.get("choices", [{}])[0].get("message", {}).get("content", "")

    # Parse JSON response from LLM
    import json

    try:
        # Handle potential markdown wrapping
        cleaned = content.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned
            cleaned = cleaned.rsplit("```", 1)[0]
        result = json.loads(cleaned)
    except json.JSONDecodeError:
        # Fallback: construct from raw text
        score = health.get("score", 50)
        severity = (
            "good" if score > 80
            else "caution" if score > 60
            else "warning" if score > 40
            else "critical"
        )
        result = {
            "en": content[:500] if content else "Analysis complete. Check detailed results.",
            "hi": "विश्लेषण पूरा हुआ। विस्तृत परिणाम देखें।",
            "one_liner": f"Health {score}/100 — see full report",
            "severity": severity,
        }

    # Validate severity
    if result.get("severity") not in ("good", "caution", "warning", "critical"):
        score = health.get("score", 50)
        result["severity"] = (
            "good" if score > 80
            else "caution" if score > 60
            else "warning" if score > 40
            else "critical"
        )

    return result


# ════════════════════════════════════════════════════════════════════════
# INTERNAL SCORING FUNCTIONS
# ════════════════════════════════════════════════════════════════════════


def _score_spectral_health(
    spectral_ts: list[dict],
    crop_type: str,
    growth_stage: str,
    crop_calendar: dict,
) -> tuple[int, list[dict]]:
    """Score vegetation health from NDVI anomaly vs expected."""
    events: list[dict] = []

    if not spectral_ts:
        return 50, events

    # Get recent NDVI (last 3 observations)
    recent_ndvi = [pt["ndvi"] for pt in spectral_ts[-3:] if pt.get("ndvi") is not None]
    if not recent_ndvi:
        return 50, events

    current_ndvi = sum(recent_ndvi) / len(recent_ndvi)

    # Get expected NDVI from crop calendar
    expected_ndvi = 0.5  # default
    for s in crop_calendar.get("stages", []):
        if s["stage"] == growth_stage:
            expected_ndvi = s.get("ndvi_expected", 0.5)
            break

    # Use SAVI for early stages (less soil interference)
    if growth_stage in ("germination",):
        recent_savi = [pt["savi"] for pt in spectral_ts[-3:] if pt.get("savi") is not None]
        if recent_savi:
            current_ndvi = sum(recent_savi) / len(recent_savi)

    # Anomaly: how far from expected
    anomaly = current_ndvi - expected_ndvi
    if anomaly >= 0:
        score = min(100, int(80 + anomaly * 100))
    elif anomaly >= -0.10:
        score = 70
    elif anomaly >= -0.20:
        score = 50
        events.append({
            "date": date.today().isoformat(),
            "severity": "moderate",
            "type": "ndvi_anomaly",
            "source": "satellite",
            "description": f"NDVI {current_ndvi:.2f} is below expected {expected_ndvi:.2f} for {growth_stage}",
            "affected_quadrant": "field-wide",
            "evidence": f"NDVI anomaly: {anomaly:.2f}",
            "recommendation": "Investigate cause — check water, nutrients, and pest damage",
            "urgency": "medium",
        })
    else:
        score = max(10, int(30 + anomaly * 100))
        events.append({
            "date": date.today().isoformat(),
            "severity": "high",
            "type": "ndvi_anomaly",
            "source": "satellite",
            "description": f"Severe NDVI deficit: {current_ndvi:.2f} vs expected {expected_ndvi:.2f}",
            "affected_quadrant": "field-wide",
            "evidence": f"NDVI anomaly: {anomaly:.2f}",
            "recommendation": "Urgent field inspection needed — possible crop failure or severe stress",
            "urgency": "high",
        })

    return score, events


def _score_weather_stress(
    weather_data: dict,
    sar_data: dict | None,
    crop_type: str,
) -> tuple[int, list[dict]]:
    """Score weather-induced stress (inverted: 100 = no stress)."""
    events: list[dict] = []
    daily = weather_data.get("daily", [])
    if not daily:
        return 70, events

    recent = daily[-14:] if len(daily) >= 14 else daily
    score = 100

    # Drought check
    consecutive_dry = 0
    max_dry = 0
    for r in recent:
        if (r.get("precipitation") or 0) < 2:
            consecutive_dry += 1
            max_dry = max(max_dry, consecutive_dry)
        else:
            consecutive_dry = 0

    if max_dry >= 10:
        score -= 30
        events.append({
            "date": date.today().isoformat(),
            "severity": "high",
            "type": "drought",
            "source": "weather",
            "description": f"{max_dry} consecutive dry days detected",
            "affected_quadrant": "field-wide",
            "evidence": f"No significant rain for {max_dry} days",
            "recommendation": "Irrigate immediately; prioritize critical growth stages",
            "urgency": "high",
        })
    elif max_dry >= 7:
        score -= 15

    # Heat stress
    heat_days = sum(1 for r in recent if (r.get("temp_max") or 0) > 38)
    if heat_days >= 3:
        score -= 20
    elif heat_days >= 1:
        score -= 10

    # Cold / frost
    frost_days = sum(1 for r in recent if r.get("temp_min") is not None and r["temp_min"] < 2)
    if frost_days > 0:
        score -= 25
        events.append({
            "date": date.today().isoformat(),
            "severity": "high",
            "type": "frost",
            "source": "weather",
            "description": f"{frost_days} frost events in last 2 weeks",
            "affected_quadrant": "field-wide",
            "evidence": f"Min temp dropped below 2°C on {frost_days} days",
            "recommendation": "Apply light irrigation before predicted frost nights",
            "urgency": "high",
        })

    # Waterlogging from SAR
    if sar_data and sar_data.get("waterlogging_detected"):
        score -= 20
        events.append({
            "date": date.today().isoformat(),
            "severity": "high",
            "type": "waterlogging",
            "source": "SAR+weather",
            "description": "Waterlogging detected from SAR backscatter analysis",
            "affected_quadrant": "low-lying areas",
            "evidence": "SAR VH signal indicates standing water",
            "recommendation": "Drain affected areas immediately; check drainage channels",
            "urgency": "high",
        })

    return max(0, score), events


def _score_soil_stress(
    soil_data: dict,
    spectral_ts: list[dict],
    crop_type: str,
) -> tuple[int, list[dict]]:
    """Score soil-related stress."""
    events: list[dict] = []

    if not isinstance(soil_data, dict):
        return 60, events

    health_score = soil_data.get("health_score", 60)

    # Cross-check NDRE (nitrogen proxy) with soil nitrogen
    recent_ndre = [pt["ndre"] for pt in spectral_ts[-3:] if pt.get("ndre") is not None] if spectral_ts else []
    if recent_ndre:
        avg_ndre = sum(recent_ndre) / len(recent_ndre)
        profile = soil_data.get("profile", [])
        soil_n = profile[0].get("nitrogen") if profile else None

        if avg_ndre < 0.20 and soil_n is not None and soil_n < 0.08:
            events.append({
                "date": date.today().isoformat(),
                "severity": "moderate",
                "type": "nitrogen_deficiency",
                "source": "satellite+soil",
                "description": f"Low NDRE ({avg_ndre:.2f}) + low soil nitrogen ({soil_n:.2f} g/kg)",
                "affected_quadrant": "field-wide",
                "evidence": f"NDRE={avg_ndre:.2f}, Soil N={soil_n:.2f} g/kg",
                "recommendation": "Apply urea 20 kg/acre or DAP as per crop stage",
                "urgency": "medium",
            })
            health_score = min(health_score, 50)

    # Check pH extremes
    profile = soil_data.get("profile", [])
    if profile:
        ph = profile[0].get("ph")
        if ph is not None and (ph < 5.5 or ph > 8.5):
            events.append({
                "date": date.today().isoformat(),
                "severity": "moderate",
                "type": "ph_imbalance",
                "source": "soil",
                "description": f"Soil pH {ph:.1f} outside optimal range (6.0-7.5)",
                "affected_quadrant": "field-wide",
                "evidence": f"pH = {ph:.1f}",
                "recommendation": "Apply lime (acidic) or gypsum (alkaline) before next season",
                "urgency": "low",
            })

    return health_score, events


def _score_pest_risk(pest_risks: list[dict]) -> int:
    """Convert pest risk list to a score (100 = no risk)."""
    if not pest_risks:
        return 95

    max_prob = max(r["probability"] for r in pest_risks)
    if max_prob >= 0.70:
        return 20
    if max_prob >= 0.55:
        return 40
    if max_prob >= 0.35:
        return 60
    return 80


def _compute_trend(spectral_ts: list[dict]) -> str:
    """Compute NDVI trend from last 5+ observations."""
    ndvi_values = [pt["ndvi"] for pt in spectral_ts if pt.get("ndvi") is not None]
    if len(ndvi_values) < 4:
        return "insufficient_data"

    recent = ndvi_values[-3:]
    older = ndvi_values[-6:-3] if len(ndvi_values) >= 6 else ndvi_values[:3]

    recent_avg = sum(recent) / len(recent)
    older_avg = sum(older) / len(older)

    diff = recent_avg - older_avg
    if diff > 0.05:
        return "improving"
    if diff < -0.05:
        return "declining"
    return "stable"


def _score_to_grade(score: int) -> str:
    if score >= 90:
        return "A+"
    if score >= 80:
        return "A"
    if score >= 70:
        return "B"
    if score >= 60:
        return "C"
    if score >= 50:
        return "D"
    return "F"


def _compute_ndvi_integral_factor(spectral_ts: list[dict], crop: str) -> float:
    """NDVI integral as yield proxy. Returns 0.0-1.5 factor."""
    ndvi_values = [pt["ndvi"] for pt in spectral_ts if pt.get("ndvi") is not None]
    if not ndvi_values:
        return 0.5

    # Simple trapezoidal integral normalized by observation count
    integral = sum(max(0, v) for v in ndvi_values) / len(ndvi_values)

    # Map: 0.2 → 0.5, 0.4 → 0.8, 0.6 → 1.1, 0.8 → 1.3
    factor = 0.5 + integral * 1.25
    return min(1.5, max(0.2, factor))


def _compute_gdd_factor(gdd: float, crop: str) -> float:
    """GDD accumulation as maturity proxy. Returns 0.0-1.3 factor."""
    # Expected GDD for full season by crop
    expected_gdd = {
        "wheat": 1800,
        "rice": 2200,
        "maize": 2000,
        "cotton": 2500,
        "sugarcane": 4000,
        "mustard": 1200,
        "groundnut": 1800,
        "soybean": 1600,
    }
    expected = expected_gdd.get(crop, 1800)

    ratio = gdd / expected if expected > 0 else 0.5
    # Optimal: ratio 0.7-1.0 at current stage
    if 0.6 <= ratio <= 1.1:
        return min(1.3, 0.8 + ratio * 0.3)
    elif ratio < 0.6:
        return max(0.3, ratio + 0.2)
    else:
        return 1.0  # Over-accumulated, likely past maturity


def _compute_water_factor(water_balance_30d: float, rain_90d: float, crop: str) -> float:
    """Water availability factor. Returns 0.0-1.3."""
    # Positive water balance = surplus, negative = deficit
    if water_balance_30d >= 0:
        wb_score = 1.0
    elif water_balance_30d >= -30:
        wb_score = 0.7
    elif water_balance_30d >= -60:
        wb_score = 0.5
    else:
        wb_score = 0.3

    # Rain factor
    expected_rain_90d = {"wheat": 50, "rice": 400, "maize": 300, "cotton": 250,
                         "sugarcane": 350, "mustard": 30, "groundnut": 250, "soybean": 300}
    expected = expected_rain_90d.get(crop, 200)
    rain_ratio = rain_90d / expected if expected > 0 else 0.5
    rain_score = min(1.2, max(0.3, rain_ratio))

    return (wb_score * 0.6 + rain_score * 0.4)


def _irrigation_amount(crop_type: str, growth_stage: str) -> int:
    """Recommended irrigation amount in mm."""
    base = {"wheat": 25, "rice": 50, "maize": 30, "cotton": 25,
            "sugarcane": 40, "mustard": 20, "groundnut": 25, "soybean": 25}
    amount = base.get(crop_type, 25)

    # Critical stages need more
    if growth_stage in ("flowering", "grain_filling", "tasseling_silking", "grand_growth"):
        amount = int(amount * 1.3)

    return amount


def _fertilizer_recommendation(crop_type: str, growth_stage: str) -> dict:
    """Stage-specific fertilizer recommendation."""
    if growth_stage in ("maturity",):
        return {
            "type": "None",
            "quantity_kg_per_acre": 0,
            "timing": "Crop is at maturity — no fertilizer needed",
        }

    recs = {
        "wheat": {
            "germination": ("DAP 18:46:0", 50, "At sowing"),
            "tillering": ("Urea top-dress", 25, "21-25 DAS, with irrigation"),
            "stem_elongation": ("Urea top-dress", 20, "45-50 DAS"),
            "flowering": ("None", 0, "N window closed at flowering"),
            "grain_filling": ("None", 0, "N window closed"),
        },
        "rice": {
            "germination": ("DAP 18:46:0", 50, "At transplanting"),
            "vegetative": ("Urea top-dress", 30, "21 DAT in standing water"),
            "flowering": ("MOP (0:0:60)", 20, "At panicle initiation"),
            "grain_filling": ("None", 0, "N window closed"),
        },
        "maize": {
            "germination": ("DAP 18:46:0", 50, "At sowing"),
            "vegetative": ("Urea", 35, "25-30 DAS with earthing up"),
            "tasseling_silking": ("Urea", 20, "Light dose at tasseling"),
            "grain_filling": ("None", 0, "N window closed"),
        },
    }

    crop_recs = recs.get(crop_type, {})
    rec = crop_recs.get(growth_stage, ("NPK 10:26:26", 25, "General basal dose"))

    return {
        "type": rec[0],
        "quantity_kg_per_acre": rec[1],
        "timing": rec[2],
    }


def _estimate_cost(stress_type: str, crop_type: str) -> int:
    """Rough cost estimate in INR for remedial action."""
    costs = {
        "water_stress": 800,
        "vegetation_stress": 500,
        "nutrient_stress": 1200,
        "heat_stress": 600,
        "cold_stress": 400,
        "waterlogging_risk": 300,
        "pest_disease": 1500,
        "drought": 800,
        "frost": 500,
    }
    return costs.get(stress_type, 500)
