"""
Crop calendar and phenological knowledge base for Indian agriculture.

Covers 8 major crops across ICAR's 15 agro-climatic zones.
All data derived from ICAR Crop Production handbooks and state
agricultural university extension bulletins.
"""

from datetime import date, datetime, timedelta
from typing import Any

# ════════════════════════════════════════════════════════════════════════
# 1.  ICAR AGRO-CLIMATIC ZONE LOOKUP
# ════════════════════════════════════════════════════════════════════════

# Simplified bounding-box mapping of India's 15 ICAR zones.
# Each entry: (lat_min, lat_max, lon_min, lon_max, zone_id, zone_name)

AGRO_CLIMATIC_ZONES: list[tuple[float, float, float, float, str, str]] = [
    (33.0, 37.0, 73.0, 80.0, "WH", "Western Himalayan"),
    (26.0, 33.0, 77.0, 89.0, "EH", "Eastern Himalayan"),
    (28.0, 32.0, 73.0, 77.5, "UGP", "Upper Gangetic Plain"),
    (24.0, 28.0, 79.0, 88.0, "MGP", "Middle Gangetic Plain"),
    (22.0, 27.0, 83.0, 88.5, "LGP", "Lower Gangetic Plain"),
    (26.0, 30.0, 68.0, 73.0, "TPA", "Trans-Gangetic Plain"),
    (20.0, 25.5, 72.0, 79.0, "WPH", "Western Plateau & Hills"),
    (17.0, 23.0, 72.0, 76.0, "CPH", "Central Plateau & Hills"),
    (20.0, 26.0, 79.0, 86.0, "EPH", "Eastern Plateau & Hills"),
    (15.0, 20.0, 73.0, 80.5, "WC", "Western Coastal"),
    (8.0, 15.0, 74.5, 80.5, "EC", "Eastern Coastal"),
    (12.0, 20.0, 79.0, 85.0, "ECG", "East Coast & Ghats"),
    (20.0, 28.5, 68.0, 73.0, "GJ", "Gujarat Plains & Hills"),
    (15.0, 20.0, 72.5, 76.0, "WGH", "Western Ghats & Hills"),
    (8.0, 13.0, 76.0, 80.5, "IS", "Islands & Southern"),
]

DEFAULT_ZONE = ("UGP", "Upper Gangetic Plain")


def lookup_agro_climatic_zone(lat: float, lon: float) -> dict:
    """Return the best-matching ICAR agro-climatic zone for a GPS point."""
    best = None
    best_dist = float("inf")

    for lat_min, lat_max, lon_min, lon_max, zid, zname in AGRO_CLIMATIC_ZONES:
        if lat_min <= lat <= lat_max and lon_min <= lon <= lon_max:
            # Pick the zone whose centroid is closest
            clat = (lat_min + lat_max) / 2
            clon = (lon_min + lon_max) / 2
            dist = (lat - clat) ** 2 + (lon - clon) ** 2
            if dist < best_dist:
                best_dist = dist
                best = (zid, zname)

    if best is None:
        best = DEFAULT_ZONE

    return {"zone_id": best[0], "zone_name": best[1]}


# ════════════════════════════════════════════════════════════════════════
# 2.  CROP KNOWLEDGE BASE
# ════════════════════════════════════════════════════════════════════════

# Growth stage schema:
#   (stage_name, duration_days, ndvi_template, optimal_temp_range,
#    water_req_mm, pests_diseases)
#
# ndvi_template is the expected NDVI at the *end* of that stage.

StageSpec = dict[str, Any]

# ── Wheat ───────────────────────────────────────────────────────────────

_WHEAT_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 15,
        "ndvi": 0.15,
        "temp_range": (10, 25),
        "water_mm": 30,
        "pests": [],
    },
    {
        "stage": "tillering",
        "duration_days": 30,
        "ndvi": 0.40,
        "temp_range": (12, 22),
        "water_mm": 60,
        "pests": [
            {
                "name": "Yellow Rust (Puccinia striiformis)",
                "trigger": {"temp_min": 10, "temp_max": 15, "humidity_min": 80},
                "prevention": "Apply propiconazole 25EC at first symptoms; use resistant varieties (HD-3226)",
            },
            {
                "name": "Aphids (Sitobion avenae)",
                "trigger": {"temp_min": 15, "temp_max": 25, "humidity_min": 60},
                "prevention": "Spray imidacloprid 17.8SL @ 100ml/acre",
            },
        ],
    },
    {
        "stage": "stem_elongation",
        "duration_days": 20,
        "ndvi": 0.60,
        "temp_range": (12, 24),
        "water_mm": 50,
        "pests": [],
    },
    {
        "stage": "flowering",
        "duration_days": 15,
        "ndvi": 0.70,
        "temp_range": (14, 26),
        "water_mm": 40,
        "pests": [
            {
                "name": "Karnal Bunt (Tilletia indica)",
                "trigger": {"temp_min": 18, "temp_max": 24, "humidity_min": 70},
                "prevention": "Seed treatment with carboxin; avoid late sowing",
            },
        ],
    },
    {
        "stage": "grain_filling",
        "duration_days": 25,
        "ndvi": 0.55,
        "temp_range": (15, 30),
        "water_mm": 50,
        "pests": [],
    },
    {
        "stage": "maturity",
        "duration_days": 15,
        "ndvi": 0.30,
        "temp_range": (18, 35),
        "water_mm": 0,
        "pests": [],
    },
]

# ── Rice ────────────────────────────────────────────────────────────────

_RICE_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 15,
        "ndvi": 0.15,
        "temp_range": (20, 35),
        "water_mm": 50,
        "pests": [],
    },
    {
        "stage": "vegetative",
        "duration_days": 40,
        "ndvi": 0.55,
        "temp_range": (22, 32),
        "water_mm": 200,
        "pests": [
            {
                "name": "Rice Blast (Magnaporthe oryzae)",
                "trigger": {"temp_min": 25, "temp_max": 30, "humidity_min": 90},
                "prevention": "Apply tricyclazole 75WP @ 120g/acre; avoid excess nitrogen",
            },
            {
                "name": "Brown Plant Hopper",
                "trigger": {"temp_min": 25, "temp_max": 30, "humidity_min": 85},
                "prevention": "Drain fields periodically; apply buprofezin 25SC",
            },
        ],
    },
    {
        "stage": "flowering",
        "duration_days": 20,
        "ndvi": 0.70,
        "temp_range": (24, 30),
        "water_mm": 100,
        "pests": [
            {
                "name": "Sheath Blight (Rhizoctonia solani)",
                "trigger": {"temp_min": 28, "temp_max": 34, "humidity_min": 80},
                "prevention": "Spray hexaconazole 5EC; maintain proper spacing",
            },
        ],
    },
    {
        "stage": "grain_filling",
        "duration_days": 25,
        "ndvi": 0.55,
        "temp_range": (22, 30),
        "water_mm": 80,
        "pests": [],
    },
    {
        "stage": "maturity",
        "duration_days": 20,
        "ndvi": 0.30,
        "temp_range": (20, 32),
        "water_mm": 0,
        "pests": [],
    },
]

# ── Sugarcane ───────────────────────────────────────────────────────────

_SUGARCANE_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 30,
        "ndvi": 0.15,
        "temp_range": (20, 35),
        "water_mm": 60,
        "pests": [
            {
                "name": "Shoot Borer (Chilo infuscatellus)",
                "trigger": {"temp_min": 25, "temp_max": 35, "humidity_min": 70},
                "prevention": "Apply carbofuran 3G in leaf whorl; remove dead hearts",
            },
        ],
    },
    {
        "stage": "tillering",
        "duration_days": 60,
        "ndvi": 0.45,
        "temp_range": (25, 35),
        "water_mm": 200,
        "pests": [],
    },
    {
        "stage": "grand_growth",
        "duration_days": 120,
        "ndvi": 0.70,
        "temp_range": (28, 38),
        "water_mm": 600,
        "pests": [
            {
                "name": "Red Rot (Colletotrichum falcatum)",
                "trigger": {"temp_min": 25, "temp_max": 30, "humidity_min": 85, "waterlogged": True},
                "prevention": "Use disease-free setts; treat with carbendazim; ensure drainage",
            },
            {
                "name": "Top Borer (Scirpophaga excerptalis)",
                "trigger": {"temp_min": 25, "temp_max": 32, "humidity_min": 75},
                "prevention": "Release Trichogramma parasitoids; remove affected tops",
            },
        ],
    },
    {
        "stage": "maturity",
        "duration_days": 90,
        "ndvi": 0.50,
        "temp_range": (15, 30),
        "water_mm": 100,
        "pests": [],
    },
]

# ── Cotton ──────────────────────────────────────────────────────────────

_COTTON_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 15,
        "ndvi": 0.15,
        "temp_range": (20, 30),
        "water_mm": 30,
        "pests": [],
    },
    {
        "stage": "vegetative",
        "duration_days": 45,
        "ndvi": 0.50,
        "temp_range": (22, 35),
        "water_mm": 120,
        "pests": [
            {
                "name": "Jassids / Whitefly",
                "trigger": {"temp_min": 25, "temp_max": 35, "humidity_min": 60},
                "prevention": "Spray neem oil 1500ppm; install yellow sticky traps",
            },
        ],
    },
    {
        "stage": "flowering",
        "duration_days": 35,
        "ndvi": 0.65,
        "temp_range": (25, 35),
        "water_mm": 150,
        "pests": [
            {
                "name": "American Bollworm (Helicoverpa armigera)",
                "trigger": {"temp_min": 25, "temp_max": 38, "humidity_min": 50},
                "prevention": "Install pheromone traps; spray HaNPV; use Bt cotton varieties",
            },
            {
                "name": "Pink Bollworm (Pectinophora gossypiella)",
                "trigger": {"temp_min": 25, "temp_max": 35, "humidity_min": 60},
                "prevention": "Timely picking; destroy crop residues; pheromone traps",
            },
        ],
    },
    {
        "stage": "boll_development",
        "duration_days": 40,
        "ndvi": 0.50,
        "temp_range": (22, 32),
        "water_mm": 100,
        "pests": [],
    },
    {
        "stage": "maturity",
        "duration_days": 25,
        "ndvi": 0.30,
        "temp_range": (20, 30),
        "water_mm": 0,
        "pests": [],
    },
]

# ── Mustard ─────────────────────────────────────────────────────────────

_MUSTARD_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 10,
        "ndvi": 0.15,
        "temp_range": (10, 25),
        "water_mm": 20,
        "pests": [],
    },
    {
        "stage": "vegetative",
        "duration_days": 35,
        "ndvi": 0.50,
        "temp_range": (12, 25),
        "water_mm": 40,
        "pests": [
            {
                "name": "Mustard Aphid (Lipaphis erysimi)",
                "trigger": {"temp_min": 12, "temp_max": 22, "humidity_min": 65},
                "prevention": "Spray dimethoate 30EC @ 250ml/acre at ETL (50 aphids/plant)",
            },
        ],
    },
    {
        "stage": "flowering",
        "duration_days": 20,
        "ndvi": 0.60,
        "temp_range": (15, 25),
        "water_mm": 40,
        "pests": [
            {
                "name": "White Rust (Albugo candida)",
                "trigger": {"temp_min": 10, "temp_max": 20, "humidity_min": 80},
                "prevention": "Spray mancozeb 75WP @ 600g/acre",
            },
        ],
    },
    {
        "stage": "pod_filling",
        "duration_days": 25,
        "ndvi": 0.45,
        "temp_range": (15, 28),
        "water_mm": 30,
        "pests": [],
    },
    {
        "stage": "maturity",
        "duration_days": 15,
        "ndvi": 0.20,
        "temp_range": (18, 32),
        "water_mm": 0,
        "pests": [],
    },
]

# ── Maize ───────────────────────────────────────────────────────────────

_MAIZE_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 12,
        "ndvi": 0.15,
        "temp_range": (18, 32),
        "water_mm": 30,
        "pests": [],
    },
    {
        "stage": "vegetative",
        "duration_days": 40,
        "ndvi": 0.55,
        "temp_range": (20, 32),
        "water_mm": 120,
        "pests": [
            {
                "name": "Fall Armyworm (Spodoptera frugiperda)",
                "trigger": {"temp_min": 22, "temp_max": 32, "humidity_min": 60},
                "prevention": "Apply emamectin benzoate 5SG @ 80g/acre; release Trichogramma",
            },
            {
                "name": "Stem Borer (Chilo partellus)",
                "trigger": {"temp_min": 25, "temp_max": 35, "humidity_min": 65},
                "prevention": "Apply carbofuran 3G in leaf whorl at 20 DAS",
            },
        ],
    },
    {
        "stage": "tasseling_silking",
        "duration_days": 15,
        "ndvi": 0.70,
        "temp_range": (22, 30),
        "water_mm": 60,
        "pests": [],
    },
    {
        "stage": "grain_filling",
        "duration_days": 30,
        "ndvi": 0.55,
        "temp_range": (20, 30),
        "water_mm": 80,
        "pests": [
            {
                "name": "Turcicum Leaf Blight",
                "trigger": {"temp_min": 20, "temp_max": 28, "humidity_min": 85},
                "prevention": "Spray mancozeb 75WP; use resistant hybrids",
            },
        ],
    },
    {
        "stage": "maturity",
        "duration_days": 15,
        "ndvi": 0.30,
        "temp_range": (18, 32),
        "water_mm": 0,
        "pests": [],
    },
]

# ── Groundnut ───────────────────────────────────────────────────────────

_GROUNDNUT_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 12,
        "ndvi": 0.15,
        "temp_range": (22, 32),
        "water_mm": 30,
        "pests": [],
    },
    {
        "stage": "vegetative",
        "duration_days": 30,
        "ndvi": 0.45,
        "temp_range": (25, 35),
        "water_mm": 80,
        "pests": [
            {
                "name": "Tikka Disease (Cercospora arachidicola)",
                "trigger": {"temp_min": 25, "temp_max": 30, "humidity_min": 80},
                "prevention": "Spray mancozeb 75WP @ 500g/acre at 30 DAS",
            },
        ],
    },
    {
        "stage": "flowering_pegging",
        "duration_days": 25,
        "ndvi": 0.60,
        "temp_range": (24, 33),
        "water_mm": 70,
        "pests": [
            {
                "name": "Collar Rot (Aspergillus niger)",
                "trigger": {"temp_min": 28, "temp_max": 35, "humidity_min": 85},
                "prevention": "Seed treatment with thiram + carbendazim (2:1)",
            },
        ],
    },
    {
        "stage": "pod_development",
        "duration_days": 30,
        "ndvi": 0.50,
        "temp_range": (22, 32),
        "water_mm": 80,
        "pests": [],
    },
    {
        "stage": "maturity",
        "duration_days": 15,
        "ndvi": 0.25,
        "temp_range": (20, 30),
        "water_mm": 0,
        "pests": [
            {
                "name": "Aflatoxin (Aspergillus flavus)",
                "trigger": {"temp_min": 28, "temp_max": 38, "humidity_min": 80},
                "prevention": "Harvest on time; dry pods to <8% moisture quickly",
            },
        ],
    },
]

# ── Soybean ─────────────────────────────────────────────────────────────

_SOYBEAN_STAGES: list[StageSpec] = [
    {
        "stage": "germination",
        "duration_days": 10,
        "ndvi": 0.15,
        "temp_range": (20, 30),
        "water_mm": 25,
        "pests": [],
    },
    {
        "stage": "vegetative",
        "duration_days": 35,
        "ndvi": 0.50,
        "temp_range": (22, 32),
        "water_mm": 100,
        "pests": [
            {
                "name": "Girdle Beetle (Obereopsis brevis)",
                "trigger": {"temp_min": 25, "temp_max": 32, "humidity_min": 70},
                "prevention": "Spray triazophos 40EC @ 400ml/acre",
            },
        ],
    },
    {
        "stage": "flowering",
        "duration_days": 20,
        "ndvi": 0.65,
        "temp_range": (22, 30),
        "water_mm": 60,
        "pests": [
            {
                "name": "Spodoptera (Tobacco Caterpillar)",
                "trigger": {"temp_min": 25, "temp_max": 35, "humidity_min": 65},
                "prevention": "Install pheromone traps; spray SNPV @ 250 LE/acre",
            },
        ],
    },
    {
        "stage": "pod_filling",
        "duration_days": 25,
        "ndvi": 0.50,
        "temp_range": (22, 30),
        "water_mm": 60,
        "pests": [
            {
                "name": "Anthracnose (Colletotrichum truncatum)",
                "trigger": {"temp_min": 24, "temp_max": 30, "humidity_min": 85},
                "prevention": "Seed treatment with thiram; crop rotation",
            },
        ],
    },
    {
        "stage": "maturity",
        "duration_days": 15,
        "ndvi": 0.25,
        "temp_range": (20, 32),
        "water_mm": 0,
        "pests": [],
    },
]

# ── Master crop registry ────────────────────────────────────────────────

# Sowing windows per season. Zones not listed use the default.
# Format: {crop: {season, default_sow, default_harvest, stages, zone_overrides}}

CropInfo = dict[str, Any]

CROP_DATABASE: dict[str, CropInfo] = {
    "wheat": {
        "season": "rabi",
        "default_sow": (11, 1),   # Nov 1
        "default_harvest": (4, 15),  # Apr 15
        "stages": _WHEAT_STAGES,
        "zone_overrides": {
            "UGP": {"sow": (11, 1), "harvest": (4, 10)},
            "TPA": {"sow": (10, 25), "harvest": (4, 5)},
            "MGP": {"sow": (11, 10), "harvest": (4, 15)},
            "WH": {"sow": (10, 15), "harvest": (5, 1)},
            "CPH": {"sow": (11, 15), "harvest": (3, 25)},
        },
    },
    "rice": {
        "season": "kharif",
        "default_sow": (6, 15),
        "default_harvest": (11, 15),
        "stages": _RICE_STAGES,
        "zone_overrides": {
            "LGP": {"sow": (6, 1), "harvest": (11, 10)},
            "MGP": {"sow": (6, 15), "harvest": (11, 20)},
            "EH": {"sow": (6, 1), "harvest": (11, 1)},
            "ECG": {"sow": (6, 15), "harvest": (11, 30)},
            "WC": {"sow": (6, 1), "harvest": (10, 30)},
        },
    },
    "sugarcane": {
        "season": "annual",
        "default_sow": (2, 1),
        "default_harvest": (1, 15),  # next year
        "stages": _SUGARCANE_STAGES,
        "zone_overrides": {
            "UGP": {"sow": (2, 15), "harvest": (1, 30)},
            "WPH": {"sow": (1, 15), "harvest": (12, 15)},
        },
    },
    "cotton": {
        "season": "kharif",
        "default_sow": (5, 1),
        "default_harvest": (11, 30),
        "stages": _COTTON_STAGES,
        "zone_overrides": {
            "GJ": {"sow": (5, 15), "harvest": (12, 15)},
            "WPH": {"sow": (6, 1), "harvest": (12, 30)},
            "TPA": {"sow": (4, 15), "harvest": (11, 15)},
        },
    },
    "mustard": {
        "season": "rabi",
        "default_sow": (10, 10),
        "default_harvest": (2, 28),
        "stages": _MUSTARD_STAGES,
        "zone_overrides": {
            "UGP": {"sow": (10, 5), "harvest": (2, 25)},
            "TPA": {"sow": (10, 1), "harvest": (2, 20)},
        },
    },
    "maize": {
        "season": "kharif",
        "default_sow": (6, 15),
        "default_harvest": (10, 15),
        "stages": _MAIZE_STAGES,
        "zone_overrides": {
            "EPH": {"sow": (6, 10), "harvest": (10, 10)},
            "WPH": {"sow": (6, 20), "harvest": (10, 20)},
            "EH": {"sow": (4, 1), "harvest": (8, 15)},  # spring maize
        },
    },
    "groundnut": {
        "season": "kharif",
        "default_sow": (6, 15),
        "default_harvest": (10, 30),
        "stages": _GROUNDNUT_STAGES,
        "zone_overrides": {
            "GJ": {"sow": (6, 15), "harvest": (10, 30)},
            "ECG": {"sow": (7, 1), "harvest": (11, 15)},
        },
    },
    "soybean": {
        "season": "kharif",
        "default_sow": (6, 20),
        "default_harvest": (10, 20),
        "stages": _SOYBEAN_STAGES,
        "zone_overrides": {
            "WPH": {"sow": (6, 15), "harvest": (10, 15)},
            "CPH": {"sow": (6, 20), "harvest": (10, 20)},
        },
    },
}


# ════════════════════════════════════════════════════════════════════════
# 3.  PUBLIC API
# ════════════════════════════════════════════════════════════════════════


def get_crop_calendar(lat: float, lon: float, crop_type: str) -> dict:
    """
    Full crop calendar with phenology for a location and crop.

    Returns:
        {
            "crop": str,
            "season": str,
            "zone": {"zone_id": str, "zone_name": str},
            "sowing_window": {"start": "MM-DD", "end": "MM-DD"},
            "harvest_window": {"start": "MM-DD", "end": "MM-DD"},
            "total_duration_days": int,
            "total_water_req_mm": int,
            "stages": [
                {
                    "stage": str,
                    "duration_days": int,
                    "ndvi_expected": float,
                    "temp_range": [float, float],
                    "water_mm": int,
                    "pests": [...]
                },
                ...
            ],
        }
    """
    crop_key = crop_type.lower().strip()
    crop_info = CROP_DATABASE.get(crop_key)
    if crop_info is None:
        return {
            "crop": crop_type,
            "season": "unknown",
            "zone": lookup_agro_climatic_zone(lat, lon),
            "sowing_window": None,
            "harvest_window": None,
            "total_duration_days": 0,
            "total_water_req_mm": 0,
            "stages": [],
            "error": f"Crop '{crop_type}' not in knowledge base",
        }

    zone = lookup_agro_climatic_zone(lat, lon)
    zone_id = zone["zone_id"]

    overrides = crop_info.get("zone_overrides", {}).get(zone_id, {})
    sow = overrides.get("sow", crop_info["default_sow"])
    harv = overrides.get("harvest", crop_info["default_harvest"])

    stages = crop_info["stages"]
    total_days = sum(s["duration_days"] for s in stages)
    total_water = sum(s["water_mm"] for s in stages)

    # Sowing window: ±10 days around the nominal date
    sow_start = _md_offset(sow, -10)
    sow_end = _md_offset(sow, 20)
    harv_start = _md_offset(harv, -10)
    harv_end = _md_offset(harv, 15)

    return {
        "crop": crop_key,
        "season": crop_info["season"],
        "zone": zone,
        "sowing_window": {"start": _fmt_md(sow_start), "end": _fmt_md(sow_end)},
        "harvest_window": {"start": _fmt_md(harv_start), "end": _fmt_md(harv_end)},
        "total_duration_days": total_days,
        "total_water_req_mm": total_water,
        "stages": [
            {
                "stage": s["stage"],
                "duration_days": s["duration_days"],
                "ndvi_expected": s["ndvi"],
                "temp_range": list(s["temp_range"]),
                "water_mm": s["water_mm"],
                "pests": s["pests"],
            }
            for s in stages
        ],
    }


def match_growth_stage(
    crop_calendar: dict,
    current_date: date | str | None = None,
    sowing_date_estimate: date | str | None = None,
) -> dict:
    """
    Determine current growth stage from calendar and sowing date.

    Returns:
        {
            "stage": str,
            "stage_index": int,
            "stage_progress_pct": float,
            "days_after_sowing": int,
            "days_in_stage": int,
            "days_remaining_in_stage": int,
        }
    """
    if current_date is None:
        current_date = date.today()
    elif isinstance(current_date, str):
        current_date = date.fromisoformat(current_date)

    if sowing_date_estimate is None:
        sow_window = crop_calendar.get("sowing_window")
        if sow_window and sow_window.get("start"):
            sowing_date_estimate = _estimate_sowing_date(sow_window["start"], current_date)
        else:
            return _unknown_stage()
    elif isinstance(sowing_date_estimate, str):
        sowing_date_estimate = date.fromisoformat(sowing_date_estimate)

    das = (current_date - sowing_date_estimate).days
    if das < 0:
        return _unknown_stage()

    stages = crop_calendar.get("stages", [])
    if not stages:
        return _unknown_stage()

    cumulative = 0
    for i, stage in enumerate(stages):
        stage_end = cumulative + stage["duration_days"]
        if das < stage_end:
            days_in_stage = das - cumulative
            progress = (days_in_stage / stage["duration_days"]) * 100
            return {
                "stage": stage["stage"],
                "stage_index": i + 1,
                "stage_progress_pct": round(progress, 1),
                "days_after_sowing": das,
                "days_in_stage": days_in_stage,
                "days_remaining_in_stage": stage["duration_days"] - days_in_stage,
            }
        cumulative = stage_end

    # Past all stages — crop is at or past maturity
    last = stages[-1]
    return {
        "stage": last["stage"],
        "stage_index": len(stages),
        "stage_progress_pct": 100.0,
        "days_after_sowing": das,
        "days_in_stage": last["duration_days"],
        "days_remaining_in_stage": 0,
    }


def get_pest_disease_risk(
    crop_type: str,
    growth_stage: str,
    weather_data: dict,
) -> list[dict]:
    """
    Cross-reference current weather with known pest/disease triggers.

    Args:
        crop_type: e.g. "wheat"
        growth_stage: e.g. "tillering"
        weather_data: Output of fetch_weather_history() — needs 'daily' key.

    Returns:
        [
            {
                "disease": str,
                "risk_level": "low" | "moderate" | "high" | "critical",
                "probability": float (0-1),
                "trigger": str,
                "prevention": str,
            },
            ...
        ]
    """
    crop_key = crop_type.lower().strip()
    crop_info = CROP_DATABASE.get(crop_key)
    if crop_info is None:
        return []

    # Find the matching stage
    target_stage = None
    for s in crop_info["stages"]:
        if s["stage"] == growth_stage:
            target_stage = s
            break

    if target_stage is None:
        # Also check all stages for pests relevant to nearby stages
        return []

    if not target_stage["pests"]:
        return []

    # Get recent weather (last 7 days)
    daily = weather_data.get("daily", [])
    recent = daily[-7:] if len(daily) >= 7 else daily
    if not recent:
        return []

    avg_temp_max = _avg([r.get("temp_max") for r in recent])
    avg_temp_min = _avg([r.get("temp_min") for r in recent])
    avg_temp = (avg_temp_max + avg_temp_min) / 2 if avg_temp_max and avg_temp_min else None
    avg_humidity = _avg([r.get("humidity") for r in recent])

    results = []
    for pest in target_stage["pests"]:
        trigger = pest["trigger"]
        t_min = trigger.get("temp_min", -999)
        t_max = trigger.get("temp_max", 999)
        h_min = trigger.get("humidity_min", 0)

        # Score how close current conditions are to trigger
        temp_match = False
        humidity_match = False
        probability = 0.0

        if avg_temp is not None:
            if t_min <= avg_temp <= t_max:
                temp_match = True
            elif abs(avg_temp - (t_min + t_max) / 2) < 5:
                temp_match = True  # Close enough
                probability -= 0.15

        if avg_humidity is not None:
            if avg_humidity >= h_min:
                humidity_match = True
            elif avg_humidity >= h_min - 10:
                humidity_match = True
                probability -= 0.15

        if temp_match and humidity_match:
            probability += 0.70
        elif temp_match or humidity_match:
            probability += 0.35

        # Check for waterlogging trigger
        if trigger.get("waterlogged"):
            recent_rain = sum(r.get("precipitation") or 0 for r in recent)
            if recent_rain > 100:
                probability += 0.20

        probability = max(0.0, min(1.0, probability))

        if probability <= 0.1:
            risk_level = "low"
        elif probability <= 0.35:
            risk_level = "low"
        elif probability <= 0.55:
            risk_level = "moderate"
        elif probability <= 0.75:
            risk_level = "high"
        else:
            risk_level = "critical"

        trigger_desc = f"Temp {t_min}-{t_max}°C, Humidity ≥{h_min}%"
        if trigger.get("waterlogged"):
            trigger_desc += ", waterlogged conditions"

        results.append({
            "disease": pest["name"],
            "risk_level": risk_level,
            "probability": round(probability, 2),
            "trigger": trigger_desc,
            "prevention": pest["prevention"],
        })

    # Sort by probability descending
    results.sort(key=lambda x: x["probability"], reverse=True)
    return results


# ════════════════════════════════════════════════════════════════════════
# HELPERS
# ════════════════════════════════════════════════════════════════════════


def _md_offset(md: tuple[int, int], days: int) -> tuple[int, int]:
    """Offset a (month, day) tuple by N days."""
    # Use a non-leap year reference
    ref = date(2025, md[0], md[1]) + timedelta(days=days)
    return (ref.month, ref.day)


def _fmt_md(md: tuple[int, int]) -> str:
    return f"{md[0]:02d}-{md[1]:02d}"


def _estimate_sowing_date(sow_start_mmdd: str, current: date) -> date:
    """Guess the most recent sowing date from window start."""
    month, day = map(int, sow_start_mmdd.split("-"))
    # Try current year first, then previous year
    candidate = date(current.year, month, day)
    if candidate > current:
        candidate = date(current.year - 1, month, day)
    return candidate


def _unknown_stage() -> dict:
    return {
        "stage": "unknown",
        "stage_index": 0,
        "stage_progress_pct": 0.0,
        "days_after_sowing": 0,
        "days_in_stage": 0,
        "days_remaining_in_stage": 0,
    }


def _avg(values: list) -> float | None:
    clean = [v for v in values if v is not None]
    if not clean:
        return None
    return sum(clean) / len(clean)
