#!/usr/bin/env python3
"""
Seed demo data by running REAL analysis pipelines for 3 showcase fields.

Hits real APIs (GEE, Open-Meteo, SoilGrids, data.gov.in).
Creates a demo user and associates all 3 fields with them.

Usage:
    cd backend && python -m scripts.seed_demo
    # or from project root:
    python scripts/seed_demo.py
"""

import asyncio
import logging
import sys
import os
from pathlib import Path

# Ensure backend is on the path
backend_dir = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(backend_dir))
os.chdir(backend_dir)

from app.config import settings  # noqa: E402
from app.database import engine, Base, async_session  # noqa: E402
from app.analysis.models import Analysis  # noqa: E402
from app.analysis.tasks import run_analysis_pipeline  # noqa: E402

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("seed_demo")

DEMO_USER_ID = "demo@fieldmind.in"

DEMO_FIELDS = [
    {
        "name": "Karnal Wheat Belt",
        "lat": 29.0588,
        "lon": 76.0856,
        "crop_hint": "wheat",
        "irrigation_type": "canal",
        "soil_hint": "alluvial",
    },
    {
        "name": "Thanjavur Rice Delta",
        "lat": 10.7870,
        "lon": 79.1378,
        "crop_hint": "rice",
        "irrigation_type": "canal",
        "soil_hint": "clay",
    },
    {
        "name": "Rajkot Dryland",
        "lat": 22.3039,
        "lon": 70.8022,
        "crop_hint": "groundnut",
        "irrigation_type": "rainfed",
        "soil_hint": "black_cotton",
    },
]


async def seed():
    # Create tables
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    logger.info("Database tables ready.")

    # Check if demo data already exists
    from sqlalchemy import select, func

    async with async_session() as db:
        count = await db.scalar(
            select(func.count())
            .select_from(Analysis)
            .where(Analysis.user_id == DEMO_USER_ID, Analysis.status == "completed")
        )
        if count and count >= 3:
            logger.info(
                "Demo data already seeded (%d completed analyses). Skipping.",
                count,
            )
            print(f"\nDemo data already exists ({count} fields). Skipping seed.")
            print(f"Demo user: {DEMO_USER_ID}")
            return

    # Seed each field
    analysis_ids = []
    for i, field in enumerate(DEMO_FIELDS, 1):
        logger.info(
            "── Field %d/3: %s (%.4f, %.4f) ──",
            i, field["name"], field["lat"], field["lon"],
        )

        async with async_session() as db:
            analysis = Analysis(
                user_id=DEMO_USER_ID,
                lat=field["lat"],
                lon=field["lon"],
                field_name=field["name"],
                crop_hint=field.get("crop_hint"),
                irrigation_type=field.get("irrigation_type"),
                soil_hint=field.get("soil_hint"),
            )
            db.add(analysis)
            await db.commit()
            await db.refresh(analysis)
            aid = str(analysis.id)
            analysis_ids.append(aid)

        logger.info("Created analysis %s — starting pipeline...", aid)

        try:
            await run_analysis_pipeline(aid)
            logger.info("Pipeline completed for %s", field["name"])
        except Exception as exc:
            logger.error("Pipeline FAILED for %s: %s", field["name"], exc)

    # Report results
    async with async_session() as db:
        results = []
        for aid in analysis_ids:
            import uuid
            row = await db.get(Analysis, uuid.UUID(aid))
            if row:
                status_icon = "✓" if row.status == "completed" else "✗"
                health = ""
                crop = ""
                if row.result_json:
                    h = row.result_json.get("health", {})
                    c = row.result_json.get("crop", {})
                    health = f" | Health: {h.get('score', '?')}/100"
                    crop = f" | Crop: {c.get('type', '?')}"
                    sources = row.result_json.get("source_summary", "")
                    if sources:
                        health += f" | {sources}"
                results.append(
                    f"  {status_icon} {row.field_name} ({row.status}){crop}{health}"
                )

    print("\n" + "=" * 60)
    print("DEMO SEED COMPLETE")
    print("=" * 60)
    print(f"Demo user: {DEMO_USER_ID}")
    print(f"Fields seeded:")
    for r in results:
        print(r)
    print()
    print("Seeded 3 fields with real satellite data. Ready for demo.")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(seed())
