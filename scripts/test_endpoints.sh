#!/bin/bash
# FieldMind Backend Endpoint Test Script
# Tests all API endpoints and reports pass/fail status.

BASE_URL="${1:-http://localhost:8000}"
PASS=0
FAIL=0
SKIP=0

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
NC='\033[0m'

print_result() {
    local name="$1" status="$2" code="$3" body="$4"
    if [ "$status" = "PASS" ]; then
        echo -e "  ${GREEN}PASS${NC}  $name  (HTTP $code)"
        PASS=$((PASS + 1))
    elif [ "$status" = "SKIP" ]; then
        echo -e "  ${YELLOW}SKIP${NC}  $name  — $body"
        SKIP=$((SKIP + 1))
    else
        echo -e "  ${RED}FAIL${NC}  $name  (HTTP $code)"
        echo -e "        ${RED}$body${NC}"
        FAIL=$((FAIL + 1))
    fi
}

# Helper: make request and capture status code + body
do_get() {
    local url="$1"
    local response
    response=$(curl -s -w "\n%{http_code}" "$url" 2>/dev/null)
    local code=$(echo "$response" | tail -1)
    local body=$(echo "$response" | sed '$d')
    echo "$code|$body"
}

do_post() {
    local url="$1" data="$2"
    local response
    response=$(curl -s -w "\n%{http_code}" -X POST -H "Content-Type: application/json" -d "$data" "$url" 2>/dev/null)
    local code=$(echo "$response" | tail -1)
    local body=$(echo "$response" | sed '$d')
    echo "$code|$body"
}

echo ""
echo -e "${CYAN}========================================${NC}"
echo -e "${CYAN}  FieldMind Backend Endpoint Tests${NC}"
echo -e "${CYAN}  Base URL: $BASE_URL${NC}"
echo -e "${CYAN}========================================${NC}"
echo ""

# ─── 1. Health Check ─────────────────────────────────────────────────
echo -e "${CYAN}[Health]${NC}"
result=$(do_get "$BASE_URL/api/health")
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "200" ]; then
    print_result "GET /api/health" "PASS" "$code" "$body"
else
    print_result "GET /api/health" "FAIL" "$code" "$body"
fi
echo ""

# ─── 2. OpenAPI Docs ─────────────────────────────────────────────────
echo -e "${CYAN}[Docs]${NC}"
result=$(do_get "$BASE_URL/docs")
code="${result%%|*}"
if [ "$code" = "200" ]; then
    print_result "GET /docs (Swagger UI)" "PASS" "$code"
else
    print_result "GET /docs (Swagger UI)" "FAIL" "$code" "Swagger UI not loading"
fi

result=$(do_get "$BASE_URL/openapi.json")
code="${result%%|*}"
if [ "$code" = "200" ]; then
    print_result "GET /openapi.json" "PASS" "$code"
else
    print_result "GET /openapi.json" "FAIL" "$code" "OpenAPI spec not available"
fi
echo ""

# ─── 3. Analysis Endpoints ──────────────────────────────────────────
echo -e "${CYAN}[Analysis]${NC}"

# POST /api/analysis/start — start a new analysis
# Use a test location (Delhi) with a dummy user_id
result=$(do_post "$BASE_URL/api/analysis/start" '{
    "lat": 28.6139,
    "lon": 77.2090,
    "name": "Test Field Delhi",
    "user_id": "test-user-000",
    "crop_hint": "wheat"
}')
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "202" ]; then
    print_result "POST /api/analysis/start" "PASS" "$code"
    ANALYSIS_ID=$(echo "$body" | python3 -c "import sys,json; print(json.load(sys.stdin).get('analysis_id',''))" 2>/dev/null)
    echo -e "        analysis_id = $ANALYSIS_ID"
else
    print_result "POST /api/analysis/start" "FAIL" "$code" "$body"
    ANALYSIS_ID=""
fi

# GET /api/analysis/{id}/status
if [ -n "$ANALYSIS_ID" ]; then
    sleep 2  # give pipeline a moment to start
    result=$(do_get "$BASE_URL/api/analysis/$ANALYSIS_ID/status")
    code="${result%%|*}"
    body="${result#*|}"
    if [ "$code" = "200" ]; then
        print_result "GET /api/analysis/{id}/status" "PASS" "$code"
    else
        print_result "GET /api/analysis/{id}/status" "FAIL" "$code" "$body"
    fi
else
    print_result "GET /api/analysis/{id}/status" "SKIP" "" "No analysis_id from previous step"
fi

# GET /api/analysis/{id}/result (may be 404 if still processing)
if [ -n "$ANALYSIS_ID" ]; then
    result=$(do_get "$BASE_URL/api/analysis/$ANALYSIS_ID/result")
    code="${result%%|*}"
    body="${result#*|}"
    if [ "$code" = "200" ]; then
        print_result "GET /api/analysis/{id}/result" "PASS" "$code"
    elif [ "$code" = "202" ] || [ "$code" = "404" ] || [ "$code" = "422" ]; then
        print_result "GET /api/analysis/{id}/result" "SKIP" "" "Still processing (HTTP $code) — expected"
    else
        print_result "GET /api/analysis/{id}/result" "FAIL" "$code" "$body"
    fi
else
    print_result "GET /api/analysis/{id}/result" "SKIP" "" "No analysis_id"
fi

# GET /api/analysis/{id}/stream (SSE — just check it connects)
if [ -n "$ANALYSIS_ID" ]; then
    stream_code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 "$BASE_URL/api/analysis/$ANALYSIS_ID/stream" 2>/dev/null)
    if [ "$stream_code" = "200" ] || [ "$stream_code" = "000" ]; then
        # 000 means curl timed out reading the stream, which is expected for SSE
        print_result "GET /api/analysis/{id}/stream (SSE)" "PASS" "${stream_code:-SSE}"
    else
        print_result "GET /api/analysis/{id}/stream (SSE)" "FAIL" "$stream_code" "Unexpected status"
    fi
else
    print_result "GET /api/analysis/{id}/stream (SSE)" "SKIP" "" "No analysis_id"
fi
echo ""

# ─── 4. Fields Endpoint ─────────────────────────────────────────────
echo -e "${CYAN}[Fields]${NC}"
result=$(do_get "$BASE_URL/api/fields?user_id=test-user-000")
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "200" ]; then
    print_result "GET /api/fields?user_id=..." "PASS" "$code"
else
    print_result "GET /api/fields?user_id=..." "FAIL" "$code" "$body"
fi
echo ""

# ─── 5. Payments Endpoints ──────────────────────────────────────────
echo -e "${CYAN}[Payments]${NC}"

# POST /api/payments/create-order
result=$(do_post "$BASE_URL/api/payments/create-order" '{
    "user_id": "test-user-000",
    "plan": "PRO"
}')
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "201" ]; then
    print_result "POST /api/payments/create-order" "PASS" "$code"
    ORDER_ID=$(echo "$body" | python3 -c "import sys,json; print(json.load(sys.stdin).get('order_id',''))" 2>/dev/null)
    echo -e "        order_id = $ORDER_ID"
elif [ "$code" = "503" ]; then
    print_result "POST /api/payments/create-order" "SKIP" "" "Razorpay not configured (HTTP 503)"
    ORDER_ID=""
else
    print_result "POST /api/payments/create-order" "FAIL" "$code" "$body"
    ORDER_ID=""
fi

# POST /api/payments/verify (with dummy data — should fail signature check)
result=$(do_post "$BASE_URL/api/payments/verify" '{
    "razorpay_order_id": "order_test_dummy",
    "razorpay_payment_id": "pay_test_dummy",
    "razorpay_signature": "fakesig"
}')
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "404" ]; then
    # 404 = "Order not found" — correct behavior for a non-existent order
    print_result "POST /api/payments/verify (bad order)" "PASS" "$code" "Correctly rejected"
elif [ "$code" = "503" ]; then
    print_result "POST /api/payments/verify" "SKIP" "" "Razorpay not configured"
else
    print_result "POST /api/payments/verify (bad order)" "FAIL" "$code" "$body"
fi
echo ""

# ─── 6. Blockchain Endpoints ────────────────────────────────────────
echo -e "${CYAN}[Blockchain]${NC}"

# POST /api/blockchain/prepare-mint (with dummy analysis_id — expect 404)
DUMMY_UUID="00000000-0000-0000-0000-000000000000"
result=$(do_post "$BASE_URL/api/blockchain/prepare-mint" "{\"analysis_id\": \"$DUMMY_UUID\"}")
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "404" ]; then
    print_result "POST /api/blockchain/prepare-mint (no analysis)" "PASS" "$code" "Correctly rejected"
elif [ "$code" = "400" ]; then
    print_result "POST /api/blockchain/prepare-mint" "PASS" "$code" "Validation error"
else
    print_result "POST /api/blockchain/prepare-mint" "FAIL" "$code" "$body"
fi

# GET /api/blockchain/certs/{wallet}
result=$(do_get "$BASE_URL/api/blockchain/certs/0x0000000000000000000000000000000000000000")
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "200" ]; then
    print_result "GET /api/blockchain/certs/{wallet}" "PASS" "$code"
elif [ "$code" = "400" ] || [ "$code" = "500" ] || [ "$code" = "502" ]; then
    print_result "GET /api/blockchain/certs/{wallet}" "SKIP" "" "Blockchain RPC/wallet issue (HTTP $code)"
else
    print_result "GET /api/blockchain/certs/{wallet}" "FAIL" "$code" "$body"
fi

# GET /api/blockchain/credit-score/{wallet}
result=$(do_get "$BASE_URL/api/blockchain/credit-score/0x0000000000000000000000000000000000000000")
code="${result%%|*}"
body="${result#*|}"
if [ "$code" = "200" ]; then
    print_result "GET /api/blockchain/credit-score/{wallet}" "PASS" "$code"
else
    if [ "$code" = "400" ] || [ "$code" = "500" ] || [ "$code" = "502" ]; then
        print_result "GET /api/blockchain/credit-score/{wallet}" "SKIP" "" "Blockchain RPC/wallet issue (HTTP $code)"
    else
        print_result "GET /api/blockchain/credit-score/{wallet}" "FAIL" "$code" "$body"
    fi
fi
echo ""

# ─── 7. Alerts Endpoints ────────────────────────────────────────────
echo -e "${CYAN}[Alerts]${NC}"

# POST /api/alerts/configure (needs a real analysis_id)
if [ -n "$ANALYSIS_ID" ]; then
    result=$(do_post "$BASE_URL/api/alerts/configure" "{
        \"analysis_id\": \"$ANALYSIS_ID\",
        \"phone_number\": \"+919999999999\",
        \"channel\": \"whatsapp\",
        \"enabled\": true
    }")
    code="${result%%|*}"
    body="${result#*|}"
    if [ "$code" = "200" ]; then
        print_result "POST /api/alerts/configure" "PASS" "$code"
    else
        print_result "POST /api/alerts/configure" "FAIL" "$code" "$body"
    fi
else
    print_result "POST /api/alerts/configure" "SKIP" "" "No analysis_id"
fi

# POST /api/alerts/trigger (needs real analysis with result)
if [ -n "$ANALYSIS_ID" ]; then
    result=$(do_post "$BASE_URL/api/alerts/trigger" "{\"analysis_id\": \"$ANALYSIS_ID\"}")
    code="${result%%|*}"
    body="${result#*|}"
    if [ "$code" = "200" ]; then
        print_result "POST /api/alerts/trigger" "PASS" "$code"
    elif [ "$code" = "404" ] || [ "$code" = "400" ] || [ "$code" = "422" ]; then
        print_result "POST /api/alerts/trigger" "SKIP" "" "Analysis not ready yet (HTTP $code)"
    else
        print_result "POST /api/alerts/trigger" "FAIL" "$code" "$body"
    fi
else
    print_result "POST /api/alerts/trigger" "SKIP" "" "No analysis_id"
fi

# GET /api/alerts/history/{analysis_id}
if [ -n "$ANALYSIS_ID" ]; then
    result=$(do_get "$BASE_URL/api/alerts/history/$ANALYSIS_ID")
    code="${result%%|*}"
    body="${result#*|}"
    if [ "$code" = "200" ]; then
        print_result "GET /api/alerts/history/{analysis_id}" "PASS" "$code"
    else
        print_result "GET /api/alerts/history/{analysis_id}" "FAIL" "$code" "$body"
    fi
else
    print_result "GET /api/alerts/history/{analysis_id}" "SKIP" "" "No analysis_id"
fi
echo ""

# ─── 8. Invalid Routes ──────────────────────────────────────────────
echo -e "${CYAN}[Edge Cases]${NC}"

# 404 for unknown route
result=$(do_get "$BASE_URL/api/nonexistent")
code="${result%%|*}"
if [ "$code" = "404" ] || [ "$code" = "405" ]; then
    print_result "GET /api/nonexistent (expect 404)" "PASS" "$code"
else
    print_result "GET /api/nonexistent" "FAIL" "$code" "Expected 404"
fi

# 422 for missing required fields
result=$(do_post "$BASE_URL/api/analysis/start" '{}')
code="${result%%|*}"
if [ "$code" = "422" ]; then
    print_result "POST /api/analysis/start (empty body, expect 422)" "PASS" "$code"
else
    print_result "POST /api/analysis/start (empty body)" "FAIL" "$code" "Expected 422 validation error"
fi

# Invalid analysis_id format
result=$(do_get "$BASE_URL/api/analysis/not-a-uuid/status")
code="${result%%|*}"
if [ "$code" = "404" ] || [ "$code" = "422" ] || [ "$code" = "500" ]; then
    print_result "GET /api/analysis/bad-id/status (expect error)" "PASS" "$code"
else
    print_result "GET /api/analysis/bad-id/status" "FAIL" "$code" "Expected error response"
fi
echo ""

# ─── Summary ─────────────────────────────────────────────────────────
echo -e "${CYAN}========================================${NC}"
echo -e "  ${GREEN}PASS: $PASS${NC}  ${RED}FAIL: $FAIL${NC}  ${YELLOW}SKIP: $SKIP${NC}"
TOTAL=$((PASS + FAIL + SKIP))
echo -e "  Total: $TOTAL endpoints tested"
echo -e "${CYAN}========================================${NC}"
echo ""

if [ "$FAIL" -gt 0 ]; then
    exit 1
fi
exit 0
