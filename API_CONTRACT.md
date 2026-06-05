# FieldMind API Contract

**Base URL:** `http://localhost:8000` (dev) | `https://api.fieldmind.in` (prod)

**Auth:** All endpoints except `/api/payments/verify` require `Authorization: Bearer <token>` header.

**Content-Type:** `application/json` unless noted otherwise.

---

## 1. POST /api/analysis/start

Start a new field analysis.

**Request:**

```json
{
  "lat": 28.6139,
  "lon": 77.209,
  "polygon": {
    "type": "Polygon",
    "coordinates": [[[77.2, 28.6], [77.21, 28.6], [77.21, 28.61], [77.2, 28.61], [77.2, 28.6]]]
  },
  "name": "North Field Block A",
  "user_id": "usr_abc123",
  "crop_hint": "wheat",
  "irrigation_type": "drip",
  "soil_hint": "alluvial"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `lat` | float | yes | Latitude of field center |
| `lon` | float | yes | Longitude of field center |
| `polygon` | GeoJSON Polygon | no | Field boundary. If omitted, a 1 km² default AOI is used. |
| `name` | string | no | Human-readable field name |
| `user_id` | string | yes | Authenticated user ID |
| `crop_hint` | string | no | Expected crop (helps classifier) |
| `irrigation_type` | string | no | `"drip"`, `"flood"`, `"sprinkler"`, `"rainfed"` |
| `soil_hint` | string | no | Known soil type |

**Response:** `202 Accepted`

```json
{
  "analysis_id": "ana_7f3k9x",
  "status": "processing"
}
```

---

## 2. GET /api/analysis/{id}/status

Poll the progress of a running analysis.

**Response:** `200 OK`

```json
{
  "step": 3,
  "progress_pct": 37,
  "satellite_images_processed": 12,
  "weather_records": 365,
  "soil_points": 4
}
```

| Field | Type | Description |
|-------|------|-------------|
| `step` | int (1–8) | Current pipeline step |
| `progress_pct` | int (0–100) | Overall completion |
| `satellite_images_processed` | int | Sentinel/Landsat scenes ingested |
| `weather_records` | int | Daily weather rows fetched |
| `soil_points` | int | SoilGrids sample points queried |

Pipeline steps: 1 = Satellite fetch, 2 = Index computation, 3 = Weather fetch, 4 = Soil fetch, 5 = Crop classification, 6 = Health scoring, 7 = Yield forecast, 8 = Report generation.

---

## 3. GET /api/analysis/{id}/stream

Real-time progress via Server-Sent Events.

**Headers:** `Accept: text/event-stream`

**Response:** `200 OK` (chunked, `text/event-stream`)

```
event: progress
data: {"step": 1, "message": "Fetching Sentinel-2 imagery…", "progress_pct": 5}

event: progress
data: {"step": 2, "message": "Computing NDVI, NDWI, EVI indices…", "progress_pct": 20}

event: progress
data: {"step": 8, "message": "Report ready", "progress_pct": 100}

event: done
data: {"analysis_id": "ana_7f3k9x"}
```

---

## 4. GET /api/analysis/{id}/result

Fetch the full analysis report. Returns `404` if still processing, `200` when complete.

**Response:** `200 OK`

```json
{
  "analysis_id": "ana_7f3k9x",
  "field_name": "North Field Block A",
  "lat": 28.6139,
  "lon": 77.209,
  "created_at": "2026-03-07T10:30:00Z",

  "satellite": {
    "ndvi_heatmap_tiles": [
      "data:image/png;base64,iVBORw0KGgo..."
    ],
    "ndvi_timeseries": [
      { "date": "2026-01-01", "value": 0.32 },
      { "date": "2026-01-11", "value": 0.41 },
      { "date": "2026-02-01", "value": 0.58 }
    ],
    "indices": {
      "ndvi": 0.62,
      "ndwi": 0.18,
      "ndre": 0.34,
      "evi": 0.48,
      "savi": 0.55,
      "moisture": 0.21,
      "bsi": 0.12,
      "nbr": 0.41
    },
    "sar_data": {
      "vh_timeseries": [
        { "date": "2026-02-15", "value": -14.2 },
        { "date": "2026-02-27", "value": -12.8 }
      ],
      "waterlogging_detected": false
    }
  },

  "weather": {
    "history": [
      {
        "date": "2026-03-06",
        "temp_max": 32.4,
        "temp_min": 18.1,
        "precipitation": 0.0,
        "humidity": 42,
        "et0": 4.8,
        "soil_moisture": 0.28
      }
    ],
    "forecast_7day": [
      {
        "date": "2026-03-08",
        "temp_max": 33.0,
        "temp_min": 19.2,
        "precipitation": 0.0,
        "humidity": 38,
        "et0": 5.1,
        "soil_moisture": 0.25
      }
    ],
    "indices": {
      "cumulative_rain_30d": 12.4,
      "gdd": 845.0,
      "drought_days": 8,
      "heat_stress_days": 2,
      "water_balance": -18.3
    }
  },

  "soil": {
    "profile": [
      {
        "depth": "0-5cm",
        "clay_pct": 28.0,
        "sand_pct": 35.0,
        "organic_carbon": 1.2,
        "ph": 7.1,
        "cec": 18.5,
        "nitrogen": 0.08,
        "bulk_density": 1.35
      },
      {
        "depth": "5-15cm",
        "clay_pct": 30.0,
        "sand_pct": 33.0,
        "organic_carbon": 0.9,
        "ph": 7.3,
        "cec": 17.2,
        "nitrogen": 0.06,
        "bulk_density": 1.40
      }
    ],
    "classification": "Inceptisol – Alluvial Clay Loam",
    "health_score": 68,
    "water_holding_capacity": 0.18,
    "limiting_factors": [
      "Low organic carbon below 15 cm",
      "Marginal nitrogen levels"
    ],
    "recommendations": [
      "Apply 2 tonnes/acre FYM before next sowing",
      "Consider green manuring with dhaincha in kharif"
    ]
  },

  "crop": {
    "type": "wheat",
    "confidence": 0.92,
    "season": "rabi",
    "growth_stage": "grain_filling",
    "stage_progress_pct": 65.0,
    "days_after_sowing": 105,
    "harvest_window": {
      "start": "2026-03-25",
      "end": "2026-04-10"
    }
  },

  "health": {
    "score": 72,
    "grade": "B",
    "component_scores": {
      "spectral": 78,
      "weather_stress": 65,
      "soil_health": 68,
      "pest_risk": 80
    },
    "stress_events": [
      {
        "date": "2026-02-20",
        "severity": "moderate",
        "type": "water_stress",
        "source": "satellite+weather",
        "description": "NDWI dropped below 0.10 during 8-day dry spell",
        "affected_quadrant": "NE",
        "evidence": "NDWI: 0.08, Precip last 10d: 0mm",
        "recommendation": "Irrigate NE quadrant immediately (25mm)",
        "urgency": "high"
      }
    ],
    "trend": "stable",
    "primary_concern": "Moisture deficit in NE quadrant",
    "risk_factors": [
      "Below-average rainfall this month",
      "Terminal heat stress possible if max temp exceeds 35°C"
    ]
  },

  "forecast": {
    "yield_tonnes_per_ha": 4.2,
    "yield_quintals_per_ha": 42.0,
    "confidence_interval": {
      "low": 3.6,
      "high": 4.8
    },
    "yield_percentile": 62.0,
    "harvest_window": {
      "optimal_start": "2026-03-28",
      "optimal_end": "2026-04-05"
    },
    "risk_factors": [
      {
        "factor": "Terminal heat stress",
        "impact": "Up to 15% yield loss if temp > 35°C during grain filling",
        "mitigation": "Light irrigation to reduce canopy temperature"
      },
      {
        "factor": "Delayed harvest",
        "impact": "Grain shattering risk increases after Apr 10",
        "mitigation": "Arrange combine harvester by Mar 25"
      }
    ]
  },

  "market": {
    "modal_price_per_quintal": 2450.0,
    "msp": 2275.0,
    "price_trend": "rising",
    "revenue_per_hectare": 102900.0,
    "best_mandi": {
      "name": "Azadpur Mandi, Delhi",
      "price": 2580.0
    }
  },

  "action_plan": {
    "immediate": [
      {
        "action": "Irrigate NE quadrant",
        "reason": "NDWI below threshold, 8 drought days",
        "deadline": "2026-03-08",
        "cost_inr": 800
      }
    ],
    "this_week": [
      {
        "action": "Scout for aphids in southern rows",
        "reason": "Humidity + temperature favorable for aphid population growth"
      }
    ],
    "upcoming": [
      {
        "action": "Arrange combine harvester",
        "reason": "Optimal harvest window begins Mar 28",
        "when": "2026-03-20"
      }
    ],
    "irrigation": {
      "next_date": "2026-03-08",
      "amount_mm": 25
    },
    "fertilizer": {
      "type": "Urea top-dress",
      "quantity_kg_per_acre": 20,
      "timing": "Skip – grain filling stage, nitrogen window closed"
    },
    "harvest": {
      "date_range": "2026-03-28 to 2026-04-05",
      "market_note": "Prices rising; sell within 2 weeks of harvest for best return"
    }
  },

  "narrative": {
    "en": "Your wheat field is in the grain filling stage at 72% health. The northeast section shows moisture stress after an 8-day dry spell — irrigate with 25mm immediately. Overall yield forecast is 42 quintals/hectare, above the district average. Wheat prices are trending upward at ₹2,450/quintal. Harvest between March 28 and April 5 for optimal grain quality.",
    "hi": "आपका गेहूं का खेत दाना भरने की अवस्था में है, स्वास्थ्य स्कोर 72% है। उत्तर-पूर्वी हिस्से में 8 दिन की सूखी अवधि के बाद नमी की कमी दिख रही है — तुरंत 25mm सिंचाई करें। उपज का अनुमान 42 क्विंटल/हेक्टेयर है, जो जिले के औसत से अधिक है। गेहूं की कीमत ₹2,450/क्विंटल पर बढ़ रही है। सर्वोत्तम दाने की गुणवत्ता के लिए 28 मार्च से 5 अप्रैल के बीच कटाई करें।",
    "one_liner": "Wheat at 72% health — irrigate NE quadrant now, harvest by Apr 5",
    "severity": "caution"
  },

  "data_sources": {
    "satellite": true,
    "weather": true,
    "soil": true,
    "crop_calendar": true,
    "market": true
  }
}
```

---

## 5. GET /api/fields?user_id={id}

List all analyzed fields for a user.

**Response:** `200 OK`

```json
[
  {
    "analysis_id": "ana_7f3k9x",
    "field_name": "North Field Block A",
    "lat": 28.6139,
    "lon": 77.209,
    "last_analyzed": "2026-03-07T10:30:00Z",
    "health_score": 72,
    "crop_type": "wheat",
    "growth_stage": "grain_filling",
    "fieldcert_status": "minted"
  },
  {
    "analysis_id": "ana_2m8p1q",
    "field_name": "South Plot",
    "lat": 28.5921,
    "lon": 77.215,
    "last_analyzed": "2026-02-20T08:15:00Z",
    "health_score": 85,
    "crop_type": "mustard",
    "growth_stage": "maturity",
    "fieldcert_status": "none"
  }
]
```

| Field | Type | Description |
|-------|------|-------------|
| `analysis_id` | string | Unique analysis identifier |
| `field_name` | string | User-given name or auto-generated |
| `lat` | float | Latitude |
| `lon` | float | Longitude |
| `last_analyzed` | ISO 8601 | Timestamp of last analysis |
| `health_score` | int (0–100) | Latest health score |
| `crop_type` | string | Detected or user-provided crop |
| `growth_stage` | string | Current phenological stage |
| `fieldcert_status` | string | `"none"`, `"pending"`, `"minted"` |

---

## 6. POST /api/payments/create-order

Create a Razorpay order for PRO plan upgrade.

**Request:**

```json
{
  "user_id": "usr_abc123",
  "plan": "PRO"
}
```

**Response:** `201 Created`

```json
{
  "order_id": "order_LkZm3s8dGhYa1b",
  "amount": 49900,
  "currency": "INR"
}
```

| Field | Type | Description |
|-------|------|-------------|
| `order_id` | string | Razorpay order ID |
| `amount` | int | Amount in paise (49900 = ₹499) |
| `currency` | string | Always `"INR"` |

---

## 7. POST /api/payments/verify

Verify a completed Razorpay payment.

**Request:**

```json
{
  "razorpay_order_id": "order_LkZm3s8dGhYa1b",
  "razorpay_payment_id": "pay_FgR7a4x9Eq0Z2b",
  "razorpay_signature": "d5b2d04c63c2e6bc5b2c9a1f..."
}
```

**Response:** `200 OK`

```json
{
  "verified": true,
  "plan": "PRO"
}
```

**Error:** `400 Bad Request`

```json
{
  "verified": false,
  "plan": null
}
```

---

## 8. POST /api/alerts/configure

Set up automated alerts for a field.

**Request:**

```json
{
  "analysis_id": "ana_7f3k9x",
  "phone_number": "+919876543210",
  "channel": "whatsapp",
  "enabled": true
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `analysis_id` | string | yes | Field to monitor |
| `phone_number` | string | yes | E.164 format |
| `channel` | string | yes | `"whatsapp"` or `"telegram"` |
| `enabled` | bool | yes | Toggle alerts on/off |

**Response:** `200 OK`

```json
{
  "id": "alert_cfg_x9k2",
  "status": "configured"
}
```

---

## 9. POST /api/alerts/trigger

Manually trigger an alert for a field (re-sends latest report summary).

**Request:**

```json
{
  "analysis_id": "ana_7f3k9x"
}
```

**Response:** `200 OK`

```json
{
  "alert_id": "alert_m3p7q",
  "status": "sent"
}
```

---

## 10. GET /api/alerts/history/{analysis_id}

Get alert history for a field.

**Response:** `200 OK`

```json
[
  {
    "alert_id": "alert_m3p7q",
    "sent_at": "2026-03-07T11:00:00Z",
    "channel": "whatsapp",
    "severity": "caution",
    "message_preview": "Wheat at 72% health — irrigate NE quadrant now"
  },
  {
    "alert_id": "alert_k2n5r",
    "sent_at": "2026-02-28T07:30:00Z",
    "channel": "whatsapp",
    "severity": "good",
    "message_preview": "Field health improved to 78% after recent rain"
  }
]
```

---

## 11. POST /api/blockchain/prepare-mint

Prepare FieldCert NFT data for on-chain minting. The frontend calls the contract directly using the returned data.

**Request:**

```json
{
  "analysis_id": "ana_7f3k9x"
}
```

**Response:** `200 OK`

```json
{
  "ipfs_url": "ipfs://QmXoypizjW3WknFiJnKLwHCnL72vedxjQkDDP1mXWo6uco",
  "contract_address": "0x1234567890abcdef1234567890abcdef12345678",
  "contract_abi": [
    {
      "name": "mintFieldCert",
      "type": "function",
      "inputs": [
        { "name": "to", "type": "address" },
        { "name": "certData", "type": "bytes" }
      ],
      "outputs": [{ "name": "tokenId", "type": "uint256" }]
    }
  ],
  "encoded_cert_data": "0x00000000000000000000..."
}
```

---

## 12. GET /api/blockchain/certs/{wallet_address}

List all FieldCert NFTs owned by a wallet.

**Response:** `200 OK`

```json
[
  {
    "token_id": 42,
    "field_name": "North Field Block A",
    "health_score": 72,
    "crop_type": "wheat",
    "season": "rabi_2025-26",
    "minted_at": "2026-03-07T12:00:00Z",
    "etherscan_url": "https://sepolia.etherscan.io/tx/0xabc123..."
  }
]
```

---

## 13. GET /api/blockchain/credit-score/{wallet_address}

Compute an on-chain farming credit score from historical FieldCerts.

**Response:** `200 OK`

```json
{
  "score": 720,
  "num_seasons": 4,
  "avg_health": 76.5
}
```

| Field | Type | Description |
|-------|------|-------------|
| `score` | int (0–1000) | Composite farming credit score |
| `num_seasons` | int | Number of minted FieldCerts |
| `avg_health` | float | Average health score across seasons |

---

## Error Format

All errors follow a consistent shape:

```json
{
  "detail": "Analysis not found",
  "code": "NOT_FOUND",
  "status": 404
}
```

| HTTP Status | Code | When |
|-------------|------|------|
| 400 | `VALIDATION_ERROR` | Invalid request body |
| 401 | `UNAUTHORIZED` | Missing or invalid token |
| 403 | `PLAN_REQUIRED` | PRO-only endpoint on free plan |
| 404 | `NOT_FOUND` | Resource does not exist |
| 409 | `ALREADY_EXISTS` | Duplicate alert config |
| 422 | `PROCESSING` | Result requested before analysis is complete |
| 429 | `RATE_LIMITED` | Too many requests |
| 500 | `INTERNAL_ERROR` | Server error |
