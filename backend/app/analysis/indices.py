"""
Spectral index computation from Sentinel-2 bands via Google Earth Engine.

Sentinel-2 L2A band mapping (after dividing by 10000 in satellite.py):
  B2  = Blue (490 nm)       B8  = NIR (842 nm)
  B3  = Green (560 nm)      B8A = Narrow NIR (865 nm)
  B4  = Red (665 nm)        B11 = SWIR-1 (1610 nm)
  B5  = Red Edge 1 (705 nm) B12 = SWIR-2 (2190 nm)

All GEE index functions handle division-by-zero via ee.Image math
(adding a small epsilon or using .where() masking).
"""

import asyncio
from datetime import datetime, timezone

import ee


# ════════════════════════════════════════════════════════════════════════
# INDIVIDUAL INDEX FUNCTIONS  (operate on ee.Image)
# ════════════════════════════════════════════════════════════════════════

# Small constant to prevent division by zero in GEE server-side math
_EPS = 1e-10


def compute_ndvi(image: ee.Image) -> ee.Image:
    """NDVI = (B8 - B4) / (B8 + B4) — overall vegetation health."""
    return (
        image.normalizedDifference(["B8", "B4"])
        .rename("ndvi")
        .clamp(-1, 1)
    )


def compute_ndwi(image: ee.Image) -> ee.Image:
    """NDWI = (B3 - B8) / (B3 + B8) — leaf water content."""
    return (
        image.normalizedDifference(["B3", "B8"])
        .rename("ndwi")
        .clamp(-1, 1)
    )


def compute_ndre(image: ee.Image) -> ee.Image:
    """NDRE = (B8 - B5) / (B8 + B5) — chlorophyll / nitrogen status."""
    return (
        image.normalizedDifference(["B8", "B5"])
        .rename("ndre")
        .clamp(-1, 1)
    )


def compute_evi(image: ee.Image) -> ee.Image:
    """EVI = 2.5 * ((B8 - B4) / (B8 + 6*B4 - 7.5*B2 + 1)) — enhanced vegetation."""
    nir = image.select("B8")
    red = image.select("B4")
    blue = image.select("B2")

    denom = nir.add(red.multiply(6)).subtract(blue.multiply(7.5)).add(1).add(_EPS)
    evi = nir.subtract(red).divide(denom).multiply(2.5)

    return evi.rename("evi").clamp(-1, 1)


def compute_savi(image: ee.Image) -> ee.Image:
    """SAVI = ((B8 - B4) / (B8 + B4 + 0.5)) * 1.5 — soil-adjusted vegetation."""
    nir = image.select("B8")
    red = image.select("B4")

    denom = nir.add(red).add(0.5).add(_EPS)
    savi = nir.subtract(red).divide(denom).multiply(1.5)

    return savi.rename("savi").clamp(-1, 1)


def compute_moisture_index(image: ee.Image) -> ee.Image:
    """Moisture = (B8A - B11) / (B8A + B11) — canopy moisture stress."""
    return (
        image.normalizedDifference(["B8A", "B11"])
        .rename("moisture")
        .clamp(-1, 1)
    )


def compute_bsi(image: ee.Image) -> ee.Image:
    """BSI = ((B11 + B4) - (B8 + B2)) / ((B11 + B4) + (B8 + B2)) — bare soil."""
    swir = image.select("B11")
    red = image.select("B4")
    nir = image.select("B8")
    blue = image.select("B2")

    num = swir.add(red).subtract(nir.add(blue))
    denom = swir.add(red).add(nir.add(blue)).add(_EPS)

    return num.divide(denom).rename("bsi").clamp(-1, 1)


def compute_nbr(image: ee.Image) -> ee.Image:
    """NBR = (B8 - B12) / (B8 + B12) — normalized burn ratio."""
    return (
        image.normalizedDifference(["B8", "B12"])
        .rename("nbr")
        .clamp(-1, 1)
    )


# ════════════════════════════════════════════════════════════════════════
# COMPOSITE: ALL INDICES ON A SINGLE IMAGE
# ════════════════════════════════════════════════════════════════════════


def compute_all_indices(image: ee.Image) -> ee.Image:
    """Compute all 8 indices and return as a multi-band ee.Image."""
    return (
        compute_ndvi(image)
        .addBands(compute_ndwi(image))
        .addBands(compute_ndre(image))
        .addBands(compute_evi(image))
        .addBands(compute_savi(image))
        .addBands(compute_moisture_index(image))
        .addBands(compute_bsi(image))
        .addBands(compute_nbr(image))
    )


def reduce_indices_for_region(image: ee.Image, geometry: ee.Geometry) -> dict:
    """
    Compute mean of all 8 indices over a geometry. Returns a plain dict.

    Meant to be called inside asyncio.to_thread since .getInfo() blocks.
    """
    all_idx = compute_all_indices(image)

    stats = all_idx.reduceRegion(
        reducer=ee.Reducer.mean(),
        geometry=geometry,
        scale=10,
        maxPixels=1e8,
    ).getInfo()

    return {
        "ndvi": _round_or_none(stats.get("ndvi")),
        "ndwi": _round_or_none(stats.get("ndwi")),
        "ndre": _round_or_none(stats.get("ndre")),
        "evi": _round_or_none(stats.get("evi")),
        "savi": _round_or_none(stats.get("savi")),
        "moisture": _round_or_none(stats.get("moisture")),
        "bsi": _round_or_none(stats.get("bsi")),
        "nbr": _round_or_none(stats.get("nbr")),
    }


# ════════════════════════════════════════════════════════════════════════
# 9.  TIME SERIES OVER A COLLECTION
# ════════════════════════════════════════════════════════════════════════


async def compute_time_series(
    collection: ee.ImageCollection,
    geometry: ee.Geometry,
) -> list[dict]:
    """
    Compute all 8 indices for every image in a collection, averaged over
    the given geometry.

    Returns:
        [
            {
                "date": "2025-04-01",
                "ndvi": 0.62,
                "ndwi": 0.18,
                "ndre": 0.34,
                "evi": 0.48,
                "savi": 0.55,
                "moisture": 0.21,
                "bsi": 0.12,
                "nbr": 0.41,
            },
            ...
        ]
    """

    def _build():
        count = collection.size().getInfo()
        if count == 0:
            return []

        image_list = collection.toList(count)
        results = []

        for i in range(count):
            img = ee.Image(image_list.get(i))

            # Extract date
            ts = img.get("system:time_start").getInfo()
            if ts is None:
                continue
            img_date = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).strftime(
                "%Y-%m-%d"
            )

            # Compute indices and reduce to region mean
            indices = reduce_indices_for_region(img, geometry)

            # Skip images where all indices are None (fully masked)
            if all(v is None for v in indices.values()):
                continue

            results.append({"date": img_date, **indices})

        results.sort(key=lambda r: r["date"])
        return results

    return await asyncio.to_thread(_build)


# ════════════════════════════════════════════════════════════════════════
# PLAIN-PYTHON UTILITIES  (for non-GEE contexts, e.g. unit tests)
# ════════════════════════════════════════════════════════════════════════


def compute_indices_from_bands(bands: dict) -> dict:
    """
    Compute all indices from a plain dict of band reflectance values.
    Useful for unit testing without GEE.

    Args:
        bands: {"B2": float, "B3": float, "B4": float, "B5": float,
                "B8": float, "B8A": float, "B11": float, "B12": float}
    """
    b2 = bands.get("B2", 0)
    b3 = bands.get("B3", 0)
    b4 = bands.get("B4", 0)
    b5 = bands.get("B5", 0)
    b8 = bands.get("B8", 0)
    b8a = bands.get("B8A", 0)
    b11 = bands.get("B11", 0)
    b12 = bands.get("B12", 0)

    return {
        "ndvi": _safe_nd(b8, b4),
        "ndwi": _safe_nd(b3, b8),
        "ndre": _safe_nd(b8, b5),
        "evi": _safe_evi(b8, b4, b2),
        "savi": _safe_savi(b8, b4),
        "moisture": _safe_nd(b8a, b11),
        "bsi": _safe_bsi(b11, b4, b8, b2),
        "nbr": _safe_nd(b8, b12),
    }


# ── Helpers ─────────────────────────────────────────────────────────────


def _round_or_none(value, decimals: int = 4) -> float | None:
    if value is None:
        return None
    return round(value, decimals)


def _safe_nd(a: float, b: float) -> float:
    """Safe normalized difference."""
    denom = a + b
    if denom == 0:
        return 0.0
    return round((a - b) / denom, 4)


def _safe_evi(nir: float, red: float, blue: float) -> float:
    denom = nir + 6 * red - 7.5 * blue + 1
    if denom == 0:
        return 0.0
    return round(2.5 * (nir - red) / denom, 4)


def _safe_savi(nir: float, red: float, l: float = 0.5) -> float:
    denom = nir + red + l
    if denom == 0:
        return 0.0
    return round(((nir - red) / denom) * (1 + l), 4)


def _safe_bsi(swir: float, red: float, nir: float, blue: float) -> float:
    num = (swir + red) - (nir + blue)
    denom = (swir + red) + (nir + blue)
    if denom == 0:
        return 0.0
    return round(num / denom, 4)
