"""
Satellite imagery fetching via Google Earth Engine.

Data sources:
  - Sentinel-2 L2A (10m multispectral)
  - Sentinel-1 GRD (SAR, cloud-penetrating)
  - MODIS LST (land surface temperature)

Requires GEE_SERVICE_ACCOUNT_KEY env var pointing to a service account JSON
file path, or containing the raw JSON string.
"""

import asyncio
import base64
import io
import json
import os
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import ee
import numpy as np
from PIL import Image

from app.config import settings

# GEE API responses sometimes contain control characters in metadata strings.
# Python's json.loads(strict=True) rejects these — override to be lenient.
# Also log raw content on parse failure to diagnose GEE API issues.
import logging as _logging

_sat_logger = _logging.getLogger(__name__)
_orig_json_loads = json.loads


def _lenient_json_loads(*args, **kwargs):
    kwargs.setdefault("strict", False)
    try:
        return _orig_json_loads(*args, **kwargs)
    except json.JSONDecodeError:
        raw = args[0] if args else kwargs.get("s", "")
        # Avoid leaking credentials in logs
        snippet = str(raw)[:300] if raw else "(empty)"
        if "private_key" in snippet:
            snippet = "(service account key — redacted)"
        _sat_logger.error("JSON parse failed — raw snippet: %s", snippet)
        raise


json.loads = _lenient_json_loads


class GEEInitError(Exception):
    """Raised when Google Earth Engine cannot be initialized."""


class SatelliteDataError(Exception):
    """Raised when satellite data fetching fails."""


# ── GEE Initialization ─────────────────────────────────────────────────

_initialized = False


def _ensure_gee_initialized() -> None:
    global _initialized
    if _initialized:
        return

    key_value = settings.GEE_SERVICE_ACCOUNT_KEY
    project_id = settings.GEE_PROJECT_ID

    if not key_value:
        raise GEEInitError(
            "GEE_SERVICE_ACCOUNT_KEY is not set. "
            "Provide a file path or raw JSON string for a GEE service account."
        )

    # Determine if key_value is a file path or raw JSON
    if os.path.isfile(key_value):
        with open(key_value) as f:
            service_account_info = json.load(f)
    else:
        try:
            service_account_info = json.loads(key_value)
        except json.JSONDecodeError:
            raise GEEInitError(
                "GEE_SERVICE_ACCOUNT_KEY is neither a valid file path nor valid JSON."
            )

    email = service_account_info.get("client_email")
    if not email:
        raise GEEInitError("Service account JSON missing 'client_email' field.")

    try:
        # Use google-auth directly — avoids temp files and re-read issues
        from google.oauth2 import service_account as _sa

        credentials = _sa.Credentials.from_service_account_info(
            service_account_info,
            scopes=["https://www.googleapis.com/auth/earthengine"],
        )
        ee.Initialize(credentials=credentials, project=project_id or None)
        # Quick validation — ensure credentials actually work
        ee.Number(1).getInfo()
        _initialized = True
        _sat_logger.info("GEE initialized successfully (service account: %s)", email)
    except Exception as exc:
        raise GEEInitError(f"Failed to initialize GEE: {exc}") from exc


# ── Geometry helpers ────────────────────────────────────────────────────


def _make_geometry(
    lat: float, lon: float, polygon_geojson: dict | None = None, radius_m: int = 500
) -> ee.Geometry:
    if polygon_geojson is not None:
        return ee.Geometry(polygon_geojson)
    return ee.Geometry.Point([lon, lat]).buffer(radius_m)


# ── Cloud masking ───────────────────────────────────────────────────────


def _mask_s2_clouds(image: ee.Image) -> ee.Image:
    """Mask clouds and cirrus in Sentinel-2 using QA60 band."""
    qa = image.select("QA60")
    # Bit 10 = opaque clouds, Bit 11 = cirrus
    cloud_bit_mask = 1 << 10
    cirrus_bit_mask = 1 << 11
    mask = qa.bitwiseAnd(cloud_bit_mask).eq(0).And(qa.bitwiseAnd(cirrus_bit_mask).eq(0))
    return image.updateMask(mask).divide(10000).copyProperties(image, ["system:time_start"])


# ── 1. Sentinel-2 multispectral ────────────────────────────────────────


async def fetch_sentinel_data(
    lat: float,
    lon: float,
    polygon_geojson: dict | None = None,
    radius_m: int = 500,
    months: int = 12,
) -> dict:
    """
    Fetch cloud-masked Sentinel-2 L2A data for the given AOI.

    Returns:
        {
            "collection_id": str,
            "geometry": ee.Geometry,
            "image_count": int,
            "date_range": {"start": str, "end": str},
            "band_names": [...],
            "scenes": [{"date": str, "cloud_pct": float}, ...],
            "composite": ee.Image,  # median composite
            "collection": ee.ImageCollection,
        }
    """
    _ensure_gee_initialized()

    geometry = _make_geometry(lat, lon, polygon_geojson, radius_m)
    end_date = datetime.now(timezone.utc)
    start_date = end_date - timedelta(days=months * 30)

    start_str = start_date.strftime("%Y-%m-%d")
    end_str = end_date.strftime("%Y-%m-%d")

    bands = ["B2", "B3", "B4", "B5", "B6", "B7", "B8", "B8A", "B11", "B12", "QA60"]

    def _build():
        collection = (
            ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
            .filterBounds(geometry)
            .filterDate(start_str, end_str)
            .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 30))
            .select(bands)
            .map(_mask_s2_clouds)
        )

        image_count = collection.size().getInfo()
        if image_count == 0:
            raise SatelliteDataError(
                f"No Sentinel-2 scenes found for ({lat}, {lon}) "
                f"between {start_str} and {end_str} with <30% cloud cover."
            )

        # Extract scene metadata
        scene_list = collection.toList(image_count)
        scenes = []
        for i in range(image_count):
            img = ee.Image(scene_list.get(i))
            props = img.getInfo()["properties"]
            ts = props.get("system:time_start", 0)
            date = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).strftime("%Y-%m-%d")
            cloud_pct = props.get("CLOUDY_PIXEL_PERCENTAGE", 0)
            scenes.append({"date": date, "cloud_pct": round(cloud_pct, 1)})

        # Output bands (QA60 already consumed by cloud mask)
        output_bands = ["B2", "B3", "B4", "B5", "B6", "B7", "B8", "B8A", "B11", "B12"]
        composite = collection.select(output_bands).median().clip(geometry)

        return {
            "collection_id": "COPERNICUS/S2_SR_HARMONIZED",
            "geometry": geometry,
            "image_count": image_count,
            "date_range": {"start": start_str, "end": end_str},
            "band_names": output_bands,
            "scenes": sorted(scenes, key=lambda s: s["date"]),
            "composite": composite,
            "collection": collection.select(output_bands),
        }

    return await asyncio.to_thread(_build)


# ── 2. Sentinel-1 SAR ──────────────────────────────────────────────────


async def fetch_sentinel1_sar(
    lat: float,
    lon: float,
    polygon_geojson: dict | None = None,
    radius_m: int = 500,
    months: int = 12,
) -> dict:
    """
    Fetch Sentinel-1 SAR GRD data (VV + VH polarization).

    SAR penetrates clouds — essential for monsoon-season monitoring.

    Returns:
        {
            "image_count": int,
            "timeseries": [
                {"date": str, "vv_mean": float, "vh_mean": float, "vh_vv_ratio": float},
                ...
            ],
            "waterlogging_detected": bool,
        }
    """
    _ensure_gee_initialized()

    geometry = _make_geometry(lat, lon, polygon_geojson, radius_m)
    end_date = datetime.now(timezone.utc)
    start_date = end_date - timedelta(days=months * 30)

    start_str = start_date.strftime("%Y-%m-%d")
    end_str = end_date.strftime("%Y-%m-%d")

    def _build():
        collection = (
            ee.ImageCollection("COPERNICUS/S1_GRD_FLOAT")
            .filterBounds(geometry)
            .filterDate(start_str, end_str)
            .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV"))
            .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VH"))
            .filter(ee.Filter.eq("instrumentMode", "IW"))
            .select(["VV", "VH"])
        )

        image_count = collection.size().getInfo()
        if image_count == 0:
            raise SatelliteDataError(
                f"No Sentinel-1 SAR scenes found for ({lat}, {lon}) "
                f"between {start_str} and {end_str}."
            )

        image_list = collection.toList(image_count)
        timeseries = []
        waterlogging_detected = False

        for i in range(image_count):
            img = ee.Image(image_list.get(i))
            stats = img.reduceRegion(
                reducer=ee.Reducer.mean(),
                geometry=geometry,
                scale=10,
                maxPixels=1e8,
            ).getInfo()

            vv = stats.get("VV")
            vh = stats.get("VH")
            if vv is None or vh is None:
                continue

            # Convert to dB for interpretation
            vv_db = 10 * np.log10(vv) if vv > 0 else -30.0
            vh_db = 10 * np.log10(vh) if vh > 0 else -30.0
            ratio = vh / vv if vv > 0 else 0.0

            ts = img.getInfo()["properties"].get("system:time_start", 0)
            date = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).strftime("%Y-%m-%d")

            # Waterlogging heuristic: VH drops significantly (< -22 dB)
            # combined with low VH/VV ratio indicates standing water
            if vh_db < -22.0 and ratio < 0.15:
                waterlogging_detected = True

            timeseries.append({
                "date": date,
                "vv_mean": round(vv_db, 2),
                "vh_mean": round(vh_db, 2),
                "vh_vv_ratio": round(ratio, 4),
            })

        timeseries.sort(key=lambda x: x["date"])

        return {
            "image_count": image_count,
            "timeseries": timeseries,
            "waterlogging_detected": waterlogging_detected,
        }

    return await asyncio.to_thread(_build)


# ── 3. MODIS Land Surface Temperature ──────────────────────────────────


async def fetch_land_surface_temperature(
    lat: float,
    lon: float,
    polygon_geojson: dict | None = None,
    radius_m: int = 500,
    months: int = 12,
) -> dict:
    """
    Fetch MODIS 8-day LST composites (1 km resolution).

    Returns:
        {
            "image_count": int,
            "timeseries": [
                {"date": str, "lst_day_c": float, "lst_night_c": float},
                ...
            ],
        }
    """
    _ensure_gee_initialized()

    geometry = _make_geometry(lat, lon, polygon_geojson, radius_m)
    end_date = datetime.now(timezone.utc)
    start_date = end_date - timedelta(days=months * 30)

    start_str = start_date.strftime("%Y-%m-%d")
    end_str = end_date.strftime("%Y-%m-%d")

    def _build():
        collection = (
            ee.ImageCollection("MODIS/061/MOD11A2")
            .filterBounds(geometry)
            .filterDate(start_str, end_str)
            .select(["LST_Day_1km", "LST_Night_1km"])
        )

        image_count = collection.size().getInfo()
        if image_count == 0:
            raise SatelliteDataError(
                f"No MODIS LST data found for ({lat}, {lon}) "
                f"between {start_str} and {end_str}."
            )

        image_list = collection.toList(image_count)
        timeseries = []

        for i in range(image_count):
            img = ee.Image(image_list.get(i))
            stats = img.reduceRegion(
                reducer=ee.Reducer.mean(),
                geometry=geometry,
                scale=1000,
                maxPixels=1e8,
            ).getInfo()

            lst_day_raw = stats.get("LST_Day_1km")
            lst_night_raw = stats.get("LST_Night_1km")

            # MODIS LST scale factor: 0.02, stored in Kelvin
            lst_day_c = round(lst_day_raw * 0.02 - 273.15, 1) if lst_day_raw else None
            lst_night_c = round(lst_night_raw * 0.02 - 273.15, 1) if lst_night_raw else None

            ts = img.getInfo()["properties"].get("system:time_start", 0)
            date = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).strftime("%Y-%m-%d")

            timeseries.append({
                "date": date,
                "lst_day_c": lst_day_c,
                "lst_night_c": lst_night_c,
            })

        timeseries.sort(key=lambda x: x["date"])

        return {
            "image_count": image_count,
            "timeseries": timeseries,
        }

    return await asyncio.to_thread(_build)


# ── 4. NDVI Heatmap Tile Generation ────────────────────────────────────

# Color ramp: deep red → orange → yellow → light green → dark green
_NDVI_COLORS = [
    (0.00, (165, 0, 38)),     # deep red
    (0.10, (215, 48, 39)),    # red
    (0.20, (244, 109, 67)),   # orange
    (0.30, (253, 174, 97)),   # light orange
    (0.40, (254, 224, 139)),  # yellow
    (0.50, (217, 239, 139)),  # yellow-green
    (0.60, (166, 217, 106)),  # light green
    (0.70, (102, 189, 99)),   # green
    (0.80, (26, 152, 80)),    # dark green
    (1.00, (0, 104, 55)),     # deepest green
]


def _ndvi_to_rgb(value: float) -> tuple[int, int, int]:
    """Map NDVI value (0–1) to RGB using the color ramp."""
    value = max(0.0, min(1.0, value))

    for i in range(len(_NDVI_COLORS) - 1):
        v0, c0 = _NDVI_COLORS[i]
        v1, c1 = _NDVI_COLORS[i + 1]
        if v0 <= value <= v1:
            t = (value - v0) / (v1 - v0) if v1 != v0 else 0
            r = int(c0[0] + t * (c1[0] - c0[0]))
            g = int(c0[1] + t * (c1[1] - c0[1]))
            b = int(c0[2] + t * (c1[2] - c0[2]))
            return (r, g, b)

    return _NDVI_COLORS[-1][1]


async def generate_ndvi_heatmap_tiles(
    collection: ee.ImageCollection,
    geometry: ee.Geometry,
    dates: list[str] | None = None,
    tile_size: int = 256,
) -> list[dict]:
    """
    Generate NDVI heatmap tiles as base64-encoded PNGs.

    Args:
        collection: Sentinel-2 collection (already cloud-masked, bands divided by 10000).
        geometry: AOI geometry.
        dates: Specific dates to generate tiles for. If None, generates for
               all unique months in the collection.
        tile_size: Output image dimensions (square).

    Returns:
        [{"date": str, "tile_base64": str}, ...]
    """
    _ensure_gee_initialized()

    def _build():
        # If no dates specified, sample monthly composites
        if dates is None:
            # Get date range from collection
            date_range = collection.reduceColumns(
                ee.Reducer.minMax(), ["system:time_start"]
            ).getInfo()
            start_ms = date_range.get("min", 0)
            end_ms = date_range.get("max", 0)

            start_dt = datetime.fromtimestamp(start_ms / 1000, tz=timezone.utc)
            end_dt = datetime.fromtimestamp(end_ms / 1000, tz=timezone.utc)

            target_dates = []
            current = start_dt.replace(day=1)
            while current <= end_dt:
                target_dates.append(current.strftime("%Y-%m-%d"))
                month = current.month + 1
                year = current.year
                if month > 12:
                    month = 1
                    year += 1
                current = current.replace(year=year, month=month)
        else:
            target_dates = dates

        tiles = []

        for date_str in target_dates:
            dt = datetime.strptime(date_str, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            window_start = dt.strftime("%Y-%m-%d")
            window_end = (dt + timedelta(days=30)).strftime("%Y-%m-%d")

            monthly = collection.filterDate(window_start, window_end)
            count = monthly.size().getInfo()
            if count == 0:
                continue

            # Compute NDVI: (B8 - B4) / (B8 + B4)
            composite = monthly.median()
            ndvi = composite.normalizedDifference(["B8", "B4"]).rename("NDVI")

            # Sample NDVI values as a 2D array
            try:
                ndvi_arr = ndvi.sampleRectangle(
                    region=geometry, defaultValue=0
                ).getInfo()
            except Exception:
                # Region too large for sampleRectangle, use getThumbURL instead
                thumb_params = {
                    "min": 0,
                    "max": 1,
                    "dimensions": tile_size,
                    "region": geometry.getInfo(),
                    "palette": [
                        "a50026", "d73027", "f46d43", "fdae61", "fee08b",
                        "d9ef8b", "a6d96a", "66bd63", "1a9850", "006837",
                    ],
                }
                thumb_url = ndvi.getThumbURL(thumb_params)

                import httpx
                resp = httpx.get(thumb_url, timeout=30)
                resp.raise_for_status()

                b64 = base64.b64encode(resp.content).decode("ascii")
                tiles.append({
                    "date": date_str,
                    "tile_base64": f"data:image/png;base64,{b64}",
                })
                continue

            # Convert to numpy and render with our color ramp
            pixels = np.array(ndvi_arr["properties"]["NDVI"], dtype=np.float32)
            if pixels.ndim < 2 or pixels.shape[0] == 0:
                continue

            h, w = pixels.shape
            img = Image.new("RGB", (w, h))
            for y in range(h):
                for x in range(w):
                    img.putpixel((x, y), _ndvi_to_rgb(float(pixels[y, x])))

            img = img.resize((tile_size, tile_size), Image.BILINEAR)

            buf = io.BytesIO()
            img.save(buf, format="PNG")
            b64 = base64.b64encode(buf.getvalue()).decode("ascii")

            tiles.append({
                "date": date_str,
                "tile_base64": f"data:image/png;base64,{b64}",
            })

        if not tiles:
            raise SatelliteDataError("Could not generate any NDVI heatmap tiles.")

        return tiles

    return await asyncio.to_thread(_build)
