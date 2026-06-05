from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import engine, Base
from app.analysis.router import router as analysis_router, fields_router
from app.payments.router import router as payments_router
from app.alerts.router import router as alerts_router
from app.blockchain.router import router as blockchain_router

# Ensure all models are registered with Base.metadata before create_all
import app.analysis.models  # noqa: F401
import app.payments.models  # noqa: F401
import app.alerts.models    # noqa: F401


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("DEBUG: Backend lifespan starting...")
    print("DEBUG: Registered tables:", list(Base.metadata.tables.keys()))
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    print("DEBUG: Database tables created/verified successfully")
    yield
    print("DEBUG: Backend lifespan shutting down...")
    await engine.dispose()
    print("DEBUG: Backend lifespan shutdown complete")


app = FastAPI(title="FieldMind API", version="0.1.0", lifespan=lifespan)

_cors_origins = [settings.FRONTEND_URL]
# Always allow localhost for local development
for _local in ("http://localhost:3000", "http://127.0.0.1:3000"):
    if _local not in _cors_origins:
        _cors_origins.append(_local)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def log_requests(request, call_next):
    print(f"DEBUG: Global middleware - received {request.method} {request.url}")
    response = await call_next(request)
    print(f"DEBUG: Global middleware - responding to {request.method} {request.url} with {response.status_code}")
    return response

app.include_router(analysis_router)
app.include_router(fields_router)
app.include_router(payments_router)
app.include_router(alerts_router)
app.include_router(blockchain_router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}
