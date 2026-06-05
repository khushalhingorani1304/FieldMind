#!/bin/bash
set -e

PROJECT_DIR="/root/FieldMind"
BACKEND_DIR="$PROJECT_DIR/backend"
FRONTEND_DIR="$PROJECT_DIR/frontend"

echo "=== FieldMind Redeployment ==="

# 1. Pull latest code
echo "[1/7] Pulling latest code..."
cd "$PROJECT_DIR"
git stash --include-untracked -q 2>/dev/null || true
git pull
git stash pop -q 2>/dev/null || true

# 2. Backend dependencies
echo "[2/7] Updating backend dependencies..."
cd "$BACKEND_DIR"
source .venv/bin/activate
pip install -r requirements.txt --quiet
deactivate

# 3. Frontend dependencies
echo "[3/7] Installing frontend dependencies..."
cd "$FRONTEND_DIR"
npm install

# 4. Prisma + Build (runs BEFORE backend table creation)
echo "[4/7] Generating Prisma client and building frontend..."
npx prisma generate
npx prisma db push --accept-data-loss
npm run build

# 5. Create backend database tables AFTER Prisma push
#    (Prisma's --accept-data-loss can drop non-Prisma tables)
echo "[5/7] Ensuring backend database tables exist..."
cd "$BACKEND_DIR"
source .venv/bin/activate
python -c "
import asyncio
from app.database import engine, Base
import app.analysis.models
import app.payments.models
import app.alerts.models
async def create():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()
asyncio.run(create())
print('       Tables OK')
"
deactivate

# 6. Restart backend
echo "[6/7] Restarting backend..."
systemctl restart fieldmind-api
sleep 2
if systemctl is-active --quiet fieldmind-api; then
    echo "       Backend is running."
else
    echo "       ERROR: Backend failed to start!"
    journalctl -u fieldmind-api -n 20 --no-pager
    exit 1
fi

# 7. Restart frontend
echo "[7/7] Restarting frontend..."
pm2 restart fieldmind-frontend
sleep 3
pm2 status fieldmind-frontend

echo ""
echo "=== Redeployment complete ==="
echo "Backend:  $(curl -s http://127.0.0.1:8001/api/health)"
echo "Frontend: $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3001)"
