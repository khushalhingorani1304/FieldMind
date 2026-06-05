"""
Alert content generation: bilingual messages and infographic images.

LLM: Gemini 3 Pro Preview via OpenRouter.
Image: matplotlib multi-panel infographic.
"""

import base64
import io
import json
import logging
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path

import httpx
import matplotlib
matplotlib.use("Agg")  # Non-interactive backend
import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from matplotlib.gridspec import GridSpec
import numpy as np

from app.config import settings

logger = logging.getLogger(__name__)

ALERTS_DIR = Path("/tmp/alerts")
ALERTS_DIR.mkdir(parents=True, exist_ok=True)


# ════════════════════════════════════════════════════════════════════════
# 1.  BILINGUAL ALERT MESSAGE  (Gemini via OpenRouter)
# ════════════════════════════════════════════════════════════════════════


async def generate_alert_message(
    analysis_result: dict,
    weather_data: dict | None = None,
    soil_data: dict | None = None,
    market_data: dict | None = None,
) -> dict:
    """
    Generate a concise bilingual alert message using Gemini 3 Pro Preview.

    Returns:
        {
            "title": str,
            "message_body_en": str,
            "message_body_hi": str,
            "severity": "good" | "caution" | "warning" | "critical",
            "action_summary": str,
        }
    """
    api_key = settings.OPENROUTER_API_KEY
    if not api_key:
        return _fallback_message(analysis_result)

    # Build context
    health = analysis_result.get("health", {})
    crop = analysis_result.get("crop", {})
    forecast = analysis_result.get("forecast", {})
    action_plan = analysis_result.get("action_plan", {})
    narrative = analysis_result.get("narrative", {})
    weather_indices = analysis_result.get("weather", {}).get("indices", {})

    # Weather forecast summary
    forecast_daily = []
    if weather_data:
        forecast_daily = weather_data.get("daily", [])[:3]
    weather_summary = ""
    if forecast_daily:
        rain_3d = sum(r.get("precipitation") or 0 for r in forecast_daily)
        max_t = max((r.get("temp_max") or 0) for r in forecast_daily)
        min_t = min((r.get("temp_min") or 100) for r in forecast_daily)
        weather_summary = f"Next 3 days: rain {rain_3d:.0f}mm, temp {min_t:.0f}-{max_t:.0f}°C"

    soil_summary = ""
    if soil_data:
        soil_summary = f"Soil health: {soil_data.get('health_score', 'N/A')}/100"

    market_summary = ""
    if market_data:
        market_summary = (
            f"Price: ₹{market_data.get('modal_price_per_quintal', 0)}/quintal, "
            f"trend: {market_data.get('price_trend', 'unknown')}"
        )

    immediate_actions = [a.get("action", "") for a in action_plan.get("immediate", [])]

    context = f"""Alert Data:
- Crop: {crop.get('type', 'unknown')}, Stage: {crop.get('growth_stage', 'unknown')}
- Health: {health.get('score', 'N/A')}/100 ({health.get('grade', 'N/A')})
- Trend: {health.get('trend', 'N/A')}
- Primary concern: {health.get('primary_concern', 'None')}
- Stress events: {len(health.get('stress_events', []))}
- Yield forecast: {forecast.get('yield_quintals_per_ha', 'N/A')} q/ha
- {weather_summary}
- {soil_summary}
- {market_summary}
- Rain 30d: {weather_indices.get('cumulative_rain_30d', 'N/A')}mm
- Drought days: {weather_indices.get('drought_days', 'N/A')}
- Immediate actions: {'; '.join(immediate_actions) or 'None'}"""

    system_prompt = """You are FieldMind, an AI farm advisor sending a WhatsApp/Telegram alert to an Indian farmer.

Rules:
1. STRICT LIMIT: Each message body (EN and HI) must be UNDER 1000 characters. This is a hard platform limit — messages longer than 1000 characters will be cut off
2. Simple language a farmer understands — no jargon
3. Include SPECIFIC numbers: health score, rainfall mm, temperature, yield estimate, price
4. Give EXACT recommendations with quantities and timing
5. Reference the weather forecast for next 3 days
6. Include market context if harvest is near
7. Be direct — most important finding first

Respond in EXACTLY this JSON (no markdown):
{"title": "Short alert title under 60 chars", "message_body_en": "English message under 1000 chars", "message_body_hi": "Hindi message in Devanagari under 1000 chars", "severity": "good|caution|warning|critical", "action_summary": "1-2 line summary of key actions"}

Severity: good (>80), caution (60-80), warning (40-60), critical (<40)."""

    try:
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
                    "max_tokens": 800,
                },
            )

        if resp.status_code != 200:
            logger.warning("OpenRouter alert API returned %d", resp.status_code)
            return _fallback_message(analysis_result)

        data = resp.json()
        content = data.get("choices", [{}])[0].get("message", {}).get("content", "")

        # Parse JSON
        cleaned = content.strip()
        if cleaned.startswith("```"):
            cleaned = cleaned.split("\n", 1)[1] if "\n" in cleaned else cleaned
            cleaned = cleaned.rsplit("```", 1)[0]

        result = json.loads(cleaned)

        # Validate severity
        if result.get("severity") not in ("good", "caution", "warning", "critical"):
            score = health.get("score", 50)
            result["severity"] = _severity_from_score(score)

        # Hard-enforce 1000 character limit
        for key in ("message_body_en", "message_body_hi"):
            if len(result.get(key, "")) > 1000:
                result[key] = result[key][:997] + "…"

        return result

    except Exception as exc:
        logger.warning("Alert message generation failed: %s", exc)
        return _fallback_message(analysis_result)


def _fallback_message(analysis_result: dict) -> dict:
    """Construct alert from existing narrative when LLM is unavailable."""
    narrative = analysis_result.get("narrative", {})
    health = analysis_result.get("health", {})
    score = health.get("score", 50)

    en = narrative.get("en", "Check your FieldMind dashboard for details.")
    hi = narrative.get("hi", "विस्तृत जानकारी के लिए FieldMind डैशबोर्ड देखें।")

    return {
        "title": narrative.get("one_liner", f"Field Health: {score}/100"),
        "message_body_en": en[:997] + "…" if len(en) > 1000 else en,
        "message_body_hi": hi[:997] + "…" if len(hi) > 1000 else hi,
        "severity": narrative.get("severity", _severity_from_score(score)),
        "action_summary": "Review full analysis in the app.",
    }


def _severity_from_score(score: int) -> str:
    if score > 80:
        return "good"
    if score > 60:
        return "caution"
    if score > 40:
        return "warning"
    return "critical"


# ════════════════════════════════════════════════════════════════════════
# 2.  ALERT INFOGRAPHIC IMAGE
# ════════════════════════════════════════════════════════════════════════


def generate_alert_image(
    analysis_result: dict,
    weather_data: dict | None = None,
) -> str:
    """
    Generate a multi-panel infographic PNG.

    Panels:
      1. NDVI trend (30-day comparison)
      2. 7-day weather chart (rainfall + temp)
      3. Health score gauge + key metrics
      4. Action items

    Returns:
        File path to the saved PNG.
    """
    fig = plt.figure(figsize=(10, 12), facecolor="#f8f9fa")
    gs = GridSpec(3, 2, figure=fig, hspace=0.35, wspace=0.30)

    # Colors
    GREEN = "#2d6a4f"
    RED = "#d62828"
    BLUE = "#0077b6"
    ORANGE = "#f77f00"
    DARK = "#212529"

    # ── Panel 1: NDVI Trend ─────────────────────────────────────────
    ax1 = fig.add_subplot(gs[0, 0])
    satellite = analysis_result.get("satellite", {})
    ndvi_ts = satellite.get("ndvi_timeseries", [])

    if ndvi_ts:
        dates = [pt["date"][-5:] for pt in ndvi_ts[-12:]]  # last 12 points, MM-DD
        values = [pt.get("value") or 0 for pt in ndvi_ts[-12:]]
        colors = [GREEN if v >= 0.4 else ORANGE if v >= 0.25 else RED for v in values]
        ax1.bar(range(len(dates)), values, color=colors, width=0.7)
        ax1.set_xticks(range(len(dates)))
        ax1.set_xticklabels(dates, rotation=45, fontsize=7)
        ax1.set_ylim(0, 1)
        ax1.axhline(y=0.4, color=GREEN, linestyle="--", alpha=0.5, linewidth=0.8)
    ax1.set_title("NDVI Trend", fontsize=11, fontweight="bold", color=DARK)
    ax1.set_ylabel("NDVI", fontsize=9)

    # ── Panel 2: 7-Day Weather ──────────────────────────────────────
    ax2 = fig.add_subplot(gs[0, 1])
    forecast_daily = []
    if weather_data:
        forecast_daily = weather_data.get("daily", [])[:7]

    if forecast_daily:
        w_dates = [d.get("date", "")[-5:] for d in forecast_daily]
        rain = [d.get("precipitation") or 0 for d in forecast_daily]
        t_max = [d.get("temp_max") or 0 for d in forecast_daily]
        t_min = [d.get("temp_min") or 0 for d in forecast_daily]

        x = range(len(w_dates))
        ax2.bar(x, rain, color=BLUE, alpha=0.6, label="Rain (mm)")
        ax2_twin = ax2.twinx()
        ax2_twin.plot(x, t_max, color=RED, marker="o", markersize=4, label="Max °C")
        ax2_twin.plot(x, t_min, color=BLUE, marker="o", markersize=4, label="Min °C")
        ax2_twin.set_ylabel("Temp °C", fontsize=8)
        ax2_twin.legend(fontsize=7, loc="upper right")

        ax2.set_xticks(list(x))
        ax2.set_xticklabels(w_dates, rotation=45, fontsize=7)
        ax2.set_ylabel("Rain mm", fontsize=8)
        ax2.legend(fontsize=7, loc="upper left")
    ax2.set_title("7-Day Forecast", fontsize=11, fontweight="bold", color=DARK)

    # ── Panel 3: Health Score Gauge ─────────────────────────────────
    ax3 = fig.add_subplot(gs[1, 0])
    health = analysis_result.get("health", {})
    score = health.get("score", 0)
    grade = health.get("grade", "N/A")

    # Donut gauge
    gauge_colors = ["#d62828", "#f77f00", "#fca311", "#90be6d", "#2d6a4f"]
    sizes = [20, 20, 20, 20, 20]
    ax3.pie(sizes, colors=gauge_colors, startangle=90,
            wedgeprops={"width": 0.3, "edgecolor": "white"})
    ax3.text(0, 0, f"{score}", ha="center", va="center",
             fontsize=36, fontweight="bold", color=DARK)
    ax3.text(0, -0.25, f"Grade: {grade}", ha="center", va="center",
             fontsize=12, color=DARK)
    ax3.set_title("Health Score", fontsize=11, fontweight="bold", color=DARK)

    # Key metrics below gauge
    components = health.get("component_scores", {})
    metrics_text = (
        f"Spectral: {components.get('spectral', 'N/A')}  "
        f"Weather: {components.get('weather_stress', 'N/A')}  "
        f"Soil: {components.get('soil_health', 'N/A')}  "
        f"Pest: {components.get('pest_risk', 'N/A')}"
    )
    ax3.text(0, -0.55, metrics_text, ha="center", va="center", fontsize=7, color="#6c757d")

    # ── Panel 4: Action Items ───────────────────────────────────────
    ax4 = fig.add_subplot(gs[1, 1])
    ax4.axis("off")
    ax4.set_title("Action Items", fontsize=11, fontweight="bold", color=DARK)

    action_plan = analysis_result.get("action_plan", {})
    actions = []
    for item in action_plan.get("immediate", [])[:3]:
        actions.append(("⚡", item.get("action", ""), RED))
    for item in action_plan.get("this_week", [])[:2]:
        actions.append(("📋", item.get("action", ""), ORANGE))

    if not actions:
        actions.append(("✅", "No immediate actions needed", GREEN))

    y_pos = 0.90
    for icon, text, color in actions:
        # Truncate long text
        display_text = text[:65] + "…" if len(text) > 65 else text
        ax4.text(0.05, y_pos, f"{icon} {display_text}",
                 transform=ax4.transAxes, fontsize=9, color=color,
                 verticalalignment="top", wrap=True)
        y_pos -= 0.18

    # ── Panel 5: Key Numbers (full width bottom) ────────────────────
    ax5 = fig.add_subplot(gs[2, :])
    ax5.axis("off")

    crop = analysis_result.get("crop", {})
    forecast_data = analysis_result.get("forecast", {})
    market = analysis_result.get("market", {})

    info_lines = [
        f"🌾 {crop.get('type', 'N/A').title()}  |  "
        f"Stage: {crop.get('growth_stage', 'N/A')}  |  "
        f"DAS: {crop.get('days_after_sowing', 'N/A')}",
        f"📊 Yield: {forecast_data.get('yield_quintals_per_ha', 'N/A')} q/ha  |  "
        f"Harvest: {forecast_data.get('harvest_window', {}).get('optimal_start', 'N/A')}",
        f"💰 Price: ₹{market.get('modal_price_per_quintal', 'N/A')}/q  |  "
        f"Revenue: ₹{market.get('revenue_per_hectare', 'N/A')}/ha  |  "
        f"Trend: {market.get('price_trend', 'N/A')}",
    ]

    y_pos = 0.75
    for line in info_lines:
        ax5.text(0.5, y_pos, line, ha="center", va="center",
                 fontsize=10, color=DARK, transform=ax5.transAxes)
        y_pos -= 0.25

    # ── Branding footer ─────────────────────────────────────────────
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    fig.text(0.5, 0.01, f"FieldMind — AI Agricultural Intelligence  |  Generated: {now}",
             ha="center", fontsize=8, color="#adb5bd", style="italic")

    # Save
    filename = f"alert_{uuid.uuid4().hex[:8]}.png"
    filepath = ALERTS_DIR / filename
    fig.savefig(filepath, dpi=150, bbox_inches="tight", facecolor=fig.get_facecolor())
    plt.close(fig)

    return str(filepath)
