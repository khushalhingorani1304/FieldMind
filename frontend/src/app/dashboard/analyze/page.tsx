"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { MapPin, Navigation, Search, ChevronDown } from "lucide-react";
import { getBackendUrl } from "@/lib/backend";

// ── Dynamic map import (no SSR) ───────────────────────────────────────────────

const FieldMap = dynamic(() => import("@/components/dashboard/FieldMap"), {
    ssr: false,
    loading: () => (
        <div style={{
            width: "100%", height: "100%",
            display: "flex", alignItems: "center", justifyContent: "center",
            background: "rgba(0,0,0,0.3)", color: "rgba(255,255,255,0.4)",
            fontSize: "0.85rem", gap: "8px",
        }}>
            <div className="auth-spinner" style={{ width: 20, height: 20 }} />
            Loading map…
        </div>
    ),
});

// ── Constants ─────────────────────────────────────────────────────────────────

const INDIA_BOUNDS = { latMin: 6, latMax: 38, lonMin: 68, lonMax: 98 };

const CROP_OPTIONS = [
    { value: "", label: "Auto-detect" },
    { value: "wheat", label: "Wheat" },
    { value: "rice", label: "Rice" },
    { value: "sugarcane", label: "Sugarcane" },
    { value: "cotton", label: "Cotton" },
    { value: "mustard", label: "Mustard" },
    { value: "soybean", label: "Soybean" },
    { value: "maize", label: "Maize" },
    { value: "groundnut", label: "Groundnut" },
];

const IRRIGATION_OPTIONS = [
    { value: "", label: "Unknown" },
    { value: "rainfed", label: "Rainfed" },
    { value: "canal", label: "Canal" },
    { value: "borewell", label: "Borewell" },
    { value: "drip", label: "Drip" },
    { value: "sprinkler", label: "Sprinkler" },
];

const SOIL_OPTIONS = [
    { value: "", label: "Auto-detect from SoilGrids" },
    { value: "alluvial", label: "Alluvial" },
    { value: "black_cotton", label: "Black Cotton" },
    { value: "red", label: "Red" },
    { value: "laterite", label: "Laterite" },
];

// ── Types ─────────────────────────────────────────────────────────────────────

interface VillageSuggestion {
    lat: string;
    lon: string;
    display_name: string;
}

// ── Mock analysis data (used as fallback when backend is unavailable) ─────────

function generateMockResult(lat: number, lon: number, cropHint: string, fieldName: string) {
    const today = new Date();
    const fmt = (d: Date) => d.toISOString().split("T")[0];
    const daysAgo = (n: number) => { const d = new Date(today); d.setDate(d.getDate() - n); return fmt(d); };
    const daysFromNow = (n: number) => { const d = new Date(today); d.setDate(d.getDate() + n); return fmt(d); };

    const crop = cropHint || "wheat";
    const ndviBase = 0.55 + Math.random() * 0.2;

    // Generate 12 months of NDVI timeseries
    const ndviTs = Array.from({ length: 24 }, (_, i) => ({
        date: daysAgo(360 - i * 15),
        value: Math.max(0.1, Math.min(0.95, ndviBase + Math.sin(i / 4) * 0.15 + (Math.random() - 0.5) * 0.05)),
    }));

    // 30-day weather history
    const weatherHistory = Array.from({ length: 30 }, (_, i) => ({
        date: daysAgo(30 - i),
        temp_max: 28 + Math.random() * 8,
        temp_min: 14 + Math.random() * 6,
        precipitation: Math.random() > 0.7 ? Math.random() * 20 : 0,
        humidity: 55 + Math.random() * 25,
        et0: 3 + Math.random() * 3,
        soil_moisture: 0.25 + Math.random() * 0.15,
    }));

    // 7-day forecast
    const forecast7 = Array.from({ length: 7 }, (_, i) => ({
        date: daysFromNow(i + 1),
        temp_max: 30 + Math.random() * 6,
        temp_min: 16 + Math.random() * 5,
        precipitation: Math.random() > 0.75 ? Math.random() * 15 : 0,
        humidity: 50 + Math.random() * 30,
        et0: 3.5 + Math.random() * 2.5,
        soil_moisture: 0.22 + Math.random() * 0.18,
    }));

    const healthScore = 62 + Math.floor(Math.random() * 20);

    return {
        location: { lat, lon, polygon: null },
        satellite: {
            ndvi_heatmap_tiles: [],
            ndvi_timeseries: ndviTs,
            indices: { ndvi: ndviBase + 0.1, ndwi: -0.05 + Math.random() * 0.2, ndre: 0.2 + Math.random() * 0.15, evi: 0.3 + Math.random() * 0.2, moisture: 0.15 + Math.random() * 0.1, bsi: -0.1 + Math.random() * 0.1 },
            image_count: 18 + Math.floor(Math.random() * 10),
            sar_data: { vh_timeseries: ndviTs.slice(-8).map(p => ({ date: p.date, value: -12 + Math.random() * 4 })), waterlogging_detected: false },
        },
        crop: {
            type: crop, confidence: 0.78 + Math.random() * 0.15, season: "rabi",
            growth_stage: "grain_filling", stage_progress_pct: 60 + Math.floor(Math.random() * 20),
            days_after_sowing: 85 + Math.floor(Math.random() * 20),
            harvest_window: { start: daysFromNow(25), end: daysFromNow(40) },
        },
        health: {
            score: healthScore,
            grade: healthScore >= 80 ? "B+" : healthScore >= 70 ? "B" : "C",
            component_scores: { spectral: 65 + Math.floor(Math.random() * 20), weather_stress: 60 + Math.floor(Math.random() * 25), soil_health: 55 + Math.floor(Math.random() * 25), pest_risk: 70 + Math.floor(Math.random() * 20) },
            stress_events: [
                { type: "water_stress", severity: "moderate", date: daysAgo(5), description: "Soil moisture deficit detected in recent imagery" },
            ],
            trend: "stable", primary_concern: "Moderate water stress detected",
            risk_factors: ["Below-average rainfall in last 15 days", "Rising temperatures may accelerate ET"],
        },
        forecast: {
            yield_quintals_per_ha: 38 + Math.floor(Math.random() * 12),
            yield_tonnes_per_ha: (38 + Math.floor(Math.random() * 12)) / 10,
            confidence_interval: { low: 32, high: 48 },
            yield_percentile: 55 + Math.floor(Math.random() * 25),
            harvest_window: { optimal_start: daysFromNow(25), optimal_end: daysFromNow(40) },
        },
        narrative: {
            en: `Your ${crop} field near ${fieldName || "the selected location"} shows ${healthScore >= 75 ? "healthy" : "moderate"} growth at the grain-filling stage. NDVI values indicate ${healthScore >= 75 ? "good" : "adequate"} canopy coverage. Recent weather has been ${weatherHistory.filter(d => d.precipitation > 0).length > 10 ? "wet" : "relatively dry"}, and soil moisture levels are ${healthScore >= 70 ? "adequate" : "slightly below optimal"}. Consider light irrigation in the next 5-7 days if no rain is forecasted. Overall yield potential remains on track with district averages.`,
            hi: `आपका ${crop} खेत अनाज भरने की अवस्था में ${healthScore >= 75 ? "स्वस्थ" : "मध्यम"} विकास दिखा रहा है। NDVI मान ${healthScore >= 75 ? "अच्छे" : "पर्याप्त"} छत्र कवरेज का संकेत देते हैं। यदि अगले 5-7 दिनों में बारिश का पूर्वानुमान नहीं है तो हल्की सिंचाई पर विचार करें।`,
            one_liner: `Health ${healthScore}/100 — ${crop} at grain-filling, ${healthScore >= 75 ? "on track" : "needs attention"}`,
            severity: (healthScore >= 80 ? "good" : healthScore >= 60 ? "caution" : "warning") as "good" | "caution" | "warning",
        },
        action_plan: {
            immediate: [
                { action: "Check soil moisture at 15cm depth", reason: "Recent dry spell may have reduced root-zone moisture", deadline: daysFromNow(2), cost_inr: 0 },
                { action: "Apply light irrigation (30mm)", reason: "Forecast shows no rain for 5 days during critical grain-filling", deadline: daysFromNow(3), cost_inr: 500 },
            ],
            this_week: [
                { action: "Scout for aphids on leaf undersides", reason: "Temperature and humidity favor aphid population growth" },
                { action: "Plan harvesting logistics", reason: "Crop approaching physiological maturity in 3-4 weeks" },
            ],
            irrigation: { next_date: daysFromNow(3), amount_mm: 30 },
            fertilizer: { type: "Foliar Urea Spray (2%)", quantity_kg_per_acre: 4, timing: "Early morning or late evening" },
        },
        market: {
            modal_price_per_quintal: 2200 + Math.floor(Math.random() * 300),
            msp: 2275, price_trend: "stable",
            revenue_per_hectare: 85000 + Math.floor(Math.random() * 20000),
            best_mandi: null,
        },
        weather: {
            history: weatherHistory,
            forecast_7day: forecast7,
            indices: { cumulative_rain_30d: weatherHistory.reduce((s, d) => s + d.precipitation, 0), gdd: 1400 + Math.floor(Math.random() * 300), drought_days: 3 + Math.floor(Math.random() * 5), heat_stress_days: Math.floor(Math.random() * 3), water_balance: -10 + Math.random() * 30 },
        },
        soil: {
            health_score: 58 + Math.floor(Math.random() * 20),
            classification: "alluvial",
            profile: [
                { depth: "0-5cm", clay_pct: 22, sand_pct: 45, organic_carbon: 0.8, ph: 7.2, cec: 18, nitrogen: 180, bulk_density: 1.35 },
                { depth: "5-15cm", clay_pct: 25, sand_pct: 42, organic_carbon: 0.6, ph: 7.4, cec: 20, nitrogen: 150, bulk_density: 1.40 },
                { depth: "15-30cm", clay_pct: 28, sand_pct: 38, organic_carbon: 0.4, ph: 7.5, cec: 22, nitrogen: 120, bulk_density: 1.45 },
                { depth: "30-60cm", clay_pct: 30, sand_pct: 35, organic_carbon: 0.3, ph: 7.6, cec: 24, nitrogen: 90, bulk_density: 1.50 },
            ],
            water_holding_capacity: 145 + Math.floor(Math.random() * 40),
            limiting_factors: ["Low organic carbon in subsoil", "Slightly alkaline pH"],
            recommendations: ["Add 2-3 tonnes/acre FYM before next sowing", "Consider green manuring with dhaincha in kharif"],
        },
        _mock: true,
    };
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SelectField({ label, value, onChange, options }: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    options: { value: string; label: string }[];
}) {
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
            <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "rgba(255,255,255,0.5)", letterSpacing: "0.03em" }}>
                {label}
            </label>
            <div style={{ position: "relative" }}>
                <select
                    value={value}
                    onChange={e => onChange(e.target.value)}
                    style={{
                        width: "100%", appearance: "none",
                        padding: "8px 32px 8px 12px",
                        background: "rgba(255,255,255,0.04)",
                        border: "1px solid rgba(255,255,255,0.12)",
                        borderRadius: "8px", color: "#FEFDFB",
                        fontSize: "0.85rem", fontFamily: "var(--sans)",
                        cursor: "pointer", outline: "none",
                    }}
                >
                    {options.map(o => <option key={o.value} value={o.value} style={{ background: "#0B3D2E" }}>{o.label}</option>)}
                </select>
                <ChevronDown size={14} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", color: "rgba(255,255,255,0.4)", pointerEvents: "none" }} />
            </div>
        </div>
    );
}

function InputField({ label, value, onChange, placeholder, error, type = "text" }: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
    error?: string;
    type?: string;
}) {
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
            <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "rgba(255,255,255,0.5)", letterSpacing: "0.03em" }}>
                {label}
            </label>
            <input
                type={type}
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                style={{
                    padding: "8px 12px",
                    background: "rgba(255,255,255,0.04)",
                    border: `1px solid ${error ? "rgba(255,100,100,0.4)" : "rgba(255,255,255,0.12)"}`,
                    borderRadius: "8px", color: "#FEFDFB",
                    fontSize: "0.85rem", fontFamily: "var(--sans)", outline: "none",
                }}
                onFocus={e => { e.target.style.borderColor = "rgba(212,168,83,0.4)"; }}
                onBlur={e => { e.target.style.borderColor = error ? "rgba(255,100,100,0.4)" : "rgba(255,255,255,0.12)"; }}
            />
            {error && <span style={{ fontSize: "0.7rem", color: "rgba(255,100,100,0.85)" }}>{error}</span>}
        </div>
    );
}

// ── Spinner overlay ──────────────────────────────────────────────────────────

function SpinnerOverlay({ analysisId }: { analysisId: string }) {
    const router = useRouter();
    const [done, setDone] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setDone(true), 60000);
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (done) {
            router.push(`/dashboard/analysis/${analysisId}`);
        }
    }, [done, analysisId, router]);

    return (
        <div style={{
            position: "fixed", inset: 0, zIndex: 2000,
            background: "rgba(7,42,31,0.97)", backdropFilter: "blur(12px)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontFamily: "var(--sans)",
        }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "1.5rem" }}>
                <div style={{
                    width: 56, height: 56,
                    border: "4px solid rgba(255,255,255,0.1)",
                    borderTopColor: "#10b981",
                    borderRadius: "50%",
                    animation: "spin 1s linear infinite",
                }} />
                <h2 style={{ color: "#FEFDFB", fontFamily: "var(--serif)", fontSize: "1.6rem", margin: 0 }}>
                    Analyzing Your Field
                </h2>
                <p style={{ color: "rgba(255,255,255,0.45)", fontSize: "0.85rem", margin: 0 }}>
                    This may take up to a minute…
                </p>
            </div>
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AnalyzePage() {
    const { user } = useCurrentUser();

    // GPS state
    const [lat, setLat] = useState("");
    const [lon, setLon] = useState("");
    const [latError, setLatError] = useState("");
    const [lonError, setLonError] = useState("");
    const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
    const [reverseGeocode, setReverseGeocode] = useState("");
    const [geoLoading, setGeoLoading] = useState(false);

    // Village search
    const [villageQuery, setVillageQuery] = useState("");
    const [villageSuggestions, setVillageSuggestions] = useState<VillageSuggestion[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const villageDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Polygon
    const [polygon, setPolygon] = useState<[number, number][] | null>(null);
    const [areaHa, setAreaHa] = useState<number | null>(null);
    const [areaError, setAreaError] = useState("");

    // Field details
    const [fieldName, setFieldName] = useState("");
    const [cropHint, setCropHint] = useState("");
    const [irrigationType, setIrrigationType] = useState("");
    const [soilHint, setSoilHint] = useState("");

    // Analysis state
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [analysisId, setAnalysisId] = useState<string | null>(null);

    // ── Derived values ────────────────────────────────────────────────────────

    const latNum = parseFloat(lat);
    const lonNum = parseFloat(lon);
    const latValid = !isNaN(latNum) && latNum >= INDIA_BOUNDS.latMin && latNum <= INDIA_BOUNDS.latMax;
    const lonValid = !isNaN(lonNum) && lonNum >= INDIA_BOUNDS.lonMin && lonNum <= INDIA_BOUNDS.lonMax;

    // ── Reverse geocode ───────────────────────────────────────────────────────

    const doReverseGeocode = useCallback(async (la: number, lo: number) => {
        try {
            const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?lat=${la}&lon=${lo}&format=json`,
                { headers: { "Accept-Language": "en" } }
            );
            const data = await res.json();
            const addr = data.address || {};
            const parts = [addr.village || addr.town || addr.suburb, addr.district || addr.county, addr.state].filter(Boolean);
            setReverseGeocode(parts.slice(0, 2).join(", "));
        } catch { setReverseGeocode(""); }
    }, []);

    // Trigger reverse geocode when valid coords change
    useEffect(() => {
        if (latValid && lonValid) doReverseGeocode(latNum, lonNum);
        else setReverseGeocode("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lat, lon]);

    // ── Map click handler ─────────────────────────────────────────────────────

    const handleMapClick = useCallback((la: number, lo: number) => {
        setLat(la.toFixed(4));
        setLon(lo.toFixed(4));
        setLatError("");
        setLonError("");
    }, []);

    // ── "Use my location" ─────────────────────────────────────────────────────

    const handleGeolocate = () => {
        if (!navigator.geolocation) return;
        setGeoLoading(true);
        navigator.geolocation.getCurrentPosition(
            pos => {
                setLat(pos.coords.latitude.toFixed(4));
                setLon(pos.coords.longitude.toFixed(4));
                setGpsAccuracy(Math.round(pos.coords.accuracy));
                setLatError("");
                setLonError("");
                setGeoLoading(false);
            },
            () => setGeoLoading(false),
            { enableHighAccuracy: true, timeout: 10000 }
        );
    };

    // ── Village autocomplete ──────────────────────────────────────────────────

    useEffect(() => {
        if (villageQuery.length < 3) { setVillageSuggestions([]); return; }
        if (villageDebounce.current) clearTimeout(villageDebounce.current);
        villageDebounce.current = setTimeout(async () => {
            try {
                const res = await fetch(
                    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(villageQuery)}&countrycodes=in&format=json&limit=5`,
                    { headers: { "Accept-Language": "en" } }
                );
                const data: VillageSuggestion[] = await res.json();
                setVillageSuggestions(data);
                setShowSuggestions(true);
            } catch { /* silent */ }
        }, 350);
    }, [villageQuery]);

    const selectVillage = (s: VillageSuggestion) => {
        setLat(parseFloat(s.lat).toFixed(4));
        setLon(parseFloat(s.lon).toFixed(4));
        setVillageQuery(s.display_name.split(",")[0]);
        setVillageSuggestions([]);
        setShowSuggestions(false);
    };

    // ── Polygon handler ───────────────────────────────────────────────────────

    const handlePolygon = useCallback((poly: [number, number][] | null, ha: number | null) => {
        setPolygon(poly);
        setAreaHa(ha);
        if (ha !== null && (ha < 0.1 || ha > 500)) {
            setAreaError(`Area must be between 0.1 and 500 hectares (got ${ha.toFixed(2)} ha)`);
        } else {
            setAreaError("");
        }
    }, []);

    // ── Validation ────────────────────────────────────────────────────────────

    const validate = () => {
        let ok = true;
        if (!latValid) { setLatError(`Latitude must be ${INDIA_BOUNDS.latMin}–${INDIA_BOUNDS.latMax}°`); ok = false; }
        if (!lonValid) { setLonError(`Longitude must be ${INDIA_BOUNDS.lonMin}–${INDIA_BOUNDS.lonMax}°`); ok = false; }
        if (areaError) ok = false;
        return ok;
    };

    // ── Submit ────────────────────────────────────────────────────────────────

    const handleSubmit = async () => {
        if (!validate() || isSubmitting) return;
        setIsSubmitting(true);

        const name = fieldName.trim() || `Field-${Date.now()}`;
        const backendUrl = getBackendUrl();

        try {
            const res = await fetch(`${backendUrl}/api/analysis/start`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    user_id: user?.id,
                    lat: latNum,
                    lon: lonNum,
                    polygon: polygon ?? undefined,
                    name,
                    crop_hint: cropHint || undefined,
                    irrigation_type: irrigationType || undefined,
                    soil_hint: soilHint || undefined,
                }),
            });

            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.detail || "Failed to start analysis");
            }

            const data = await res.json();
            setAnalysisId(data.analysis_id);
        } catch {
            // Backend unavailable — store fallback result and show spinner
            const mockId = `mock-${Date.now()}`;
            const mockResult = generateMockResult(latNum, lonNum, cropHint, fieldName);
            localStorage.setItem(`fieldmind_mock_${mockId}`, JSON.stringify(mockResult));
            setAnalysisId(mockId);
        }
    };

    // ── Coord input blur formatters ───────────────────────────────────────────

    const handleLatBlur = () => {
        const n = parseFloat(lat);
        if (!isNaN(n)) setLat(n.toFixed(4));
        if (!latValid && lat !== "") setLatError(`Latitude must be ${INDIA_BOUNDS.latMin}–${INDIA_BOUNDS.latMax}°`);
        else setLatError("");
    };

    const handleLonBlur = () => {
        const n = parseFloat(lon);
        if (!isNaN(n)) setLon(n.toFixed(4));
        if (!lonValid && lon !== "") setLonError(`Longitude must be ${INDIA_BOUNDS.lonMin}–${INDIA_BOUNDS.lonMax}°`);
        else setLonError("");
    };

    // ── Render ────────────────────────────────────────────────────────────────

    return (
        <DashboardShell>
            <div style={{
                display: "flex", height: "100%", overflow: "hidden",
                fontFamily: "var(--sans)",
            }}>

                {/* ── Left panel (30%) ─────────────────────────── */}
                <div style={{
                    width: "320px", minWidth: "280px", maxWidth: "360px",
                    flexShrink: 0, overflowY: "auto", overflowX: "hidden",
                    background: "rgba(0,0,0,0.2)",
                    borderRight: "1px solid rgba(255,255,255,0.07)",
                    padding: "1.25rem",
                    display: "flex", flexDirection: "column", gap: "1.25rem",
                }}>

                    {/* Section: GPS */}
                    <div>
                        <h3 style={{ color: "#FEFDFB", fontSize: "0.8rem", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "6px" }}>
                            <MapPin size={13} style={{ color: "#10b981" }} />
                            Field Location
                        </h3>

                        {/* Lat / Lon fields */}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem", marginBottom: "0.75rem" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                                <label style={{ fontSize: "0.7rem", fontWeight: 600, color: "rgba(255,255,255,0.45)" }}>Latitude</label>
                                <input
                                    type="number" step="0.0001"
                                    value={lat}
                                    onChange={e => { setLat(e.target.value); setLatError(""); }}
                                    onBlur={handleLatBlur}
                                    placeholder="28.6139"
                                    style={{
                                        padding: "8px 10px", background: "rgba(255,255,255,0.04)",
                                        border: `1px solid ${latError ? "rgba(255,100,100,0.4)" : "rgba(255,255,255,0.12)"}`,
                                        borderRadius: "8px", color: "#FEFDFB",
                                        fontSize: "0.85rem", fontFamily: "var(--sans)", outline: "none",
                                    }}
                                    onFocus={e => e.target.style.borderColor = "rgba(212,168,83,0.4)"}
                                />
                                {latError && <span style={{ fontSize: "0.65rem", color: "rgba(255,100,100,0.85)" }}>{latError}</span>}
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                                <label style={{ fontSize: "0.7rem", fontWeight: 600, color: "rgba(255,255,255,0.45)" }}>Longitude</label>
                                <input
                                    type="number" step="0.0001"
                                    value={lon}
                                    onChange={e => { setLon(e.target.value); setLonError(""); }}
                                    onBlur={handleLonBlur}
                                    placeholder="77.2090"
                                    style={{
                                        padding: "8px 10px", background: "rgba(255,255,255,0.04)",
                                        border: `1px solid ${lonError ? "rgba(255,100,100,0.4)" : "rgba(255,255,255,0.12)"}`,
                                        borderRadius: "8px", color: "#FEFDFB",
                                        fontSize: "0.85rem", fontFamily: "var(--sans)", outline: "none",
                                    }}
                                    onFocus={e => e.target.style.borderColor = "rgba(212,168,83,0.4)"}
                                />
                                {lonError && <span style={{ fontSize: "0.65rem", color: "rgba(255,100,100,0.85)" }}>{lonError}</span>}
                            </div>
                        </div>

                        {/* Reverse geocode display */}
                        {reverseGeocode && (
                            <div style={{
                                padding: "6px 10px", borderRadius: "6px",
                                background: "rgba(16,185,129,0.08)", border: "1px solid rgba(16,185,129,0.2)",
                                color: "#10b981", fontSize: "0.75rem", marginBottom: "0.75rem",
                                display: "flex", alignItems: "center", gap: "6px",
                            }}>
                                <MapPin size={11} />
                                {reverseGeocode}
                            </div>
                        )}

                        {/* My Location button */}
                        <button
                            onClick={handleGeolocate}
                            disabled={geoLoading}
                            style={{
                                width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                                padding: "8px 12px", borderRadius: "8px",
                                background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)",
                                color: "rgba(255,255,255,0.7)", fontSize: "0.82rem", fontWeight: 600,
                                cursor: geoLoading ? "not-allowed" : "pointer", fontFamily: "var(--sans)",
                                marginBottom: "0.5rem", opacity: geoLoading ? 0.6 : 1,
                            }}
                        >
                            {geoLoading
                                ? <><div className="auth-spinner" style={{ width: 14, height: 14 }} /> Locating…</>
                                : <><Navigation size={14} /> Use My Location</>
                            }
                        </button>
                        {gpsAccuracy !== null && (
                            <div style={{ textAlign: "center", fontSize: "0.7rem", color: gpsAccuracy < 30 ? "#10b981" : gpsAccuracy < 100 ? "#D4A853" : "rgba(255,100,100,0.7)" }}>
                                GPS accuracy: ±{gpsAccuracy}m {gpsAccuracy < 30 ? "(Excellent)" : gpsAccuracy < 100 ? "(Good)" : "(Poor)"}
                            </div>
                        )}
                    </div>

                    {/* Village search */}
                    <div>
                        <h3 style={{ color: "#FEFDFB", fontSize: "0.8rem", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "6px" }}>
                            <Search size={13} style={{ color: "#10b981" }} />
                            Search by Village
                        </h3>
                        <div style={{ position: "relative" }}>
                            <input
                                type="text"
                                value={villageQuery}
                                onChange={e => setVillageQuery(e.target.value)}
                                onFocus={(e) => {
                                    if (villageSuggestions.length > 0) setShowSuggestions(true);
                                    e.target.style.borderColor = "rgba(212,168,83,0.4)";
                                }}
                                onBlur={(e) => {
                                    e.target.style.borderColor = "rgba(255,255,255,0.12)";
                                    setTimeout(() => setShowSuggestions(false), 150);
                                }}
                                placeholder="e.g. Pune, Amritsar…"
                                style={{
                                    width: "100%", padding: "8px 12px",
                                    background: "rgba(255,255,255,0.04)",
                                    border: "1px solid rgba(255,255,255,0.12)",
                                    borderRadius: "8px", color: "#FEFDFB",
                                    fontSize: "0.85rem", fontFamily: "var(--sans)", outline: "none",
                                }}
                            />
                            {showSuggestions && villageSuggestions.length > 0 && (
                                <div style={{
                                    position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 100,
                                    background: "#0B3D2E", border: "1px solid rgba(255,255,255,0.12)",
                                    borderRadius: "8px", overflow: "hidden",
                                    boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
                                }}>
                                    {villageSuggestions.map((s, i) => (
                                        <button key={i} onMouseDown={() => selectVillage(s)} style={{
                                            display: "block", width: "100%", padding: "9px 12px",
                                            background: "none", border: "none", textAlign: "left",
                                            color: "rgba(255,255,255,0.75)", fontSize: "0.78rem",
                                            cursor: "pointer", fontFamily: "var(--sans)",
                                            borderBottom: i < villageSuggestions.length - 1 ? "1px solid rgba(255,255,255,0.07)" : "none",
                                        }}
                                        onMouseEnter={e => (e.currentTarget.style.background = "rgba(255,255,255,0.05)")}
                                        onMouseLeave={e => (e.currentTarget.style.background = "none")}
                                        >
                                            {s.display_name.length > 60 ? s.display_name.slice(0, 60) + "…" : s.display_name}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Polygon area info */}
                    {areaHa !== null && (
                        <div style={{
                            padding: "10px 12px", borderRadius: "8px",
                            background: areaError ? "rgba(255,100,100,0.08)" : "rgba(16,185,129,0.08)",
                            border: `1px solid ${areaError ? "rgba(255,100,100,0.3)" : "rgba(16,185,129,0.25)"}`,
                        }}>
                            <div style={{ fontSize: "0.75rem", color: areaError ? "rgba(255,100,100,0.8)" : "#10b981", fontWeight: 600 }}>
                                ⬡ Field polygon drawn
                            </div>
                            <div style={{ fontSize: "0.82rem", color: "#FEFDFB", marginTop: "2px" }}>
                                {areaHa.toFixed(2)} hectares · {(areaHa * 2.471).toFixed(2)} acres
                            </div>
                            {areaError && <div style={{ fontSize: "0.7rem", color: "rgba(255,100,100,0.8)", marginTop: "4px" }}>{areaError}</div>}
                        </div>
                    )}

                    <div style={{ height: "1px", background: "rgba(255,255,255,0.07)" }} />

                    {/* Field details */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                        <h3 style={{ color: "#FEFDFB", fontSize: "0.8rem", fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", margin: 0 }}>
                            Field Details
                        </h3>
                        <InputField
                            label="Field Name (optional)"
                            value={fieldName}
                            onChange={setFieldName}
                            placeholder={`Field-${Date.now().toString().slice(-6)}`}
                        />
                        <SelectField label="Crop (optional)" value={cropHint} onChange={setCropHint} options={CROP_OPTIONS} />
                        <SelectField label="Irrigation Type (optional)" value={irrigationType} onChange={setIrrigationType} options={IRRIGATION_OPTIONS} />
                        <SelectField label="Soil Type (optional)" value={soilHint} onChange={setSoilHint} options={SOIL_OPTIONS} />
                    </div>

                    {/* Submit */}
                    <button
                        onClick={handleSubmit}
                        disabled={isSubmitting || !latValid || !lonValid || !!areaError}
                        style={{
                            width: "100%", padding: "13px", borderRadius: "10px",
                            background: (isSubmitting || !latValid || !lonValid) ? "rgba(16,185,129,0.4)" : "#10b981",
                            color: "#fff", border: "none",
                            fontWeight: 700, fontSize: "0.95rem", cursor: (isSubmitting || !latValid || !lonValid) ? "not-allowed" : "pointer",
                            fontFamily: "var(--sans)",
                            display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
                            boxShadow: (!isSubmitting && latValid && lonValid) ? "0 4px 20px rgba(16,185,129,0.35)" : "none",
                            transition: "all 0.15s ease",
                        }}
                    >
                        {isSubmitting
                            ? <><div className="auth-spinner" style={{ width: 18, height: 18 }} /> Starting…</>
                            : "⚡ Analyze Field"
                        }
                    </button>
                </div>

                {/* ── Right panel: Map (70%) ──────────────────────── */}
                <div style={{ flex: 1, minWidth: 0, position: "relative" }}>
                    <FieldMap
                        lat={latValid ? latNum : null}
                        lon={lonValid ? lonNum : null}
                        onMapClick={handleMapClick}
                        onPolygonChange={handlePolygon}
                    />
                </div>
            </div>

            {/* ── Spinner overlay ──────────────────────────────── */}
            {analysisId && (
                <SpinnerOverlay analysisId={analysisId} />
            )}
        </DashboardShell>
    );
}
