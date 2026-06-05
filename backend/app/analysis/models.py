import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Analysis(Base):
    __tablename__ = "analyses"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    user_id: Mapped[str] = mapped_column(String(128), index=True)
    lat: Mapped[float] = mapped_column(Float, nullable=False)
    lon: Mapped[float] = mapped_column(Float, nullable=False)
    polygon_geojson: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    field_name: Mapped[str | None] = mapped_column(String(256), nullable=True)
    field_area_hectares: Mapped[float | None] = mapped_column(Float, nullable=True)
    crop_hint: Mapped[str | None] = mapped_column(String(64), nullable=True)
    irrigation_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    soil_hint: Mapped[str | None] = mapped_column(String(64), nullable=True)

    status: Mapped[str] = mapped_column(
        String(16), default="processing", nullable=False
    )
    current_step: Mapped[int] = mapped_column(Integer, default=1)
    progress_pct: Mapped[int] = mapped_column(Integer, default=0)
    satellite_images_count: Mapped[int] = mapped_column(Integer, default=0)
    weather_records_count: Mapped[int] = mapped_column(Integer, default=0)
    soil_points_count: Mapped[int] = mapped_column(Integer, default=0)

    result_json: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
