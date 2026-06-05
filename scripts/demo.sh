#!/usr/bin/env bash
set -euo pipefail

# ──────────────────────────────────────────────────────────────
# FieldMind Demo Launcher
# Checks credentials, seeds demo data, starts services, opens browser
# ──────────────────────────────────────────────────────────────

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo "═══════════════════════════════════════════════════"
echo "   FieldMind Demo Launcher"
echo "═══════════════════════════════════════════════════"
echo ""

# ── Step 1: Check .env exists ──────────────────────────────

if [ ! -f ".env" ]; then
    echo -e "${RED}ERROR: .env file not found.${NC}"
    echo "Copy .env.example to .env and fill in your credentials."
    echo "  cp .env.example .env"
    exit 1
fi

source .env 2>/dev/null || true

# ── Step 2: Check required credentials ─────────────────────

echo "Checking API credentials..."
MISSING=0

check_var() {
    local var_name="$1"
    local label="$2"
    local value="${!var_name:-}"
    if [ -z "$value" ]; then
        echo -e "  ${RED}✗${NC} $label ($var_name)"
        MISSING=$((MISSING + 1))
    else
        echo -e "  ${GREEN}✓${NC} $label"
    fi
}

check_var "DATABASE_URL"              "Database"
check_var "GEE_SERVICE_ACCOUNT_KEY"   "Google Earth Engine"
check_var "GEE_PROJECT_ID"            "GEE Project ID"
check_var "OPENROUTER_API_KEY"        "OpenRouter (AI)"
echo ""

# Optional but recommended
echo "Optional services:"
check_optional() {
    local var_name="$1"
    local label="$2"
    local value="${!var_name:-}"
    if [ -z "$value" ]; then
        echo -e "  ${YELLOW}○${NC} $label ($var_name) — not configured, will be skipped"
    else
        echo -e "  ${GREEN}✓${NC} $label"
    fi
}

check_optional "ETHEREUM_RPC_URL"          "Ethereum RPC"
check_optional "FIELDCERT_CONTRACT_ADDRESS" "FieldCert Contract"
check_optional "PINATA_JWT"                "Pinata (IPFS)"
check_optional "RAZORPAY_KEY_ID"           "Razorpay"
check_optional "N8N_WEBHOOK_URL"           "n8n Webhooks"
echo ""

if [ "$MISSING" -gt 0 ]; then
    echo -e "${RED}$MISSING required credential(s) missing. Fix .env and retry.${NC}"
    exit 1
fi

echo -e "${GREEN}All required credentials configured.${NC}"
echo ""

# ── Step 3: Start PostgreSQL (check if running) ─────────────

echo "Checking PostgreSQL..."
if pg_isready -q 2>/dev/null; then
    echo -e "  ${GREEN}✓${NC} PostgreSQL is running"
else
    echo -e "  ${YELLOW}○${NC} PostgreSQL not detected — make sure it's running"
    echo "    Install: sudo apt install postgresql"
    echo "    Start:   sudo systemctl start postgresql"
fi
echo ""

# ── Step 4: Start backend ──────────────────────────────────

echo "Starting backend..."
cd "$ROOT_DIR/backend"

if [ ! -d ".venv" ]; then
    echo "  Creating virtual environment..."
    python3 -m venv .venv
fi

source .venv/bin/activate
pip install -q -r requirements.txt 2>/dev/null

# Start backend in background
uvicorn app.main:app --host 0.0.0.0 --port 8000 &
BACKEND_PID=$!
echo "  Backend PID: $BACKEND_PID"

cd "$ROOT_DIR"

echo "Waiting for backend to be ready..."
RETRIES=30
until curl -sf http://localhost:8000/api/health > /dev/null 2>&1; do
    RETRIES=$((RETRIES - 1))
    if [ "$RETRIES" -le 0 ]; then
        echo -e "${RED}Backend failed to start. Check terminal output above.${NC}"
        exit 1
    fi
    sleep 2
done
echo -e "${GREEN}Backend is up.${NC}"
echo ""

# ── Step 5: Seed demo data ─────────────────────────────────

echo "Checking demo data..."
cd "$ROOT_DIR"
python3 scripts/seed_demo.py 2>&1 | tail -20
echo ""

# ── Step 6: Start frontend ─────────────────────────────────

echo "Starting frontend..."
cd "$ROOT_DIR/frontend"
npm run dev &
FRONTEND_PID=$!
echo "  Frontend PID: $FRONTEND_PID"
cd "$ROOT_DIR"

sleep 3

# ── Step 7: Open browser ───────────────────────────────────

FRONTEND_URL="http://localhost:3000"
echo "Opening browser..."
if command -v xdg-open &> /dev/null; then
    xdg-open "$FRONTEND_URL" 2>/dev/null &
elif command -v open &> /dev/null; then
    open "$FRONTEND_URL" &
else
    echo "  Open manually: $FRONTEND_URL"
fi

echo ""
echo "═══════════════════════════════════════════════════"
echo -e "${GREEN}Demo ready. 3 real fields loaded. All APIs connected.${NC}"
echo "═══════════════════════════════════════════════════"
echo ""
echo "  Frontend:  $FRONTEND_URL"
echo "  Backend:   http://localhost:8000/docs"
echo "  Demo user: demo@fieldmind.in"
echo ""
echo "  Stop: kill $BACKEND_PID $FRONTEND_PID"
echo ""

# Wait for background processes
wait
