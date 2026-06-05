from pathlib import Path

from pydantic_settings import BaseSettings

# Resolve .env relative to this file: backend/app/config.py -> ../../.env (project root)
_ENV_FILE = Path(__file__).resolve().parent.parent.parent / ".env"


class Settings(BaseSettings):
    # Database
    DATABASE_URL: str = "postgresql+asyncpg://fieldmind:fieldmind@localhost:5432/fieldmind"

    # Google Earth Engine
    GEE_SERVICE_ACCOUNT_KEY: str = ""
    GEE_PROJECT_ID: str = ""

    # AI
    OPENROUTER_API_KEY: str = ""

    # Blockchain
    ETHEREUM_RPC_URL: str = ""
    FIELDCERT_CONTRACT_ADDRESS: str = ""

    # IPFS (Pinata)
    PINATA_JWT: str = ""

    # n8n
    N8N_WEBHOOK_URL: str = ""

    # Razorpay
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""

    # Frontend
    FRONTEND_URL: str = "http://localhost:3000"

    model_config = {"env_file": str(_ENV_FILE), "extra": "ignore"}


settings = Settings()
