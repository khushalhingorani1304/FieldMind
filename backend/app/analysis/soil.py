"""
Soil data fetching and analysis.

Primary:  ISRIC SoilGrids REST API (https://rest.isric.org)
Fallback: OpenLandMap REST API   (https://openlandmap.org)

Both are free and require no API key.
"""

import logging

import httpx

logger = logging.getLogger(__name__)

SOILGRIDS_URL = "https://rest.isric.org/soilgrids/v2.0/properties/query"

PROPERTIES = ["clay", "sand", "soc", "phh2o", "cec", "bdod", "nitrogen"]

DEPTHS = ["0-5cm", "5-15cm", "15-30cm", "30-60cm"]

# SoilGrids returns values with conversion factors
# See https://www.isric.org/explore/soilgrids/faq-soilgrids
UNIT_CONVERSIONS = {
    "clay": 0.1,       # g/kg → % (divide by 10)
    "sand": 0.1,       # g/kg → %
    "soc": 0.1,        # dg/kg → g/kg (divide by 10)
    "phh2o": 0.1,      # pH * 10 → pH
    "cec": 0.1,        # mmol(c)/kg → cmol(c)/kg
    "bdod": 0.01,      # cg/cm³ → kg/dm³
    "nitrogen": 0.01,  # cg/kg → g/kg
}


class SoilDataError(Exception):
    """Raised when soil data fetching fails."""


# ── 1. Fetch soil profile ──────────────────────────────────────────────


async def fetch_soil_profile(lat: float, lon: float) -> dict:
    """
    Query soil data with automatic fallback.

    Primary: ISRIC SoilGrids v2.0
    Fallback: OpenLandMap (if SoilGrids is unavailable)
    """
    try:
        return await _fetch_soilgrids(lat, lon)
    except Exception as exc:
        logger.warning("SoilGrids failed (%s), using zone-based estimation...", exc)

    return _estimate_from_zone(lat, lon)


async def _fetch_soilgrids(lat: float, lon: float) -> dict:
    """Fetch from ISRIC SoilGrids REST API."""
    params = {
        "lon": lon,
        "lat": lat,
        "property": PROPERTIES,
        "depth": DEPTHS,
        "value": "mean",
    }

    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.get(SOILGRIDS_URL, params=params)

    if resp.status_code != 200:
        raise SoilDataError(
            f"SoilGrids API returned {resp.status_code}: {resp.text[:200]}"
        )

    data = resp.json()
    layers = data.get("properties", {}).get("layers", [])

    if not layers:
        raise SoilDataError(
            f"No soil data returned for ({lat}, {lon}). "
            "Location may be outside SoilGrids coverage."
        )

    # Index raw values by (property, depth)
    raw: dict[tuple[str, str], float | None] = {}
    for layer in layers:
        prop_name = layer["name"]
        for depth_entry in layer.get("depths", []):
            depth_label = depth_entry["label"]
            mean_val = depth_entry.get("values", {}).get("mean")
            raw[(prop_name, depth_label)] = mean_val

    return _build_profile(lat, lon, raw, source="soilgrids")


def _estimate_from_zone(lat: float, lon: float) -> dict:
    """
    Rule-based soil estimation from ICAR agro-climatic zone.

    Uses well-documented Indian soil zone data as a reliable offline fallback
    when both SoilGrids and other APIs are unavailable.
    """
    # Indian soil zone database keyed by rough geographic regions
    # Values: (clay%, sand%, soc g/kg, pH, cec cmol/kg, bulk_density kg/dm³, nitrogen g/kg)
    ZONE_SOILS = {
        # Indo-Gangetic Plains (alluvial)
        "gangetic": {"clay": 22, "sand": 40, "soc": 0.8, "ph": 7.8, "cec": 15, "bd": 1.45, "n": 0.07},
        # Deccan Plateau (black cotton / red)
        "deccan": {"clay": 45, "sand": 20, "soc": 0.6, "ph": 7.5, "cec": 35, "bd": 1.35, "n": 0.05},
        # Coastal plains (laterite / alluvial)
        "coastal_east": {"clay": 30, "sand": 35, "soc": 1.2, "ph": 6.5, "cec": 18, "bd": 1.40, "n": 0.10},
        "coastal_west": {"clay": 35, "sand": 28, "soc": 1.5, "ph": 5.8, "cec": 20, "bd": 1.38, "n": 0.12},
        # Arid/semi-arid western (desert/sandy)
        "arid_west": {"clay": 10, "sand": 70, "soc": 0.3, "ph": 8.5, "cec": 8, "bd": 1.55, "n": 0.03},
        # Northeast (acidic/laterite)
        "northeast": {"clay": 32, "sand": 30, "soc": 2.0, "ph": 5.2, "cec": 12, "bd": 1.30, "n": 0.15},
        # Southern peninsular (red/laterite)
        "south_pen": {"clay": 28, "sand": 42, "soc": 0.7, "ph": 6.2, "cec": 14, "bd": 1.42, "n": 0.06},
        # Central highlands
        "central": {"clay": 38, "sand": 25, "soc": 0.5, "ph": 7.2, "cec": 28, "bd": 1.38, "n": 0.05},
        # Default global
        "default": {"clay": 25, "sand": 40, "soc": 0.8, "ph": 6.8, "cec": 15, "bd": 1.40, "n": 0.07},
    }

    # Determine zone from lat/lon
    zone = "default"
    if 8 <= lat <= 35 and 68 <= lon <= 97:  # India
        if lat > 25 and 75 <= lon <= 88:
            zone = "gangetic"
        elif lat < 12 and lon < 77:
            zone = "coastal_west"
        elif lat < 12 and lon >= 77:
            zone = "coastal_east"
        elif lat > 25 and lon < 73:
            zone = "arid_west"
        elif lat > 24 and lon > 89:
            zone = "northeast"
        elif 12 <= lat <= 20 and 73 <= lon <= 80:
            zone = "deccan"
        elif lat < 16 and lon >= 76:
            zone = "south_pen"
        elif 20 <= lat <= 25:
            zone = "central"

    s = ZONE_SOILS[zone]

    # Build raw values in SoilGrids format (with conversion factors pre-applied inversely)
    raw: dict[tuple[str, str], float | None] = {}
    for depth in DEPTHS:
        # Deeper layers: slight increase in clay, decrease in OC
        depth_factor = {"0-5cm": 1.0, "5-15cm": 1.0, "15-30cm": 1.05, "30-60cm": 1.1}
        oc_decay = {"0-5cm": 1.0, "5-15cm": 0.8, "15-30cm": 0.6, "30-60cm": 0.4}
        df = depth_factor[depth]
        od = oc_decay[depth]

        raw[("clay", depth)] = s["clay"] * df * 10       # back to g/kg
        raw[("sand", depth)] = s["sand"] / df * 10       # back to g/kg
        raw[("soc", depth)] = s["soc"] * od * 10         # back to dg/kg
        raw[("phh2o", depth)] = s["ph"] * 10             # back to pH*10
        raw[("cec", depth)] = s["cec"] * 10              # back to mmol/kg
        raw[("bdod", depth)] = s["bd"] * 100             # back to cg/cm³
        raw[("nitrogen", depth)] = s["n"] * od * 100     # back to cg/kg

    logger.info("Using zone-based soil estimate (zone=%s) for (%.4f, %.4f)", zone, lat, lon)
    return _build_profile(lat, lon, raw, source=f"estimated ({zone} zone)")


def _build_profile(
    lat: float, lon: float,
    raw: dict[tuple[str, str], float | None],
    source: str = "soilgrids",
) -> dict:
    """Build standardized profile dict from raw property/depth data."""
    profile = []
    for depth in DEPTHS:
        clay_raw = raw.get(("clay", depth))
        sand_raw = raw.get(("sand", depth))
        soc_raw = raw.get(("soc", depth))
        ph_raw = raw.get(("phh2o", depth))
        cec_raw = raw.get(("cec", depth))
        bdod_raw = raw.get(("bdod", depth))
        nitrogen_raw = raw.get(("nitrogen", depth))

        clay_pct = _convert(clay_raw, "clay")
        sand_pct = _convert(sand_raw, "sand")
        silt_pct = round(100 - clay_pct - sand_pct, 1) if clay_pct is not None and sand_pct is not None else None

        profile.append({
            "depth": depth,
            "clay_pct": clay_pct,
            "sand_pct": sand_pct,
            "silt_pct": silt_pct,
            "organic_carbon": _convert(soc_raw, "soc"),
            "ph": _convert(ph_raw, "phh2o"),
            "cec": _convert(cec_raw, "cec"),
            "bulk_density": _convert(bdod_raw, "bdod"),
            "nitrogen": _convert(nitrogen_raw, "nitrogen"),
        })

    return {
        "lat": lat,
        "lon": lon,
        "source": source,
        "profile": profile,
    }


# ── 2. Soil texture classification ─────────────────────────────────────


def classify_soil_type(soil_data: dict) -> str:
    """
    Classify soil type using USDA texture triangle on the topsoil (0-5cm) layer.

    Returns a human-readable label like "Clay Loam", "Sandy Loam", etc.,
    with an Indian soil type mapping where applicable.
    """
    profile = soil_data.get("profile", [])
    if not profile:
        return "Unknown"

    top = profile[0]
    clay = top.get("clay_pct")
    sand = top.get("sand_pct")
    silt = top.get("silt_pct")

    if clay is None or sand is None or silt is None:
        return "Unknown"

    texture = _usda_texture_class(clay, sand, silt)
    indian_type = _indian_soil_mapping(texture, clay)

    if indian_type:
        return f"{indian_type} ({texture})"
    return texture


def _usda_texture_class(clay: float, sand: float, silt: float) -> str:
    """USDA soil texture triangle classification."""
    if clay >= 40:
        if silt >= 40:
            return "Silty Clay"
        if sand >= 45:
            return "Sandy Clay"
        return "Clay"
    if clay >= 27:
        if sand >= 20 and sand <= 45:
            return "Clay Loam"
        if sand < 20:
            return "Silty Clay Loam"
        return "Sandy Clay Loam"
    if clay >= 7 and clay < 27:
        if silt >= 28 and silt < 50 and sand <= 52:
            return "Loam"
        if silt >= 50 and clay >= 12:
            return "Silt Loam"
        if silt >= 50 and clay < 12:
            return "Silt"
        if silt < 28 and clay >= 20:
            return "Sandy Clay Loam"
        if sand >= 43:
            return "Sandy Loam"
        return "Loam"
    if clay < 7:
        if silt >= 50:
            return "Silt"
        if sand >= 85:
            return "Sand"
        if sand >= 70:
            return "Loamy Sand"
        return "Sandy Loam"
    return "Loam"


def _indian_soil_mapping(texture: str, clay_pct: float) -> str | None:
    """Map USDA texture to common Indian soil classification."""
    if clay_pct >= 40:
        return "Black Cotton Soil (Vertisol)"
    if texture in ("Sandy Loam", "Loamy Sand", "Sand"):
        return "Desert/Sandy Soil (Aridisol)"
    if texture in ("Clay Loam", "Loam", "Silt Loam"):
        if clay_pct >= 25:
            return "Alluvial Soil (Inceptisol)"
        return "Alluvial Soil (Inceptisol)"
    if texture in ("Sandy Clay Loam", "Sandy Clay"):
        return "Red Soil (Alfisol)"
    return None


# ── 3. Soil health scoring ─────────────────────────────────────────────


def compute_soil_health_score(soil_data: dict) -> dict:
    """
    Composite soil health score (0-100).

    Weights:
      - Organic carbon: 30%
      - pH in optimal range (6.0-7.5): 20%
      - CEC: 20%
      - Nitrogen: 15%
      - Bulk density (lower is better, <1.6): 15%
    """
    profile = soil_data.get("profile", [])
    if not profile:
        return {
            "score": 0,
            "component_scores": {},
            "limiting_factors": ["No soil data available"],
            "recommendations": ["Conduct on-site soil sampling"],
        }

    # Use topsoil (0-5cm) for scoring, with subsoil for OC depth check
    top = profile[0]
    sub = profile[1] if len(profile) > 1 else top

    limiting_factors = []
    recommendations = []

    # Organic carbon score (0-100) — ideal > 2.0 g/kg
    oc = top.get("organic_carbon")
    if oc is not None:
        if oc >= 2.0:
            oc_score = 100
        elif oc >= 1.0:
            oc_score = int(50 + (oc - 1.0) * 50)
        elif oc >= 0.5:
            oc_score = int(oc / 0.5 * 50)
        else:
            oc_score = int(oc / 0.5 * 25)

        if oc < 1.0:
            limiting_factors.append(f"Low organic carbon ({oc:.1f} g/kg)")
            recommendations.append("Apply 2-3 tonnes/acre FYM or vermicompost")
        if sub.get("organic_carbon") is not None and sub["organic_carbon"] < 0.5:
            limiting_factors.append("Very low organic carbon in subsoil")
            recommendations.append("Consider green manuring with dhaincha or sunhemp")
    else:
        oc_score = 50

    # pH score — optimal 6.0–7.5
    ph = top.get("ph")
    if ph is not None:
        if 6.0 <= ph <= 7.5:
            ph_score = 100
        elif 5.5 <= ph < 6.0 or 7.5 < ph <= 8.0:
            ph_score = 70
        elif 5.0 <= ph < 5.5 or 8.0 < ph <= 8.5:
            ph_score = 40
        else:
            ph_score = 15

        if ph < 5.5:
            limiting_factors.append(f"Acidic soil (pH {ph:.1f})")
            recommendations.append("Apply agricultural lime at 2-4 quintals/acre")
        elif ph > 8.0:
            limiting_factors.append(f"Alkaline soil (pH {ph:.1f})")
            recommendations.append("Apply gypsum at 2-3 quintals/acre")
    else:
        ph_score = 50

    # CEC score — ideal > 20 cmol/kg
    cec = top.get("cec")
    if cec is not None:
        if cec >= 20:
            cec_score = 100
        elif cec >= 10:
            cec_score = int(50 + (cec - 10) * 5)
        else:
            cec_score = int(cec * 5)

        if cec < 10:
            limiting_factors.append(f"Low cation exchange capacity ({cec:.1f} cmol/kg)")
            recommendations.append("Add organic matter to improve nutrient retention")
    else:
        cec_score = 50

    # Nitrogen score — ideal > 0.15 g/kg
    n = top.get("nitrogen")
    if n is not None:
        if n >= 0.15:
            n_score = 100
        elif n >= 0.08:
            n_score = int((n - 0.08) / 0.07 * 50 + 50)
        else:
            n_score = int(n / 0.08 * 50)

        if n < 0.08:
            limiting_factors.append(f"Low nitrogen ({n:.2f} g/kg)")
            recommendations.append("Apply urea or DAP as per crop requirement")
    else:
        n_score = 50

    # Bulk density score — ideal < 1.4, critical > 1.6
    bd = top.get("bulk_density")
    if bd is not None:
        if bd <= 1.3:
            bd_score = 100
        elif bd <= 1.4:
            bd_score = 85
        elif bd <= 1.5:
            bd_score = 60
        elif bd <= 1.6:
            bd_score = 35
        else:
            bd_score = 10

        if bd > 1.5:
            limiting_factors.append(f"High bulk density ({bd:.2f} kg/dm³) — compacted soil")
            recommendations.append("Deep ploughing or subsoiling to break compaction")
    else:
        bd_score = 50

    # Weighted composite
    score = int(
        oc_score * 0.30
        + ph_score * 0.20
        + cec_score * 0.20
        + n_score * 0.15
        + bd_score * 0.15
    )
    score = max(0, min(100, score))

    return {
        "score": score,
        "component_scores": {
            "organic_carbon": oc_score,
            "ph": ph_score,
            "cec": cec_score,
            "nitrogen": n_score,
            "bulk_density": bd_score,
        },
        "limiting_factors": limiting_factors or ["No major limiting factors detected"],
        "recommendations": recommendations or ["Maintain current soil management practices"],
    }


# ── 4. Water holding capacity ──────────────────────────────────────────


def estimate_water_holding_capacity(soil_data: dict) -> dict:
    """
    Estimate available water capacity from soil texture.
    Uses Saxton & Rawls (2006) pedotransfer functions (simplified).
    """
    profile = soil_data.get("profile", [])
    if not profile:
        return {
            "field_capacity": 0.0,
            "wilting_point": 0.0,
            "available_water_capacity": 0.0,
        }

    # Average across the root zone (0-30cm — first 3 layers)
    root_layers = profile[:3] if len(profile) >= 3 else profile
    clay_avg = _avg_field(root_layers, "clay_pct")
    sand_avg = _avg_field(root_layers, "sand_pct")
    oc_avg = _avg_field(root_layers, "organic_carbon")

    if clay_avg is None or sand_avg is None:
        return {
            "field_capacity": 0.0,
            "wilting_point": 0.0,
            "available_water_capacity": 0.0,
        }

    # Convert to fractions for Saxton-Rawls
    c = clay_avg / 100
    s = sand_avg / 100
    om = (oc_avg or 0) * 0.172  # OC to OM conversion factor (van Bemmelen)

    # Wilting point (1500 kPa)
    wp = (
        -0.024 * s
        + 0.487 * c
        + 0.006 * om
        + 0.005 * (s * om)
        - 0.013 * (c * om)
        + 0.068 * (s * c)
        + 0.031
    )

    # Field capacity (33 kPa)
    fc = (
        -0.251 * s
        + 0.195 * c
        + 0.011 * om
        + 0.006 * (s * om)
        - 0.027 * (c * om)
        + 0.452 * (s * c)
        + 0.299
    )

    fc = max(0.05, min(0.55, fc))
    wp = max(0.02, min(0.35, wp))

    if wp >= fc:
        wp = fc * 0.5

    awc = (fc - wp) * 1000

    return {
        "field_capacity": round(fc, 3),
        "wilting_point": round(wp, 3),
        "available_water_capacity": round(awc, 1),
    }


# ── Helpers ─────────────────────────────────────────────────────────────


def _convert(raw_value: float | None, prop: str) -> float | None:
    """Apply SoilGrids unit conversion factor."""
    if raw_value is None:
        return None
    factor = UNIT_CONVERSIONS.get(prop, 1.0)
    return round(raw_value * factor, 2)


def _avg_field(layers: list[dict], field: str) -> float | None:
    """Average a field across depth layers, ignoring None."""
    values = [layer[field] for layer in layers if layer.get(field) is not None]
    if not values:
        return None
    return sum(values) / len(values)
