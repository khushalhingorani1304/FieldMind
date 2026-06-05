"""
Market intelligence for Indian agricultural commodities.

Primary source: data.gov.in APMC mandi prices API.
Fallback: Hardcoded MSP and recent average prices from official gazette.
"""

from datetime import date, timedelta

import httpx

DATA_GOV_URL = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"

# data.gov.in requires an API key for higher rate limits, but works without
# one for low-volume requests.  Set DATA_GOV_API_KEY env var if available.

class MarketDataError(Exception):
    """Raised when market data fetching fails."""


# ════════════════════════════════════════════════════════════════════════
# MSP & FALLBACK PRICE DATABASE  (₹ per quintal, 2025-26 gazette)
# ════════════════════════════════════════════════════════════════════════

# {crop: {msp, avg_modal, typical_range: (min, max), season}}
MSP_DATABASE: dict[str, dict] = {
    "wheat": {
        "msp": 2275,
        "avg_modal": 2400,
        "range": (2100, 2800),
        "season": "rabi",
    },
    "rice": {
        "msp": 2300,
        "avg_modal": 2500,
        "range": (2200, 3200),
        "season": "kharif",
    },
    "maize": {
        "msp": 2090,
        "avg_modal": 2200,
        "range": (1800, 2600),
        "season": "kharif",
    },
    "cotton": {
        "msp": 7121,  # medium staple
        "avg_modal": 7400,
        "range": (6500, 8500),
        "season": "kharif",
    },
    "sugarcane": {
        "msp": 315,  # FRP per quintal
        "avg_modal": 350,
        "range": (300, 400),
        "season": "annual",
    },
    "mustard": {
        "msp": 5650,
        "avg_modal": 5800,
        "range": (5200, 6800),
        "season": "rabi",
    },
    "soybean": {
        "msp": 4892,
        "avg_modal": 5100,
        "range": (4500, 6000),
        "season": "kharif",
    },
    "groundnut": {
        "msp": 6377,
        "avg_modal": 6600,
        "range": (5800, 7800),
        "season": "kharif",
    },
    "bajra": {
        "msp": 2625,
        "avg_modal": 2700,
        "range": (2300, 3200),
        "season": "kharif",
    },
    "jowar": {
        "msp": 3371,
        "avg_modal": 3500,
        "range": (3000, 4200),
        "season": "kharif",
    },
    "chana": {
        "msp": 5440,
        "avg_modal": 5600,
        "range": (5000, 6500),
        "season": "rabi",
    },
    "tur": {
        "msp": 7550,
        "avg_modal": 7800,
        "range": (7000, 9500),
        "season": "kharif",
    },
    "urad": {
        "msp": 6950,
        "avg_modal": 7200,
        "range": (6500, 8500),
        "season": "kharif",
    },
    "moong": {
        "msp": 8682,
        "avg_modal": 8900,
        "range": (8000, 10500),
        "season": "kharif",
    },
    "potato": {
        "msp": 0,  # no MSP for potato
        "avg_modal": 1200,
        "range": (600, 2500),
        "season": "rabi",
    },
    "onion": {
        "msp": 0,
        "avg_modal": 1800,
        "range": (800, 4000),
        "season": "rabi",
    },
}

# ── Major mandis per state ──────────────────────────────────────────────

# {state: [{name, district, lat, lon}]}  (top 2-3 per state)
MAJOR_MANDIS: dict[str, list[dict]] = {
    "Punjab": [
        {"name": "Khanna Mandi", "district": "Ludhiana", "lat": 30.70, "lon": 76.22},
        {"name": "Amritsar Mandi", "district": "Amritsar", "lat": 31.63, "lon": 74.87},
    ],
    "Haryana": [
        {"name": "Karnal Mandi", "district": "Karnal", "lat": 29.69, "lon": 76.98},
        {"name": "Hisar Mandi", "district": "Hisar", "lat": 29.15, "lon": 75.72},
    ],
    "Uttar Pradesh": [
        {"name": "Lucknow Mandi", "district": "Lucknow", "lat": 26.85, "lon": 80.95},
        {"name": "Agra Mandi", "district": "Agra", "lat": 27.18, "lon": 78.02},
        {"name": "Varanasi Mandi", "district": "Varanasi", "lat": 25.32, "lon": 83.01},
    ],
    "Madhya Pradesh": [
        {"name": "Indore Mandi", "district": "Indore", "lat": 22.72, "lon": 75.86},
        {"name": "Bhopal Mandi", "district": "Bhopal", "lat": 23.26, "lon": 77.41},
    ],
    "Rajasthan": [
        {"name": "Jaipur Mandi", "district": "Jaipur", "lat": 26.91, "lon": 75.79},
        {"name": "Jodhpur Mandi", "district": "Jodhpur", "lat": 26.29, "lon": 73.02},
    ],
    "Maharashtra": [
        {"name": "Lasalgaon Mandi", "district": "Nashik", "lat": 20.15, "lon": 74.23},
        {"name": "Pune Mandi", "district": "Pune", "lat": 18.52, "lon": 73.86},
    ],
    "Gujarat": [
        {"name": "Rajkot Mandi", "district": "Rajkot", "lat": 22.30, "lon": 70.80},
        {"name": "Ahmedabad Mandi", "district": "Ahmedabad", "lat": 23.02, "lon": 72.57},
    ],
    "West Bengal": [
        {"name": "Kolkata Mandi", "district": "Kolkata", "lat": 22.57, "lon": 88.36},
        {"name": "Burdwan Mandi", "district": "Burdwan", "lat": 23.24, "lon": 87.86},
    ],
    "Bihar": [
        {"name": "Patna Mandi", "district": "Patna", "lat": 25.61, "lon": 85.14},
    ],
    "Karnataka": [
        {"name": "Bangalore APMC", "district": "Bangalore", "lat": 12.97, "lon": 77.59},
        {"name": "Hubli Mandi", "district": "Dharwad", "lat": 15.36, "lon": 75.12},
    ],
    "Andhra Pradesh": [
        {"name": "Guntur Mandi", "district": "Guntur", "lat": 16.31, "lon": 80.44},
        {"name": "Kurnool Mandi", "district": "Kurnool", "lat": 15.83, "lon": 78.04},
    ],
    "Tamil Nadu": [
        {"name": "Chennai Koyambedu", "district": "Chennai", "lat": 13.07, "lon": 80.19},
        {"name": "Coimbatore Mandi", "district": "Coimbatore", "lat": 11.00, "lon": 76.96},
    ],
    "Telangana": [
        {"name": "Hyderabad Mandi", "district": "Hyderabad", "lat": 17.38, "lon": 78.49},
    ],
    "Delhi": [
        {"name": "Azadpur Mandi", "district": "Delhi", "lat": 28.71, "lon": 77.18},
    ],
}

# Approximate state lookup from GPS
STATE_BOUNDS: list[tuple[float, float, float, float, str]] = [
    (29.5, 33.0, 73.8, 77.0, "Punjab"),
    (27.5, 31.0, 74.5, 77.5, "Haryana"),
    (23.5, 31.0, 77.0, 84.5, "Uttar Pradesh"),
    (21.0, 27.0, 74.0, 82.5, "Madhya Pradesh"),
    (23.0, 30.0, 69.5, 78.0, "Rajasthan"),
    (15.5, 22.0, 72.5, 80.5, "Maharashtra"),
    (20.0, 24.5, 68.0, 74.5, "Gujarat"),
    (21.5, 27.0, 85.5, 89.0, "West Bengal"),
    (24.0, 27.5, 83.0, 88.5, "Bihar"),
    (11.5, 18.5, 74.0, 78.5, "Karnataka"),
    (12.5, 19.5, 77.0, 84.5, "Andhra Pradesh"),
    (8.0, 13.5, 76.0, 80.5, "Tamil Nadu"),
    (15.5, 20.0, 77.0, 81.5, "Telangana"),
    (28.4, 28.9, 76.8, 77.4, "Delhi"),
]


def _lookup_state(lat: float, lon: float) -> str | None:
    for lat_min, lat_max, lon_min, lon_max, state in STATE_BOUNDS:
        if lat_min <= lat <= lat_max and lon_min <= lon <= lon_max:
            return state
    return None


# ════════════════════════════════════════════════════════════════════════
# 1.  FETCH MANDI PRICES
# ════════════════════════════════════════════════════════════════════════


async def fetch_mandi_prices(
    crop_type: str,
    state: str | None = None,
    lat: float | None = None,
    lon: float | None = None,
) -> dict:
    """
    Fetch current mandi prices for a crop.

    Tries data.gov.in API first; falls back to hardcoded MSP database.

    Returns:
        {
            "crop": str,
            "state": str | None,
            "modal_price_per_quintal": float,
            "min_price": float,
            "max_price": float,
            "msp": float,
            "price_trend": "rising" | "stable" | "falling",
            "above_msp": bool,
            "best_mandi": {"name": str, "price": float, "district": str},
            "source": "api" | "fallback",
        }
    """
    crop_key = crop_type.lower().strip()

    if state is None and lat is not None and lon is not None:
        state = _lookup_state(lat, lon)

    # Try live API first
    try:
        result = await _fetch_from_data_gov(crop_key, state)
        if result is not None:
            return result
    except Exception:
        pass

    # Fallback to hardcoded data
    return _fallback_prices(crop_key, state, lat, lon)


async def _fetch_from_data_gov(crop: str, state: str | None) -> dict | None:
    """Query data.gov.in for recent mandi prices."""
    # Map common crop names to API commodity names
    commodity_map = {
        "wheat": "Wheat",
        "rice": "Paddy(Dhan)(Common)",
        "maize": "Maize",
        "cotton": "Cotton",
        "sugarcane": "Sugarcane",
        "mustard": "Mustard",
        "soybean": "Soyabean",
        "groundnut": "Groundnut",
        "bajra": "Bajra(Pearl Millet)",
        "jowar": "Jowar(Sorghum)",
        "chana": "Gram(Chana)(Whole)",
        "tur": "Arhar (Tur/Red Gram)(Whole)",
        "potato": "Potato",
        "onion": "Onion",
    }

    commodity = commodity_map.get(crop)
    if commodity is None:
        return None

    params: dict = {
        "api-key": "579b464db66ec23bdd000001cdd3946e44ce4aad7209ff7b23ac571b",
        "format": "json",
        "filters[commodity]": commodity,
        "limit": 50,
        "sort[arrival_date]": "desc",
    }
    if state:
        params["filters[state]"] = state

    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.get(DATA_GOV_URL, params=params)

    if resp.status_code != 200:
        return None

    data = resp.json()
    records = data.get("records", [])
    if not records:
        return None

    # Parse prices
    modal_prices = []
    min_prices = []
    max_prices = []
    mandis: list[dict] = []

    for r in records:
        try:
            modal = float(r.get("modal_price", 0))
            mn = float(r.get("min_price", 0))
            mx = float(r.get("max_price", 0))
            if modal > 0:
                modal_prices.append(modal)
                min_prices.append(mn)
                max_prices.append(mx)
                mandis.append({
                    "name": f"{r.get('market', '')} Mandi",
                    "district": r.get("district", ""),
                    "price": modal,
                })
        except (ValueError, TypeError):
            continue

    if not modal_prices:
        return None

    avg_modal = sum(modal_prices) / len(modal_prices)
    avg_min = sum(min_prices) / len(min_prices)
    avg_max = sum(max_prices) / len(max_prices)

    # Best mandi = highest price
    best = max(mandis, key=lambda m: m["price"])

    # Price trend: compare first half vs second half of records
    msp_info = MSP_DATABASE.get(crop, {})
    msp = msp_info.get("msp", 0)
    trend = _compute_price_trend(modal_prices)

    return {
        "crop": crop,
        "state": state,
        "modal_price_per_quintal": round(avg_modal, 0),
        "min_price": round(avg_min, 0),
        "max_price": round(avg_max, 0),
        "msp": msp,
        "price_trend": trend,
        "above_msp": avg_modal > msp if msp > 0 else True,
        "best_mandi": best,
        "source": "api",
    }


def _fallback_prices(
    crop: str,
    state: str | None,
    lat: float | None,
    lon: float | None,
) -> dict:
    """Return hardcoded MSP/average prices when API is unavailable."""
    info = MSP_DATABASE.get(crop, {
        "msp": 0,
        "avg_modal": 0,
        "range": (0, 0),
        "season": "unknown",
    })

    best_mandi = _find_nearest_mandi(state, lat, lon)

    return {
        "crop": crop,
        "state": state,
        "modal_price_per_quintal": info["avg_modal"],
        "min_price": info["range"][0],
        "max_price": info["range"][1],
        "msp": info["msp"],
        "price_trend": "stable",
        "above_msp": info["avg_modal"] > info["msp"] if info["msp"] > 0 else True,
        "best_mandi": {
            "name": best_mandi["name"] if best_mandi else "Local Mandi",
            "district": best_mandi["district"] if best_mandi else "",
            "price": info["avg_modal"],
        },
        "source": "fallback",
    }


# ════════════════════════════════════════════════════════════════════════
# 2.  REVENUE ESTIMATION
# ════════════════════════════════════════════════════════════════════════


def estimate_revenue(
    yield_quintals_per_ha: float,
    market_data: dict,
    field_area_hectares: float = 1.0,
) -> dict:
    """
    Estimate gross revenue from yield and market price.

    Args:
        yield_quintals_per_ha: Expected yield in quintals per hectare.
        market_data: Output of fetch_mandi_prices().
        field_area_hectares: Field size (default 1 ha).

    Returns:
        {
            "yield_quintals_per_ha": float,
            "modal_price_per_quintal": float,
            "gross_revenue_per_hectare": float,
            "gross_revenue_total": float,
            "revenue_at_msp": float,
            "revenue_at_best_mandi": float,
            "comparison_to_msp": str,
            "msp_premium_pct": float,
        }
    """
    modal = market_data.get("modal_price_per_quintal", 0)
    msp = market_data.get("msp", 0)
    best_price = market_data.get("best_mandi", {}).get("price", modal)

    rev_per_ha = yield_quintals_per_ha * modal
    rev_total = rev_per_ha * field_area_hectares
    rev_at_msp = yield_quintals_per_ha * msp * field_area_hectares if msp > 0 else 0
    rev_at_best = yield_quintals_per_ha * best_price * field_area_hectares

    if msp > 0:
        premium_pct = ((modal - msp) / msp) * 100
        if premium_pct > 5:
            comparison = f"Market price is {premium_pct:.0f}% above MSP — sell at mandi"
        elif premium_pct < -5:
            comparison = f"Market price is {abs(premium_pct):.0f}% below MSP — sell at MSP procurement center"
        else:
            comparison = "Market price is near MSP — either option viable"
    else:
        premium_pct = 0.0
        comparison = "No MSP applicable for this crop"

    return {
        "yield_quintals_per_ha": round(yield_quintals_per_ha, 1),
        "modal_price_per_quintal": round(modal, 0),
        "gross_revenue_per_hectare": round(rev_per_ha, 0),
        "gross_revenue_total": round(rev_total, 0),
        "revenue_at_msp": round(rev_at_msp, 0),
        "revenue_at_best_mandi": round(rev_at_best, 0),
        "comparison_to_msp": comparison,
        "msp_premium_pct": round(premium_pct, 1),
    }


# ════════════════════════════════════════════════════════════════════════
# HELPERS
# ════════════════════════════════════════════════════════════════════════


def _compute_price_trend(prices: list[float]) -> str:
    """Determine trend from a list of prices (newest first)."""
    if len(prices) < 4:
        return "stable"

    mid = len(prices) // 2
    recent_avg = sum(prices[:mid]) / mid
    older_avg = sum(prices[mid:]) / (len(prices) - mid)

    pct_change = ((recent_avg - older_avg) / older_avg) * 100 if older_avg > 0 else 0

    if pct_change > 3:
        return "rising"
    elif pct_change < -3:
        return "falling"
    return "stable"


def _find_nearest_mandi(
    state: str | None,
    lat: float | None,
    lon: float | None,
) -> dict | None:
    """Find the nearest major mandi."""
    if state and state in MAJOR_MANDIS:
        mandis = MAJOR_MANDIS[state]
        if lat is not None and lon is not None:
            return min(
                mandis,
                key=lambda m: (m["lat"] - lat) ** 2 + (m["lon"] - lon) ** 2,
            )
        return mandis[0]

    # No state match — find globally nearest
    if lat is not None and lon is not None:
        all_mandis = [m for ms in MAJOR_MANDIS.values() for m in ms]
        if all_mandis:
            return min(
                all_mandis,
                key=lambda m: (m["lat"] - lat) ** 2 + (m["lon"] - lon) ** 2,
            )

    return None
