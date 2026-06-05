"""
Weather data fetching from Open-Meteo API (free, no key required).

Data sources:
  - Historical: https://archive-api.open-meteo.com/v1/archive
  - Forecast:   https://api.open-meteo.com/v1/forecast
"""

from datetime import date, datetime, timedelta, timezone

import httpx

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

ARCHIVE_DAILY_VARIABLES = [
    "temperature_2m_max",
    "temperature_2m_min",
    "temperature_2m_mean",
    "precipitation_sum",
    "et0_fao_evapotranspiration",
    "relative_humidity_2m_mean",
    "wind_speed_10m_max",
    "shortwave_radiation_sum",
    "soil_moisture_0_to_7cm_mean",
    "soil_moisture_7_to_28cm_mean",
]

FORECAST_DAILY_VARIABLES = [
    "temperature_2m_max",
    "temperature_2m_min",
    "temperature_2m_mean",
    "precipitation_sum",
    "et0_fao_evapotranspiration",
    "wind_speed_10m_max",
    "shortwave_radiation_sum",
]

# Crop-specific base temperatures for GDD calculation (°C)
GDD_BASE_TEMPS = {
    "wheat": 5.0,
    "rice": 10.0,
    "maize": 10.0,
    "corn": 10.0,
    "soybean": 10.0,
    "cotton": 15.0,
    "mustard": 5.0,
    "sugarcane": 12.0,
    "potato": 7.0,
}
DEFAULT_GDD_BASE = 10.0


class WeatherDataError(Exception):
    """Raised when weather data fetching fails."""


# ── 1. Historical weather ──────────────────────────────────────────────


async def fetch_weather_history(
    lat: float, lon: float, months: int = 12
) -> dict:
    """
    Fetch daily historical weather for the last N months.

    Returns:
        {
            "lat": float,
            "lon": float,
            "date_range": {"start": str, "end": str},
            "record_count": int,
            "daily": [
                {
                    "date": "2025-03-07",
                    "temp_max": 32.4,
                    "temp_min": 18.1,
                    "temp_mean": 25.2,
                    "precipitation": 0.0,
                    "et0": 4.8,
                    "humidity": 42,
                    "wind_speed_max": 12.3,
                    "radiation": 22.1,
                    "soil_moisture_0_7cm": 0.28,
                    "soil_moisture_7_28cm": 0.31,
                },
                ...
            ],
        }
    """
    end = date.today() - timedelta(days=1)  # archive lags by ~1 day
    start = end - timedelta(days=months * 30)

    params = {
        "latitude": lat,
        "longitude": lon,
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "daily": ",".join(ARCHIVE_DAILY_VARIABLES),
        "timezone": "auto",
    }

    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(ARCHIVE_URL, params=params)

    if resp.status_code != 200:
        raise WeatherDataError(
            f"Open-Meteo archive API returned {resp.status_code}: {resp.text}"
        )

    data = resp.json()
    if "error" in data:
        raise WeatherDataError(f"Open-Meteo error: {data['reason']}")

    daily_data = data.get("daily", {})
    dates = daily_data.get("time", [])

    records = []
    for i, d in enumerate(dates):
        records.append({
            "date": d,
            "temp_max": _safe_get(daily_data, "temperature_2m_max", i),
            "temp_min": _safe_get(daily_data, "temperature_2m_min", i),
            "temp_mean": _safe_get(daily_data, "temperature_2m_mean", i),
            "precipitation": _safe_get(daily_data, "precipitation_sum", i),
            "et0": _safe_get(daily_data, "et0_fao_evapotranspiration", i),
            "humidity": _safe_get(daily_data, "relative_humidity_2m_mean", i),
            "wind_speed_max": _safe_get(daily_data, "wind_speed_10m_max", i),
            "radiation": _safe_get(daily_data, "shortwave_radiation_sum", i),
            "soil_moisture_0_7cm": _safe_get(daily_data, "soil_moisture_0_to_7cm_mean", i),
            "soil_moisture_7_28cm": _safe_get(daily_data, "soil_moisture_7_to_28cm_mean", i),
        })

    return {
        "lat": lat,
        "lon": lon,
        "date_range": {"start": start.isoformat(), "end": end.isoformat()},
        "record_count": len(records),
        "daily": records,
    }


# ── 2. Weather indices ─────────────────────────────────────────────────


def compute_weather_indices(
    weather_data: dict,
    crop: str | None = None,
    season: str | None = None,
) -> dict:
    """
    Compute agro-meteorological indices from historical daily data.

    Args:
        weather_data: Output of fetch_weather_history().
        crop: Crop name for GDD base temperature lookup.
        season: "kharif" or "rabi" for heat stress thresholds.

    Returns:
        {
            "cumulative_rain_30d": float,
            "cumulative_rain_60d": float,
            "cumulative_rain_90d": float,
            "gdd": float,
            "gdd_base_temp": float,
            "drought_days": int,
            "max_consecutive_dry_days": int,
            "excess_rain_events": int,
            "heat_stress_days": int,
            "cold_stress_days": int,
            "frost_days": int,
            "water_balance": float,
            "water_balance_30d": float,
        }
    """
    daily = weather_data.get("daily", [])
    if not daily:
        return _empty_indices()

    # Base temperature for GDD
    base_temp = DEFAULT_GDD_BASE
    if crop:
        base_temp = GDD_BASE_TEMPS.get(crop.lower(), DEFAULT_GDD_BASE)

    # Heat stress threshold depends on season
    heat_threshold = 38.0 if season == "kharif" else 32.0

    total = len(daily)

    # Cumulative rainfall for last N days
    rain_30d = _sum_last_n(daily, "precipitation", 30)
    rain_60d = _sum_last_n(daily, "precipitation", 60)
    rain_90d = _sum_last_n(daily, "precipitation", 90)

    # GDD over entire period
    gdd = 0.0
    for row in daily:
        tmax = row.get("temp_max")
        tmin = row.get("temp_min")
        if tmax is not None and tmin is not None:
            avg = (tmax + tmin) / 2
            gdd += max(avg - base_temp, 0)

    # Drought: consecutive days with <2mm rainfall
    drought_days = 0
    max_consecutive_dry = 0
    current_dry_streak = 0
    for row in daily:
        precip = row.get("precipitation") or 0
        if precip < 2.0:
            drought_days += 1
            current_dry_streak += 1
            max_consecutive_dry = max(max_consecutive_dry, current_dry_streak)
        else:
            current_dry_streak = 0

    # Excess rain events: days with >50mm
    excess_rain_events = sum(
        1 for row in daily if (row.get("precipitation") or 0) > 50.0
    )

    # Heat stress days
    heat_stress_days = sum(
        1 for row in daily if (row.get("temp_max") or 0) > heat_threshold
    )

    # Cold stress days: Tmin < 4°C
    cold_stress_days = sum(
        1 for row in daily if row.get("temp_min") is not None and row["temp_min"] < 4.0
    )

    # Frost days: Tmin < 0°C
    frost_days = sum(
        1 for row in daily if row.get("temp_min") is not None and row["temp_min"] < 0.0
    )

    # Water balance: cumulative (rainfall - ET0)
    water_balance = 0.0
    for row in daily:
        precip = row.get("precipitation") or 0
        et0 = row.get("et0") or 0
        water_balance += precip - et0

    water_balance_30d = 0.0
    for row in daily[-30:]:
        precip = row.get("precipitation") or 0
        et0 = row.get("et0") or 0
        water_balance_30d += precip - et0

    return {
        "cumulative_rain_30d": round(rain_30d, 1),
        "cumulative_rain_60d": round(rain_60d, 1),
        "cumulative_rain_90d": round(rain_90d, 1),
        "gdd": round(gdd, 1),
        "gdd_base_temp": base_temp,
        "drought_days": drought_days,
        "max_consecutive_dry_days": max_consecutive_dry,
        "excess_rain_events": excess_rain_events,
        "heat_stress_days": heat_stress_days,
        "cold_stress_days": cold_stress_days,
        "frost_days": frost_days,
        "water_balance": round(water_balance, 1),
        "water_balance_30d": round(water_balance_30d, 1),
    }


# ── 3. Weather forecast ────────────────────────────────────────────────


async def fetch_weather_forecast(
    lat: float, lon: float, days: int = 7
) -> dict:
    """
    Fetch N-day weather forecast.

    Returns:
        {
            "lat": float,
            "lon": float,
            "forecast_days": int,
            "daily": [
                {
                    "date": "2026-03-08",
                    "temp_max": 33.0,
                    "temp_min": 19.2,
                    "temp_mean": 26.1,
                    "precipitation": 0.0,
                    "et0": 5.1,
                    "humidity": 38,
                    "wind_speed_max": 14.5,
                    "radiation": 23.0,
                    "soil_moisture_0_7cm": 0.25,
                    "soil_moisture_7_28cm": 0.29,
                },
                ...
            ],
        }
    """
    params = {
        "latitude": lat,
        "longitude": lon,
        "daily": ",".join(FORECAST_DAILY_VARIABLES),
        "forecast_days": min(days, 16),  # Open-Meteo max is 16 days
        "timezone": "auto",
    }

    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(FORECAST_URL, params=params)

    if resp.status_code != 200:
        raise WeatherDataError(
            f"Open-Meteo forecast API returned {resp.status_code}: {resp.text}"
        )

    data = resp.json()
    if "error" in data:
        raise WeatherDataError(f"Open-Meteo error: {data['reason']}")

    daily_data = data.get("daily", {})
    dates = daily_data.get("time", [])

    records = []
    for i, d in enumerate(dates):
        records.append({
            "date": d,
            "temp_max": _safe_get(daily_data, "temperature_2m_max", i),
            "temp_min": _safe_get(daily_data, "temperature_2m_min", i),
            "temp_mean": _safe_get(daily_data, "temperature_2m_mean", i),
            "precipitation": _safe_get(daily_data, "precipitation_sum", i),
            "et0": _safe_get(daily_data, "et0_fao_evapotranspiration", i),
            "humidity": _safe_get(daily_data, "relative_humidity_2m_mean", i),
            "wind_speed_max": _safe_get(daily_data, "wind_speed_10m_max", i),
            "radiation": _safe_get(daily_data, "shortwave_radiation_sum", i),
            "soil_moisture_0_7cm": _safe_get(daily_data, "soil_moisture_0_to_7cm", i),
            "soil_moisture_7_28cm": _safe_get(daily_data, "soil_moisture_7_to_28cm", i),
        })

    return {
        "lat": lat,
        "lon": lon,
        "forecast_days": len(records),
        "daily": records,
    }


# ── Helpers ─────────────────────────────────────────────────────────────


def _safe_get(daily_data: dict, key: str, index: int):
    """Safely get a value from Open-Meteo daily arrays."""
    arr = daily_data.get(key, [])
    if index < len(arr):
        return arr[index]
    return None


def _sum_last_n(daily: list[dict], field: str, n: int) -> float:
    """Sum the last N days of a field."""
    subset = daily[-n:] if len(daily) >= n else daily
    return sum(row.get(field) or 0 for row in subset)


def _empty_indices() -> dict:
    return {
        "cumulative_rain_30d": 0,
        "cumulative_rain_60d": 0,
        "cumulative_rain_90d": 0,
        "gdd": 0,
        "gdd_base_temp": DEFAULT_GDD_BASE,
        "drought_days": 0,
        "max_consecutive_dry_days": 0,
        "excess_rain_events": 0,
        "heat_stress_days": 0,
        "cold_stress_days": 0,
        "frost_days": 0,
        "water_balance": 0,
        "water_balance_30d": 0,
    }
