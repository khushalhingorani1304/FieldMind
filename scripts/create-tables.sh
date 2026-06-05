#!/bin/bash
# Creates all backend database tables.
# Usage: ./scripts/create-tables.sh

set -e

BACKEND_DIR="$(cd "$(dirname "$0")/../backend" && pwd)"

echo "Creating backend database tables..."
cd "$BACKEND_DIR"
source .venv/bin/activate

python -c "
import asyncio
from app.database import engine, Base
import app.analysis.models
import app.payments.models
import app.alerts.models

async def create():
    tables = list(Base.metadata.tables.keys())
    print(f'  Registered models: {tables}')
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()
    print(f'  All {len(tables)} tables created/verified.')

asyncio.run(create())
"

deactivate
echo "Done."
