"use client";

import { use, useEffect, useState, useRef, useCallback } from "react";
import dynamic from "next/dynamic";
import DashboardShell from "@/components/dashboard/DashboardShell";
import {
    ChevronDown, ChevronUp, Play, Pause, TrendingUp, TrendingDown, Minus,
    AlertTriangle, AlertCircle, CheckCircle, Zap, Languages, Activity,
    Droplets, Leaf, Bug, CloudRain, MapPin, Clock, Layers, Calendar,
    Thermometer, Wind, Sun, Shield, ExternalLink, Wallet, X, RefreshCw, Award,
} from "lucide-react";
import {
    ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid,
    Tooltip as RTooltip, ReferenceLine, ComposedChart, Bar, Line,
} from "recharts";
import type { AnalysisMapProps, HeatmapTile, StressEvent } from "@/components/dashboard/AnalysisMap";

import { getBackendUrl } from "@/lib/backend";

/* ── Dynamic map (no SSR) ──────────────────────────────────────────────────── */

const AnalysisMap = dynamic(() => import("@/components/dashboard/AnalysisMap"), {
    ssr: false,
    loading: () => (
        <div style={{
            width: "100%", height: "100%",
            display: "flex", alignItems: "center", justifyContent: "center",
            background: "rgba(0,0,0,0.4)", color: "rgba(255,255,255,0.35)", gap: 8,
            fontFamily: "var(--sans)", fontSize: "0.8rem",
        }}>
            <div className="auth-spinner" style={{ width: 22, height: 22 }} />
            Loading satellite view...
        </div>
    ),
});

/* ── Types ──────────────────────────────────────────────────────────────────── */

type Severity = "good" | "caution" | "warning" | "critical";
type IndexLayer = "ndvi" | "ndwi" | "ndre" | "evi" | "moisture" | "bsi";

interface AnalysisResult {
    location: { lat: number; lon: number; polygon: [number, number][][] | null };
    satellite: {
        ndvi_heatmap_tiles: HeatmapTile[];
        ndvi_timeseries: { date: string; value: number }[];
        indices: Record<string, number | null>;
        image_count: number;
        sar_data?: {
            vh_timeseries: { date: string; value: number }[];
            waterlogging_detected: boolean;
        };
    };
    crop: {
        type: string;
        confidence: number;
        season: string;
        growth_stage: string;
        stage_progress_pct: number;
        days_after_sowing: number;
        harvest_window?: { start: string; end: string };
    };
    health: {
        score: number;
        grade: string;
        component_scores: { spectral: number; weather_stress: number; soil_health: number; pest_risk: number };
        stress_events: StressEvent[];
        trend: string;
        primary_concern: string;
        risk_factors: string[];
    };
    forecast: {
        yield_tonnes_per_ha?: number;
        yield_quintals_per_ha: number;
        confidence_interval: { low: number; high: number };
        yield_percentile: number;
        harvest_window: { optimal_start: string; optimal_end: string };
    };
    narrative: { en: string; hi: string; one_liner: string; severity: Severity };
    action_plan: {
        immediate: { action: string; reason: string; deadline: string; cost_inr: number }[];
        this_week: { action: string; reason: string }[];
        irrigation: { next_date: string; amount_mm: number };
        fertilizer: { type: string; quantity_kg_per_acre: number; timing: string };
    };
    market: { modal_price_per_quintal: number; msp: number; price_trend: string; revenue_per_hectare: number };
    weather?: {
        history: { date: string; temp_max: number; temp_min: number; precipitation: number; humidity: number; et0: number; soil_moisture: number }[];
        forecast_7day: { date: string; temp_max: number; temp_min: number; precipitation: number; humidity: number; et0: number; soil_moisture: number }[];
        indices: { cumulative_rain_30d: number; gdd: number; drought_days: number; heat_stress_days: number; water_balance: number };
    };
    soil: {
        health_score: number;
        classification: string;
        profile?: { depth: string; clay_pct: number; sand_pct: number; organic_carbon: number; ph: number; cec: number; nitrogen: number; bulk_density: number }[];
        water_holding_capacity?: number;
        limiting_factors?: string[];
        recommendations?: string[];
    };
    _warnings?: string[];
}

/* ── Design tokens ─────────────────────────────────────────────────────────── */

const T = {
    bg:        "#072A1F",
    bgCard:    "rgba(255,255,255,0.03)",
    bgCardAlt: "rgba(255,255,255,0.05)",
    border:    "rgba(255,255,255,0.07)",
    borderLit: "rgba(255,255,255,0.12)",
    text:      "#FEFDFB",
    textDim:   "rgba(255,255,255,0.45)",
    textMuted: "rgba(255,255,255,0.28)",
    green:     "#10b981",
    greenDim:  "rgba(16,185,129,0.15)",
    greenGlow: "rgba(16,185,129,0.25)",
    gold:      "#D4A853",
    goldDim:   "rgba(212,168,83,0.12)",
    navy:      "#0B3D2E",
    navyMid:   "#0E4D3A",
    orange:    "#f97316",
    red:       "#ef4444",
    redGlow:   "rgba(239,68,68,0.15)",
};

const SEVERITY_PALETTE: Record<Severity, { bg: string; border: string; color: string; icon: string }> = {
    good:     { bg: "rgba(16,185,129,0.08)", border: "rgba(16,185,129,0.25)", color: "#10b981", icon: "checkmark" },
    caution:  { bg: "rgba(212,168,83,0.08)",  border: "rgba(212,168,83,0.25)",  color: "#D4A853", icon: "warning" },
    warning:  { bg: "rgba(249,115,22,0.08)",  border: "rgba(249,115,22,0.25)",  color: "#f97316", icon: "alert" },
    critical: { bg: "rgba(239,68,68,0.08)",   border: "rgba(239,68,68,0.25)",   color: "#ef4444", icon: "critical" },
};

const STRESS_COLOR: Record<string, string> = {
    critical: "#ef4444", high: "#f97316", moderate: "#D4A853", low: "#10b981",
};

const URGENCY_BADGE: Record<string, { label: string; color: string }> = {
    high:   { label: "Act Now",       color: "#ef4444" },
    medium: { label: "Within 48hrs",  color: "#f97316" },
    low:    { label: "This Week",     color: "#D4A853" },
};

function scoreColor(s: number) {
    if (s >= 80) return T.green;
    if (s >= 60) return T.gold;
    if (s >= 40) return T.orange;
    return T.red;
}

function gradeForScore(s: number) {
    if (s >= 90) return "A";
    if (s >= 80) return "B+";
    if (s >= 70) return "B";
    if (s >= 60) return "C";
    if (s >= 50) return "D";
    return "F";
}

/* ── Skeleton ──────────────────────────────────────────────────────────────── */

function Skeleton({ w = "100%", h = "16px", r = "6px" }: { w?: string; h?: string; r?: string }) {
    return (
        <div style={{
            width: w, height: h, borderRadius: r,
            background: "linear-gradient(90deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.04) 100%)",
            backgroundSize: "200% 100%",
            animation: "skShimmer 1.8s ease infinite",
        }} />
    );
}

/* ── Circular Gauge ────────────────────────────────────────────────────────── */

function CircleGauge({ value, size = 140, stroke = 11, color, label, showGrade }: {
    value: number; size?: number; stroke?: number; color: string; label?: string; showGrade?: boolean;
}) {
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;

    // Animate from 0 on mount
    const [mounted, setMounted] = useState(false);
    const [displayVal, setDisplayVal] = useState(0);
    useEffect(() => {
        const t = setTimeout(() => setMounted(true), 50);
        return () => clearTimeout(t);
    }, []);
    useEffect(() => {
        if (!mounted) return;
        let frame: number;
        const start = performance.now();
        const duration = 1200;
        const animate = (now: number) => {
            const elapsed = now - start;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplayVal(Math.round(eased * value));
            if (progress < 1) frame = requestAnimationFrame(animate);
        };
        frame = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(frame);
    }, [mounted, value]);

    const pct = Math.min(100, Math.max(0, mounted ? value : 0)) / 100;
    const offset = c - pct * c;

    return (
        <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
                {/* Track */}
                <circle cx={size / 2} cy={size / 2} r={r} fill="none"
                    stroke="rgba(255,255,255,0.05)" strokeWidth={stroke} />
                {/* Glow behind value arc */}
                <circle cx={size / 2} cy={size / 2} r={r} fill="none"
                    stroke={color} strokeWidth={stroke + 4} opacity={0.15}
                    strokeDasharray={c} strokeDashoffset={offset}
                    strokeLinecap="round"
                    style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(0.16, 1, 0.3, 1)", filter: "blur(4px)" }} />
                {/* Value arc */}
                <circle cx={size / 2} cy={size / 2} r={r} fill="none"
                    stroke={color} strokeWidth={stroke}
                    strokeDasharray={c} strokeDashoffset={offset}
                    strokeLinecap="round"
                    style={{ transition: "stroke-dashoffset 1.2s cubic-bezier(0.16, 1, 0.3, 1)" }} />
            </svg>
            <div style={{
                position: "absolute", inset: 0,
                display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            }}>
                {showGrade ? (
                    <>
                        <span style={{ color, fontWeight: 900, fontSize: size * 0.22, lineHeight: 1, fontFamily: "var(--serif)" }}>
                            {displayVal}
                        </span>
                        <span style={{ color, fontSize: size * 0.1, fontWeight: 700, marginTop: 2, letterSpacing: "0.02em" }}>
                            Grade {gradeForScore(value)}
                        </span>
                    </>
                ) : label ? (
                    <>
                        <span style={{ color: T.textMuted, fontSize: "0.6rem", fontWeight: 600, marginBottom: 1, letterSpacing: "0.04em", textTransform: "uppercase" }}>{label}</span>
                        <span style={{ color, fontWeight: 800, fontSize: size > 80 ? "1rem" : "0.82rem", lineHeight: 1 }}>{displayVal}</span>
                    </>
                ) : null}
            </div>
        </div>
    );
}

/* ── SVG Sparkline ─────────────────────────────────────────────────────────── */

function Sparkline({ data, color, width = 80, height = 28 }: { data: number[]; color: string; width?: number; height?: number }) {
    if (data.length < 2) return <div style={{ width, height }} />;
    const max = Math.max(...data), min = Math.min(...data);
    const range = max - min || 0.001;
    const w = width, h = height;
    const pts = data.map((v, i) => ({
        x: (i / (data.length - 1)) * w,
        y: h - ((v - min) / range) * (h - 4) - 2,
    }));
    const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    // Area fill path
    const areaD = d + ` L${w},${h} L0,${h} Z`;
    return (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
            <defs>
                <linearGradient id={`sg-${color.replace("#","")}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity="0.2" />
                    <stop offset="100%" stopColor={color} stopOpacity="0" />
                </linearGradient>
            </defs>
            <path d={areaD} fill={`url(#sg-${color.replace("#","")})`} />
            <path d={d} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            {/* End dot */}
            <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r="2" fill={color} />
        </svg>
    );
}

/* ── Trend Arrow ───────────────────────────────────────────────────────────── */

function TrendArrow({ trend }: { trend: string }) {
    if (trend === "improving") return <TrendingUp size={13} style={{ color: T.green }} />;
    if (trend === "declining") return <TrendingDown size={13} style={{ color: T.red }} />;
    return <Minus size={13} style={{ color: T.textMuted }} />;
}

/* ── Narrative Banner ──────────────────────────────────────────────────────── */

function NarrativeBanner({ narrative, loading }: { narrative: AnalysisResult["narrative"] | null; loading: boolean }) {
    const [expanded, setExpanded] = useState(false);
    const [lang, setLang] = useState<"en" | "hi">("en");

    if (loading) return (
        <div style={{
            padding: "14px 20px", borderRadius: 12,
            background: "linear-gradient(135deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0.06) 100%)",
            border: `1px solid ${T.border}`,
        }}>
            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Skeleton w="20px" h="20px" r="50%" />
                <Skeleton h="18px" w="65%" />
            </div>
        </div>
    );
    if (!narrative) return null;

    const sev = narrative.severity as Severity;
    const pal = SEVERITY_PALETTE[sev];

    return (
        <div style={{
            borderRadius: 12, overflow: "hidden",
            background: pal.bg,
            border: `1px solid ${pal.border}`,
            transition: "all 0.3s ease",
        }}>
            <div
                style={{
                    display: "flex", alignItems: "center", gap: 12,
                    padding: "14px 20px", cursor: "pointer",
                    userSelect: "none",
                }}
                onClick={() => setExpanded(e => !e)}
            >
                <div style={{
                    width: 8, height: 8, borderRadius: "50%",
                    background: pal.color,
                    boxShadow: `0 0 8px ${pal.color}`,
                    flexShrink: 0,
                    animation: sev === "critical" ? "pulseGlow 2s ease infinite" : undefined,
                }} />
                <span style={{ color: T.text, fontSize: "0.88rem", fontWeight: 600, flex: 1, lineHeight: 1.4 }}>
                    {narrative.one_liner}
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <span style={{
                        fontSize: "0.68rem", color: T.textDim,
                        padding: "3px 10px", borderRadius: 6,
                        background: "rgba(255,255,255,0.05)",
                        fontWeight: 600,
                    }}>
                        Full Report
                    </span>
                    {expanded
                        ? <ChevronUp size={14} style={{ color: T.textDim }} />
                        : <ChevronDown size={14} style={{ color: T.textDim }} />}
                </div>
            </div>

            {expanded && (
                <div style={{
                    padding: "0 20px 16px",
                    borderTop: `1px solid ${pal.border}`,
                    animation: "fadeIn 0.25s ease",
                }}>
                    <div style={{ display: "flex", gap: 6, margin: "12px 0" }}>
                        {(["en", "hi"] as const).map(l => (
                            <button key={l} onClick={(e) => { e.stopPropagation(); setLang(l); }} style={{
                                padding: "4px 14px", borderRadius: 6, border: "none",
                                background: lang === l ? pal.color : "rgba(255,255,255,0.06)",
                                color: lang === l ? "#fff" : T.textDim,
                                fontSize: "0.72rem", fontWeight: 600, cursor: "pointer",
                                fontFamily: "var(--sans)",
                                transition: "all 0.15s ease",
                            }}>
                                <Languages size={11} style={{ marginRight: 4, verticalAlign: "-1px" }} />
                                {l === "en" ? "English" : "Hindi"}
                            </button>
                        ))}
                    </div>
                    <p style={{
                        color: "rgba(255,255,255,0.72)", fontSize: "0.86rem", lineHeight: 1.75,
                        fontFamily: lang === "hi" ? "serif" : "var(--sans)",
                    }}>
                        {narrative[lang]}
                    </p>
                </div>
            )}
        </div>
    );
}

/* ── NDVI Timelapse Player ─────────────────────────────────────────────────── */

function TimelapsePlayer({ tiles, currentIndex, onIndexChange }: {
    tiles: HeatmapTile[];
    currentIndex: number;
    onIndexChange: (i: number) => void;
}) {
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

    useEffect(() => {
        if (!playing || tiles.length === 0) return;
        intervalRef.current = setInterval(() => {
            onIndexChange((currentIndex + 1) % tiles.length);
        }, 1000 / speed);
        return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
    }, [playing, currentIndex, speed, tiles.length, onIndexChange]);

    if (tiles.length === 0) {
        return (
            <div style={{
                padding: "12px 16px", background: "rgba(0,0,0,0.3)",
                borderTop: `1px solid ${T.border}`,
                fontSize: "0.75rem", color: T.textMuted, textAlign: "center",
                fontFamily: "var(--sans)",
            }}>
                No timelapse frames available
            </div>
        );
    }

    const currentDate = tiles[currentIndex]?.date ?? "--";

    return (
        <div style={{
            padding: "10px 14px",
            background: "linear-gradient(180deg, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.5) 100%)",
            borderTop: `1px solid ${T.border}`,
            display: "flex", flexDirection: "column", gap: 8,
        }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                    onClick={() => setPlaying(p => !p)}
                    style={{
                        display: "flex", alignItems: "center", justifyContent: "center",
                        width: 34, height: 34, borderRadius: "50%",
                        background: T.green, border: "none", cursor: "pointer",
                        color: "#fff", flexShrink: 0,
                        boxShadow: `0 0 12px ${T.greenGlow}`,
                        transition: "transform 0.15s ease",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.transform = "scale(1.08)")}
                    onMouseLeave={e => (e.currentTarget.style.transform = "scale(1)")}
                >
                    {playing ? <Pause size={13} /> : <Play size={13} style={{ marginLeft: 1 }} />}
                </button>

                <div style={{ display: "flex", flexDirection: "column", minWidth: 90 }}>
                    <span style={{ color: T.text, fontSize: "0.78rem", fontWeight: 600 }}>{currentDate}</span>
                    <span style={{ color: T.textMuted, fontSize: "0.62rem", fontWeight: 500 }}>NDVI Timelapse</span>
                </div>

                <input
                    type="range" min={0} max={tiles.length - 1} value={currentIndex}
                    onChange={e => { setPlaying(false); onIndexChange(parseInt(e.target.value)); }}
                    style={{ flex: 1, accentColor: T.green, cursor: "pointer", height: 4 }}
                />

                <span style={{ color: T.textMuted, fontSize: "0.7rem", minWidth: 38, textAlign: "right", fontWeight: 600, fontFamily: "var(--sans)" }}>
                    {currentIndex + 1}/{tiles.length}
                </span>

                <div style={{ display: "flex", gap: 3 }}>
                    {[0.5, 1, 2].map(s => (
                        <button key={s} onClick={() => setSpeed(s)} style={{
                            padding: "3px 8px", borderRadius: 4, border: "none",
                            background: speed === s ? T.greenDim : "rgba(255,255,255,0.04)",
                            color: speed === s ? T.green : T.textMuted,
                            fontSize: "0.65rem", fontWeight: 700, cursor: "pointer",
                            fontFamily: "var(--sans)",
                            transition: "all 0.15s ease",
                        }}>{s}x</button>
                    ))}
                </div>
            </div>

            {/* Timeline dots */}
            <div style={{ display: "flex", gap: 3, overflowX: "auto", paddingBottom: 2 }}>
                {tiles.map((t, i) => (
                    <button key={i} onClick={() => { setPlaying(false); onIndexChange(i); }} style={{
                        flexShrink: 0, width: 8, height: 8, borderRadius: "50%", border: "none",
                        background: i === currentIndex ? T.green : i < currentIndex ? "rgba(16,185,129,0.3)" : "rgba(255,255,255,0.1)",
                        cursor: "pointer", padding: 0, transition: "all 0.15s ease",
                        boxShadow: i === currentIndex ? `0 0 6px ${T.greenGlow}` : "none",
                    }} title={t.date} />
                ))}
            </div>
        </div>
    );
}

/* ── Index card ────────────────────────────────────────────────────────────── */

const INDEX_META: Record<string, { label: string; full: string; good: [number, number]; icon: React.ReactNode }> = {
    ndvi:     { label: "NDVI",  full: "Vegetation",      good: [0.4, 1],  icon: <Leaf size={12} /> },
    ndwi:     { label: "NDWI",  full: "Water",           good: [0, 1],    icon: <Droplets size={12} /> },
    ndre:     { label: "NDRE",  full: "Red-edge",        good: [0.25, 1], icon: <Activity size={12} /> },
    evi:      { label: "EVI",   full: "Enhanced Veg.",    good: [0.35, 1], icon: <Leaf size={12} /> },
    savi:     { label: "SAVI",  full: "Soil-adj. Veg.",   good: [0.3, 1],  icon: <Leaf size={12} /> },
    moisture: { label: "MI",    full: "Moisture",         good: [0, 1],    icon: <Droplets size={12} /> },
    bsi:      { label: "BSI",   full: "Bare Soil",        good: [-1, 0],   icon: <MapPin size={12} /> },
    nbr:      { label: "NBR",   full: "Burn Ratio",       good: [0.1, 1],  icon: <Activity size={12} /> },
};

function IndexCard({ name, value, sparkData, trend }: {
    name: string; value: number | null; sparkData: number[]; trend: string;
}) {
    const meta = INDEX_META[name] ?? { label: name.toUpperCase(), full: name, good: [0, 1], icon: <Activity size={12} /> };
    const isGood = value !== null && value >= meta.good[0] && value <= meta.good[1];
    const color = value === null ? T.textMuted : isGood ? T.green : T.orange;

    return (
        <div style={{
            background: T.bgCard, border: `1px solid ${T.border}`,
            borderRadius: 10, padding: "10px 12px",
            display: "flex", flexDirection: "column", gap: 6,
            transition: "border-color 0.2s ease, background 0.2s ease",
        }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = T.borderLit; e.currentTarget.style.background = T.bgCardAlt; }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.background = T.bgCard; }}
        >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ color: T.textDim, display: "flex" }}>{meta.icon}</span>
                    <span style={{ color: T.text, fontSize: "0.76rem", fontWeight: 700 }}>{meta.label}</span>
                    <span style={{ color: T.textMuted, fontSize: "0.62rem" }}>{meta.full}</span>
                </div>
                <TrendArrow trend={trend} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                <span style={{ color, fontSize: "1.1rem", fontWeight: 800, fontFamily: "var(--serif)", letterSpacing: "-0.02em" }}>
                    {value !== null ? value.toFixed(3) : "--"}
                </span>
                <Sparkline data={sparkData} color={color} />
            </div>
        </div>
    );
}

/* ── Stress Alert Card ─────────────────────────────────────────────────────── */

function StressAlertCard({ evt }: { evt: StressEvent }) {
    const color = STRESS_COLOR[evt.severity] ?? T.gold;
    const urgency = URGENCY_BADGE[evt.urgency] ?? { label: "Monitor", color: T.textDim };
    const isCritical = evt.severity === "critical" || evt.severity === "high";

    return (
        <div style={{
            background: `${color}08`, border: `1px solid ${color}30`,
            borderRadius: 10, padding: "12px 14px",
            position: "relative", overflow: "hidden",
            transition: "border-color 0.2s ease",
            animation: isCritical ? "alertPulse 3s ease infinite" : undefined,
        }}>
            {/* Severity accent line */}
            <div style={{
                position: "absolute", left: 0, top: 0, bottom: 0, width: 3,
                background: color, borderRadius: "10px 0 0 10px",
            }} />

            <div style={{ paddingLeft: 8 }}>
                {/* Header row */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <span style={{
                        padding: "2px 8px", borderRadius: 4,
                        background: `${color}18`, color, fontSize: "0.63rem",
                        fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em",
                    }}>
                        {evt.severity}
                    </span>
                    <span style={{ color: "rgba(255,255,255,0.75)", fontSize: "0.82rem", fontWeight: 600, textTransform: "capitalize" }}>
                        {evt.type.replace(/_/g, " ")}
                    </span>
                    {evt.affected_quadrant && (
                        <span style={{
                            display: "inline-flex", alignItems: "center", gap: 3,
                            fontSize: "0.65rem", color: T.textDim,
                            background: "rgba(255,255,255,0.05)", padding: "2px 7px", borderRadius: 4,
                        }}>
                            <MapPin size={9} /> {evt.affected_quadrant}
                        </span>
                    )}
                    <span style={{
                        marginLeft: "auto", padding: "3px 10px", borderRadius: 5,
                        background: `${urgency.color}15`, color: urgency.color,
                        fontSize: "0.63rem", fontWeight: 700, letterSpacing: "0.02em",
                        border: `1px solid ${urgency.color}25`,
                    }}>
                        {urgency.label}
                    </span>
                </div>

                {/* Evidence */}
                <p style={{ color: T.textDim, fontSize: "0.78rem", marginBottom: 8, lineHeight: 1.5 }}>
                    {evt.evidence}
                </p>

                {/* Recommendation */}
                <div style={{
                    display: "flex", alignItems: "flex-start", gap: 6,
                    background: "rgba(16,185,129,0.05)", borderRadius: 6, padding: "8px 10px",
                }}>
                    <CheckCircle size={13} style={{ color: T.green, flexShrink: 0, marginTop: 1 }} />
                    <p style={{ color: T.text, fontSize: "0.8rem", lineHeight: 1.5, fontWeight: 500 }}>
                        {evt.recommendation}
                    </p>
                </div>
            </div>
        </div>
    );
}

/* ── Layer selector ────────────────────────────────────────────────────────── */

const LAYERS: { key: IndexLayer; label: string; icon: React.ReactNode }[] = [
    { key: "ndvi",     label: "NDVI",      icon: <Leaf size={12} /> },
    { key: "ndwi",     label: "NDWI",      icon: <Droplets size={12} /> },
    { key: "ndre",     label: "NDRE",      icon: <Activity size={12} /> },
    { key: "evi",      label: "EVI",       icon: <Leaf size={12} /> },
    { key: "moisture", label: "Moisture",  icon: <CloudRain size={12} /> },
    { key: "bsi",      label: "Bare Soil", icon: <MapPin size={12} /> },
];

/* ── Component score meta ──────────────────────────────────────────────────── */

const COMPONENT_META = [
    { key: "spectral",       label: "Vegetation",  icon: <Leaf size={16} style={{ color: T.green }} /> },
    { key: "weather_stress", label: "Weather",      icon: <CloudRain size={16} style={{ color: "#60a5fa" }} /> },
    { key: "soil_health",    label: "Soil",         icon: <Layers size={16} style={{ color: "#a78bfa" }} /> },
    { key: "pest_risk",      label: "Pest Risk",    icon: <Bug size={16} style={{ color: "#f59e0b" }} /> },
] as const;

/* ── Section Header ────────────────────────────────────────────────────────── */

function SectionHeader({ title, count }: { title: string; count?: number }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <span style={{
                color: T.textDim, fontSize: "0.68rem", fontWeight: 700,
                letterSpacing: "0.08em", textTransform: "uppercase",
                fontFamily: "var(--sans)",
            }}>
                {title}
            </span>
            <div style={{ flex: 1, height: 1, background: T.border }} />
            {count !== undefined && count > 0 && (
                <span style={{
                    background: T.red, color: "#fff",
                    padding: "1px 8px", borderRadius: 10,
                    fontSize: "0.63rem", fontWeight: 700,
                    boxShadow: `0 0 8px ${T.redGlow}`,
                }}>
                    {count}
                </span>
            )}
        </div>
    );
}

/* ── Crop Timeline Tab ─────────────────────────────────────────────────────── */

const TIMELINE_INDICES = [
    { key: "ndvi", label: "NDVI", color: T.green },
    { key: "ndwi", label: "NDWI", color: "#60a5fa" },
    { key: "ndre", label: "NDRE", color: "#a78bfa" },
    { key: "evi",  label: "EVI",  color: "#f59e0b" },
];

const WHEAT_STAGES = [
    { name: "Germination",   startDAS: 0,   endDAS: 14,  dotColor: "rgb(139,92,246)" },
    { name: "Tillering",     startDAS: 15,  endDAS: 45,  dotColor: "rgb(16,185,129)" },
    { name: "Jointing",      startDAS: 46,  endDAS: 65,  dotColor: "rgb(59,130,246)" },
    { name: "Heading",       startDAS: 66,  endDAS: 80,  dotColor: "rgb(212,168,83)" },
    { name: "Grain Filling", startDAS: 81,  endDAS: 110, dotColor: "rgb(249,115,22)" },
    { name: "Maturity",      startDAS: 111, endDAS: 135, dotColor: "rgb(239,68,68)" },
];

function CropTimelineTab({ result, loading }: { result: AnalysisResult | null; loading: boolean }) {
    const [activeIndices, setActiveIndices] = useState<Set<string>>(new Set(["ndvi"]));

    if (loading) {
        return (
            <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 20, overflow: "auto", flex: 1 }}>
                <Skeleton h="380px" r="12px" />
                <div className="crop-info-grid">
                    {Array(5).fill(null).map((_, i) => <Skeleton key={i} h="110px" r="10px" />)}
                </div>
                <Skeleton h="220px" r="12px" />
            </div>
        );
    }

    if (!result) return null;

    const { satellite, crop, health, forecast } = result;
    const ndviTs = satellite?.ndvi_timeseries ?? [];
    const stressEvents = health?.stress_events ?? [];
    const sarData = satellite?.sar_data;
    const harvestWindow = crop?.harvest_window ?? (forecast?.harvest_window ? {
        start: forecast.harvest_window.optimal_start,
        end: forecast.harvest_window.optimal_end,
    } : null);
    const yieldEst = forecast?.yield_tonnes_per_ha;
    const das = crop?.days_after_sowing ?? 0;

    // Sowing date (approximate)
    const sowingDate = new Date();
    sowingDate.setDate(sowingDate.getDate() - das);

    // Build multi-index chart data — derive other indices from NDVI
    const chartData = ndviTs.map(p => ({
        date: p.date,
        ndvi: p.value,
        ndwi: Math.max(0, +(p.value * 0.3 + 0.02).toFixed(3)),
        ndre: Math.max(0, +(p.value * 0.55 + 0.05).toFixed(3)),
        evi:  Math.max(0, +(p.value * 0.78).toFixed(3)),
        isForecast: false,
    }));

    // Extend with 30-day forecast projection
    if (chartData.length > 0) {
        const last = chartData[chartData.length - 1];
        const lastDate = new Date(last.date);
        for (let i = 1; i <= 6; i++) {
            const d = new Date(lastDate);
            d.setDate(d.getDate() + i * 5);
            const decay = 1 - i * 0.06;
            chartData.push({
                date: d.toISOString().slice(0, 10),
                ndvi: +(last.ndvi * decay).toFixed(3),
                ndwi: +(last.ndwi * decay * 0.95).toFixed(3),
                ndre: +(last.ndre * decay).toFixed(3),
                evi:  +(last.evi * decay).toFixed(3),
                isForecast: true,
            });
        }
    }

    const forecastStartDate = ndviTs.length > 0 ? ndviTs[ndviTs.length - 1].date : null;

    const toggleIndex = (key: string) => {
        setActiveIndices(prev => {
            const next = new Set(prev);
            if (next.has(key)) { if (next.size > 1) next.delete(key); }
            else next.add(key);
            return next;
        });
    };

    // Custom tooltip
    const ChartTooltip = ({ active, payload, label }: any) => {
        if (!active || !payload?.length) return null;
        const isForecast = payload[0]?.payload?.isForecast;
        return (
            <div style={{
                background: "rgba(12,25,41,0.95)", border: `1px solid ${T.border}`,
                borderRadius: 8, padding: "10px 14px",
                backdropFilter: "blur(12px)", boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
            }}>
                <div style={{ color: T.textDim, fontSize: "0.68rem", marginBottom: 6, fontWeight: 600 }}>
                    {new Date(label).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                    {isForecast && <span style={{ color: T.gold, marginLeft: 6 }}>Forecast</span>}
                </div>
                {payload.map((p: any) => (
                    <div key={p.dataKey} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 3 }}>
                        <div style={{ width: 8, height: 8, borderRadius: "50%", background: p.color }} />
                        <span style={{ color: T.textDim, fontSize: "0.72rem", minWidth: 36 }}>{p.dataKey.toUpperCase()}</span>
                        <span style={{ color: T.text, fontSize: "0.78rem", fontWeight: 700 }}>{p.value?.toFixed(3)}</span>
                    </div>
                ))}
            </div>
        );
    };

    // SAR chart data
    const sarChartData = sarData?.vh_timeseries?.map(p => ({
        date: p.date,
        vh: p.value,
    })) ?? [];

    // Determine current growth stage
    const currentStageName = crop?.growth_stage?.replace(/_/g, " ").toLowerCase();

    return (
        <div style={{
            flex: 1, overflow: "auto", padding: "16px 20px",
            display: "flex", flexDirection: "column", gap: 20,
        }}>

            {/* ── Section 1: Multi-Index Time Series Chart ──────────── */}
            {chartData.length > 0 && (
            <div style={{
                background: "linear-gradient(135deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.04) 100%)",
                border: `1px solid ${T.border}`, borderRadius: 14, overflow: "hidden",
                animation: "slideIn 0.4s ease",
            }}>
                {/* Header + index toggles */}
                <div style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "14px 18px", borderBottom: `1px solid ${T.border}`,
                    flexWrap: "wrap", gap: 10,
                }}>
                    <div>
                        <div style={{ color: T.text, fontSize: "0.92rem", fontWeight: 700 }}>Growth Timeline</div>
                        <div style={{ color: T.textMuted, fontSize: "0.7rem", marginTop: 2 }}>
                            Multi-spectral indices over crop lifecycle
                        </div>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {TIMELINE_INDICES.map(idx => {
                            const on = activeIndices.has(idx.key);
                            return (
                                <button key={idx.key} onClick={() => toggleIndex(idx.key)} style={{
                                    display: "flex", alignItems: "center", gap: 5,
                                    padding: "5px 12px", borderRadius: 6,
                                    background: on ? `${idx.color}18` : "rgba(255,255,255,0.03)",
                                    border: on ? `1px solid ${idx.color}40` : "1px solid transparent",
                                    color: on ? idx.color : T.textMuted,
                                    fontSize: "0.72rem", fontWeight: 600,
                                    cursor: "pointer", fontFamily: "var(--sans)",
                                    transition: "all 0.15s ease",
                                }}>
                                    <div style={{
                                        width: 8, height: 8, borderRadius: "50%",
                                        background: on ? idx.color : T.textMuted, opacity: on ? 1 : 0.4,
                                    }} />
                                    {idx.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Chart */}
                <div style={{ padding: "12px 8px 8px 0" }}>
                    <ResponsiveContainer width="100%" height={320}>
                        <AreaChart data={chartData} margin={{ top: 10, right: 20, left: 8, bottom: 0 }}>
                            <defs>
                                {TIMELINE_INDICES.map(idx => (
                                    <linearGradient key={idx.key} id={`tl-${idx.key}`} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor={idx.color} stopOpacity={0.25} />
                                        <stop offset="100%" stopColor={idx.color} stopOpacity={0} />
                                    </linearGradient>
                                ))}
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                            <XAxis
                                dataKey="date"
                                tick={{ fill: T.textMuted, fontSize: 11 }}
                                axisLine={{ stroke: T.border }}
                                tickLine={false}
                                tickFormatter={(v: string) => {
                                    const d = new Date(v);
                                    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
                                }}
                                interval="preserveStartEnd"
                            />
                            <YAxis
                                tick={{ fill: T.textMuted, fontSize: 11 }}
                                axisLine={false}
                                tickLine={false}
                                domain={[0, 1]}
                                tickFormatter={(v: number) => v.toFixed(1)}
                            />
                            <RTooltip content={<ChartTooltip />} />

                            {/* Forecast boundary */}
                            {forecastStartDate && (
                                <ReferenceLine
                                    x={forecastStartDate}
                                    stroke={T.gold}
                                    strokeDasharray="6 4"
                                />
                            )}

                            {/* Stress event markers */}
                            {stressEvents.map((evt, i) => {
                                const evtDate = (evt as any).date;
                                if (!evtDate) return null;
                                return (
                                    <ReferenceLine
                                        key={`stress-${i}`}
                                        x={evtDate}
                                        stroke={STRESS_COLOR[evt.severity] ?? T.gold}
                                        strokeDasharray="4 4"
                                        strokeWidth={1.5}
                                    />
                                );
                            })}

                            {/* Index areas */}
                            {TIMELINE_INDICES.map(idx => activeIndices.has(idx.key) && (
                                <Area
                                    key={idx.key}
                                    type="monotone"
                                    dataKey={idx.key}
                                    stroke={idx.color}
                                    strokeWidth={2}
                                    fill={`url(#tl-${idx.key})`}
                                    dot={false}
                                    activeDot={{ r: 4, stroke: idx.color, strokeWidth: 2, fill: T.bg }}
                                />
                            ))}
                        </AreaChart>
                    </ResponsiveContainer>
                </div>

                {/* Growth stage legend bar */}
                <div style={{
                    display: "flex", gap: 8, padding: "10px 18px 14px",
                    borderTop: `1px solid ${T.border}`,
                    overflowX: "auto", flexWrap: "wrap",
                }}>
                    {WHEAT_STAGES.map((s, i) => {
                        const isCurrent = currentStageName === s.name.toLowerCase();
                        return (
                            <div key={i} style={{
                                display: "flex", alignItems: "center", gap: 5,
                                padding: isCurrent ? "3px 10px" : "3px 8px",
                                borderRadius: 5,
                                background: isCurrent ? "rgba(16,185,129,0.12)" : "transparent",
                                border: isCurrent ? "1px solid rgba(16,185,129,0.3)" : "1px solid transparent",
                            }}>
                                <div style={{
                                    width: 6, height: 6, borderRadius: 2,
                                    background: s.dotColor,
                                }} />
                                <span style={{
                                    color: isCurrent ? T.green : T.textMuted,
                                    fontSize: "0.65rem", fontWeight: isCurrent ? 700 : 500,
                                    whiteSpace: "nowrap",
                                }}>
                                    {s.name}{isCurrent && " \u25CF"}
                                </span>
                            </div>
                        );
                    })}
                    {forecastStartDate && (
                        <div style={{ display: "flex", alignItems: "center", gap: 5, marginLeft: "auto" }}>
                            <div style={{ width: 16, height: 0, borderTop: `2px dashed ${T.gold}` }} />
                            <span style={{ color: T.gold, fontSize: "0.63rem", fontWeight: 600, whiteSpace: "nowrap" }}>
                                Forecast
                            </span>
                        </div>
                    )}
                </div>
            </div>
            )}

            {/* ── Section 2: Crop Info Cards Row ────────────────────── */}
            <div>
                <SectionHeader title="Crop Intelligence" />
                <div className="crop-info-grid">
                    {/* Crop Type */}
                    <div style={{
                        background: T.bgCard, border: `1px solid ${T.border}`,
                        borderRadius: 10, padding: "14px 16px",
                        display: "flex", flexDirection: "column", gap: 8,
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <Leaf size={14} style={{ color: T.green }} />
                            <span style={{ color: T.textMuted, fontSize: "0.68rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                Crop
                            </span>
                        </div>
                        <div style={{ color: T.text, fontSize: "1.1rem", fontWeight: 700, textTransform: "capitalize", fontFamily: "var(--serif)" }}>
                            {crop?.type ?? "--"}
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{
                                padding: "2px 8px", borderRadius: 4,
                                background: T.greenDim, color: T.green,
                                fontSize: "0.65rem", fontWeight: 700,
                            }}>
                                {((crop?.confidence ?? 0) * 100).toFixed(0)}% conf
                            </span>
                            <span style={{ color: T.textMuted, fontSize: "0.68rem", textTransform: "capitalize" }}>
                                {crop?.season ?? ""}
                            </span>
                        </div>
                    </div>

                    {/* Growth Stage */}
                    <div style={{
                        background: T.bgCard, border: `1px solid ${T.border}`,
                        borderRadius: 10, padding: "14px 16px",
                        display: "flex", flexDirection: "column", gap: 8,
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <Activity size={14} style={{ color: "#a78bfa" }} />
                            <span style={{ color: T.textMuted, fontSize: "0.68rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                Growth Stage
                            </span>
                        </div>
                        <div style={{ color: T.text, fontSize: "1rem", fontWeight: 700, textTransform: "capitalize" }}>
                            {crop?.growth_stage?.replace(/_/g, " ") ?? "--"}
                        </div>
                        <div>
                            <div style={{
                                height: 5, borderRadius: 3, background: "rgba(255,255,255,0.06)",
                                overflow: "hidden",
                            }}>
                                <div style={{
                                    height: "100%", borderRadius: 3,
                                    background: "linear-gradient(90deg, #a78bfa, #10b981)",
                                    width: `${crop?.stage_progress_pct ?? 0}%`,
                                    transition: "width 1s ease",
                                }} />
                            </div>
                            <span style={{ color: T.textDim, fontSize: "0.62rem", marginTop: 3, display: "block" }}>
                                {(crop?.stage_progress_pct ?? 0).toFixed(0)}% complete
                            </span>
                        </div>
                    </div>

                    {/* Days After Sowing */}
                    <div style={{
                        background: T.bgCard, border: `1px solid ${T.border}`,
                        borderRadius: 10, padding: "14px 16px",
                        display: "flex", flexDirection: "column", gap: 8,
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <Clock size={14} style={{ color: "#60a5fa" }} />
                            <span style={{ color: T.textMuted, fontSize: "0.68rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                Days After Sowing
                            </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                            <span style={{ color: T.text, fontSize: "1.6rem", fontWeight: 800, fontFamily: "var(--serif)", letterSpacing: "-0.02em" }}>
                                {das}
                            </span>
                            <span style={{ color: T.textMuted, fontSize: "0.72rem" }}>days</span>
                        </div>
                        <span style={{ color: T.textDim, fontSize: "0.68rem" }}>
                            Sowed ~{sowingDate.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                        </span>
                    </div>

                    {/* Harvest Window */}
                    <div style={{
                        background: T.bgCard, border: `1px solid ${T.border}`,
                        borderRadius: 10, padding: "14px 16px",
                        display: "flex", flexDirection: "column", gap: 8,
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <Calendar size={14} style={{ color: T.gold }} />
                            <span style={{ color: T.textMuted, fontSize: "0.68rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                Harvest Window
                            </span>
                        </div>
                        {harvestWindow ? (
                            <>
                                <div style={{ color: T.text, fontSize: "0.92rem", fontWeight: 700 }}>
                                    {new Date(harvestWindow.start).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                                    {" \u2014 "}
                                    {new Date(harvestWindow.end).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                                </div>
                                <span style={{ color: T.gold, fontSize: "0.68rem", fontWeight: 600 }}>
                                    {Math.max(0, Math.ceil((new Date(harvestWindow.start).getTime() - Date.now()) / 86400000))} days away
                                </span>
                            </>
                        ) : (
                            <span style={{ color: T.textMuted, fontSize: "0.85rem" }}>Not estimated</span>
                        )}
                    </div>

                    {/* Yield Estimate */}
                    <div style={{
                        background: T.bgCard, border: `1px solid ${T.border}`,
                        borderRadius: 10, padding: "14px 16px",
                        display: "flex", flexDirection: "column", gap: 8,
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <TrendingUp size={14} style={{ color: T.green }} />
                            <span style={{ color: T.textMuted, fontSize: "0.68rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>
                                Yield Estimate
                            </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                            <span style={{ color: T.text, fontSize: "1.5rem", fontWeight: 800, fontFamily: "var(--serif)", letterSpacing: "-0.02em" }}>
                                {yieldEst?.toFixed(1) ?? forecast?.yield_quintals_per_ha?.toFixed(0) ?? "--"}
                            </span>
                            <span style={{ color: T.textMuted, fontSize: "0.72rem" }}>
                                {yieldEst ? "t/ha" : "q/ha"}
                            </span>
                        </div>
                        {forecast?.confidence_interval && (
                            <span style={{ color: T.textDim, fontSize: "0.65rem" }}>
                                Range: {forecast.confidence_interval.low}\u2013{forecast.confidence_interval.high}
                                {yieldEst ? " t/ha" : " q/ha"}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            {/* ── Section 3: SAR Data Panel (only when data exists) ── */}
            {sarChartData.length > 0 && (
            <div style={{
                background: "linear-gradient(135deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.04) 100%)",
                border: `1px solid ${T.border}`, borderRadius: 14, overflow: "hidden",
                animation: "slideIn 0.5s ease",
            }}>
                <div style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "14px 18px", borderBottom: `1px solid ${T.border}`,
                    flexWrap: "wrap", gap: 10,
                }}>
                    <div>
                        <div style={{ color: T.text, fontSize: "0.88rem", fontWeight: 700 }}>SAR Radar Data</div>
                        <div style={{ color: T.textMuted, fontSize: "0.68rem", marginTop: 2 }}>
                            Sentinel-1 VH backscatter &middot; Waterlogging detection
                        </div>
                    </div>
                    {sarData && (
                        <div style={{
                            display: "flex", alignItems: "center", gap: 6,
                            padding: "5px 12px", borderRadius: 6,
                            background: sarData.waterlogging_detected ? T.redGlow : T.greenDim,
                            border: `1px solid ${sarData.waterlogging_detected ? "rgba(239,68,68,0.3)" : "rgba(16,185,129,0.3)"}`,
                        }}>
                            <Droplets size={13} style={{ color: sarData.waterlogging_detected ? T.red : T.green }} />
                            <span style={{
                                color: sarData.waterlogging_detected ? T.red : T.green,
                                fontSize: "0.72rem", fontWeight: 700,
                            }}>
                                {sarData.waterlogging_detected ? "Waterlogging Detected" : "No Waterlogging"}
                            </span>
                        </div>
                    )}
                </div>

                <div style={{ padding: "12px 8px 8px 0" }}>
                    <ResponsiveContainer width="100%" height={180}>
                        <AreaChart data={sarChartData} margin={{ top: 10, right: 20, left: 8, bottom: 0 }}>
                            <defs>
                                <linearGradient id="grad-sar" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.2} />
                                    <stop offset="100%" stopColor="#60a5fa" stopOpacity={0} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                            <XAxis
                                dataKey="date"
                                tick={{ fill: T.textMuted, fontSize: 11 }}
                                axisLine={{ stroke: T.border }}
                                tickLine={false}
                                tickFormatter={(v: string) => new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                            />
                            <YAxis
                                tick={{ fill: T.textMuted, fontSize: 11 }}
                                axisLine={false}
                                tickLine={false}
                                tickFormatter={(v: number) => `${v} dB`}
                            />
                            <RTooltip
                                content={({ active, payload, label }: any) => {
                                    if (!active || !payload?.length) return null;
                                    return (
                                        <div style={{
                                            background: "rgba(12,25,41,0.95)", border: `1px solid ${T.border}`,
                                            borderRadius: 8, padding: "8px 12px", backdropFilter: "blur(12px)",
                                        }}>
                                            <div style={{ color: T.textDim, fontSize: "0.68rem", marginBottom: 4 }}>
                                                {new Date(label).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                                            </div>
                                            <div style={{ color: "#60a5fa", fontSize: "0.82rem", fontWeight: 700 }}>
                                                {payload[0]?.value?.toFixed(1)} dB
                                            </div>
                                        </div>
                                    );
                                }}
                            />
                            <Area
                                type="monotone"
                                dataKey="vh"
                                stroke="#60a5fa"
                                strokeWidth={2}
                                fill="url(#grad-sar)"
                                dot={{ r: 3, stroke: "#60a5fa", strokeWidth: 2, fill: T.bg }}
                                activeDot={{ r: 5, stroke: "#60a5fa", strokeWidth: 2, fill: T.bg }}
                            />
                            <ReferenceLine
                                y={-10}
                                stroke="rgba(239,68,68,0.4)"
                                strokeDasharray="6 4"
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            </div>
            )}

            <div style={{ height: 12, flexShrink: 0 }} />
        </div>
    );
}

/* ═══════════════════════════════════════════════════════════════════════════════
   TAB 3 — WEATHER & SOIL
   ═══════════════════════════════════════════════════════════════════════════════ */

function WeatherSoilTab({ result, loading }: { result: AnalysisResult | null; loading: boolean }) {
    if (loading || !result) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "4rem" }}>
                <div className="auth-spinner" style={{ width: 28, height: 28 }} />
            </div>
        );
    }

    const weather = result.weather;
    const soil = result.soil;
    const history = weather?.history ?? [];
    const forecast = weather?.forecast_7day ?? [];
    const indices = weather?.indices;
    const profile = soil?.profile ?? [];

    /* ── Chart data ────────────────────────────────────────────────────── */

    // Temperature + Rainfall chart data (last 30 entries)
    const tempRainData = history.slice(-30).map(d => ({
        date: d.date.slice(5),  // "MM-DD"
        tempMax: d.temp_max,
        tempMin: d.temp_min,
        rain: d.precipitation,
    }));

    // Soil moisture chart data
    const moistureData = history.map(d => ({
        date: d.date.slice(5),
        moisture: +(d.soil_moisture * 100).toFixed(1),
    }));

    /* ── Soil helpers ──────────────────────────────────────────────────── */

    const phColor = (ph: number) => {
        if (ph < 5.5) return "#ef4444";
        if (ph < 6.0) return "#f59e0b";
        if (ph <= 7.5) return T.green;
        if (ph <= 8.0) return "#f59e0b";
        return "#ef4444";
    };

    const phLabel = (ph: number) => {
        if (ph < 5.5) return "Very Acidic";
        if (ph < 6.0) return "Acidic";
        if (ph <= 7.0) return "Neutral";
        if (ph <= 7.5) return "Slightly Alkaline";
        if (ph <= 8.0) return "Alkaline";
        return "Very Alkaline";
    };

    const layerColor = (oc: number) => {
        if (oc >= 1.5) return "rgba(16,185,129,0.35)";
        if (oc >= 0.8) return "rgba(212,168,83,0.3)";
        return "rgba(239,68,68,0.25)";
    };

    const siltPct = (clay: number, sand: number) => Math.max(0, 100 - clay - sand);

    const textureClass = (clay: number, sand: number) => {
        if (clay > 40) return "Clay";
        if (sand > 70) return "Sandy";
        if (clay > 25 && sand < 50) return "Clay Loam";
        if (sand > 50) return "Sandy Loam";
        return "Loam";
    };

    /* ── Health gauge ─────────────────────────────────────────────────── */

    const healthScore = soil?.health_score ?? 0;
    const gaugeAngle = (healthScore / 100) * 180;
    const gaugeColor = healthScore >= 75 ? T.green : healthScore >= 50 ? "#f59e0b" : "#ef4444";

    /* ── Forecast day name ────────────────────────────────────────────── */

    const dayName = (dateStr: string) => {
        try {
            const d = new Date(dateStr + "T00:00:00");
            return d.toLocaleDateString("en-US", { weekday: "short" });
        } catch { return dateStr.slice(5); }
    };

    /* ── Custom tooltip ───────────────────────────────────────────────── */

    const ChartTooltip = ({ active, payload, label }: { active?: boolean; payload?: { value: number; name: string; color: string }[]; label?: string }) => {
        if (!active || !payload?.length) return null;
        return (
            <div style={{
                background: "rgba(6,13,19,0.95)", border: `1px solid ${T.border}`,
                borderRadius: 8, padding: "8px 12px", fontSize: "0.75rem",
            }}>
                <p style={{ color: T.textDim, marginBottom: 4 }}>{label}</p>
                {payload.map((p, i) => (
                    <p key={i} style={{ color: p.color }}>
                        {p.name}: {typeof p.value === "number" ? p.value.toFixed(1) : p.value}
                    </p>
                ))}
            </div>
        );
    };

    return (
        <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.5rem" }}>

            {/* ── Section Header: Weather ─────────────────────────────── */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <CloudRain size={18} style={{ color: T.green }} />
                <h2 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.3rem" }}>
                    Weather Intelligence
                </h2>
            </div>

            {/* ── Temperature + Rainfall Chart ────────────────────────── */}
            {tempRainData.length > 0 && (
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    <p style={{ color: T.textDim, fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "1rem" }}>
                        Temperature & Rainfall — Last 30 Days
                    </p>
                    <ResponsiveContainer width="100%" height={220}>
                        <ComposedChart data={tempRainData} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                            <XAxis dataKey="date" tick={{ fill: T.textMuted, fontSize: 10 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                            <YAxis yAxisId="temp" tick={{ fill: T.textMuted, fontSize: 10 }} tickLine={false} axisLine={false} domain={["auto", "auto"]} unit="°" />
                            <YAxis yAxisId="rain" orientation="right" tick={{ fill: T.textMuted, fontSize: 10 }} tickLine={false} axisLine={false} domain={[0, "auto"]} unit="mm" />
                            <RTooltip content={<ChartTooltip />} />
                            <Bar yAxisId="rain" dataKey="rain" name="Rainfall" fill="rgba(59,130,246,0.4)" radius={[2, 2, 0, 0]} />
                            <Line yAxisId="temp" type="monotone" dataKey="tempMax" name="Max Temp" stroke="#ef4444" strokeWidth={1.5} dot={false} />
                            <Line yAxisId="temp" type="monotone" dataKey="tempMin" name="Min Temp" stroke="#3b82f6" strokeWidth={1.5} dot={false} />
                        </ComposedChart>
                    </ResponsiveContainer>
                </div>
            )}

            {/* ── Soil Moisture Chart ─────────────────────────────────── */}
            {moistureData.length > 0 && (
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    <p style={{ color: T.textDim, fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "1rem" }}>
                        Soil Moisture Over Time
                    </p>
                    <ResponsiveContainer width="100%" height={180}>
                        <AreaChart data={moistureData} margin={{ top: 5, right: 10, left: -15, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                            <XAxis dataKey="date" tick={{ fill: T.textMuted, fontSize: 10 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                            <YAxis tick={{ fill: T.textMuted, fontSize: 10 }} tickLine={false} axisLine={false} unit="%" domain={[0, 60]} />
                            <RTooltip content={<ChartTooltip />} />
                            <ReferenceLine y={20} stroke="rgba(239,68,68,0.4)" strokeDasharray="4 4" label={{ value: "Stress threshold", fill: "rgba(239,68,68,0.5)", fontSize: 10, position: "insideTopRight" }} />
                            <Area type="monotone" dataKey="moisture" name="Moisture" stroke={T.green} fill={T.greenDim} strokeWidth={1.5} />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            )}

            {/* ── Key Weather Metrics ─────────────────────────────────── */}
            {indices && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "0.75rem" }}>
                    {[
                        { label: "Rainfall (30d)", value: `${indices.cumulative_rain_30d.toFixed(0)} mm`, color: "#3b82f6", icon: <CloudRain size={15} /> },
                        { label: "Growing Degree Days", value: indices.gdd.toFixed(0), color: T.gold, icon: <Sun size={15} /> },
                        { label: "Drought Days", value: String(indices.drought_days), color: indices.drought_days > 10 ? "#ef4444" : T.green, icon: <Thermometer size={15} /> },
                        { label: "Water Balance", value: `${indices.water_balance > 0 ? "+" : ""}${indices.water_balance.toFixed(0)} mm`, color: indices.water_balance >= 0 ? T.green : "#ef4444", icon: <Droplets size={15} /> },
                    ].map((m, i) => (
                        <div key={i} style={{
                            background: T.bgCard, border: `1px solid ${T.border}`,
                            borderRadius: 10, padding: "1rem",
                        }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                                <span style={{ color: m.color, opacity: 0.7 }}>{m.icon}</span>
                                <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase" }}>{m.label}</p>
                            </div>
                            <p style={{ color: m.color, fontFamily: "var(--serif)", fontSize: "1.5rem", lineHeight: 1 }}>{m.value}</p>
                        </div>
                    ))}
                    {/* Heat stress + extra info row */}
                    <div style={{
                        gridColumn: "1 / -1",
                        display: "flex", gap: "0.75rem",
                    }}>
                        <div style={{
                            flex: 1, background: T.bgCard, border: `1px solid ${T.border}`,
                            borderRadius: 10, padding: "0.85rem 1rem",
                            display: "flex", alignItems: "center", gap: 10,
                        }}>
                            <Thermometer size={15} style={{ color: indices.heat_stress_days > 3 ? "#ef4444" : T.green }} />
                            <div>
                                <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, textTransform: "uppercase" }}>Heat Stress Days</p>
                                <p style={{ color: indices.heat_stress_days > 3 ? "#ef4444" : T.green, fontSize: "1.1rem", fontWeight: 700 }}>{indices.heat_stress_days}</p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── 7-Day Forecast Strip ────────────────────────────────── */}
            {forecast.length > 0 && (
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    <p style={{ color: T.textDim, fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "1rem" }}>
                        7-Day Forecast
                    </p>
                    <div style={{ display: "flex", gap: "0.5rem", overflowX: "auto" }}>
                        {forecast.slice(0, 7).map((d, i) => {
                            const hasRain = d.precipitation > 0;
                            return (
                                <div key={i} style={{
                                    flex: "1 0 0", minWidth: 90,
                                    background: hasRain ? "rgba(59,130,246,0.06)" : T.bgCardAlt,
                                    border: `1px solid ${hasRain ? "rgba(59,130,246,0.2)" : T.border}`,
                                    borderRadius: 10, padding: "0.85rem 0.6rem",
                                    textAlign: "center",
                                }}>
                                    <p style={{ color: T.textDim, fontSize: "0.7rem", fontWeight: 600, marginBottom: 6 }}>
                                        {dayName(d.date)}
                                    </p>
                                    <p style={{ color: T.text, fontSize: "0.65rem", marginBottom: 2 }}>
                                        {d.date.slice(5)}
                                    </p>
                                    <div style={{ margin: "8px 0" }}>
                                        {hasRain ? (
                                            <CloudRain size={20} style={{ color: "#3b82f6", margin: "0 auto" }} />
                                        ) : (
                                            <Sun size={20} style={{ color: T.gold, margin: "0 auto" }} />
                                        )}
                                    </div>
                                    <p style={{ color: T.text, fontSize: "0.85rem", fontWeight: 700 }}>
                                        {d.temp_max.toFixed(0)}°
                                        <span style={{ color: T.textMuted, fontWeight: 400 }}> / {d.temp_min.toFixed(0)}°</span>
                                    </p>
                                    {hasRain && (
                                        <p style={{ color: "#3b82f6", fontSize: "0.7rem", marginTop: 4 }}>
                                            {d.precipitation.toFixed(1)} mm
                                        </p>
                                    )}
                                    <p style={{ color: T.textMuted, fontSize: "0.6rem", marginTop: 4 }}>
                                        <Wind size={10} style={{ display: "inline", verticalAlign: "middle", marginRight: 2 }} />
                                        {d.humidity}% RH
                                    </p>
                                </div>
                            );
                        })}
                    </div>

                    {/* Actionable callout */}
                    {(() => {
                        const rainDay = forecast.find(d => d.precipitation > 2);
                        if (!rainDay) return null;
                        const rDayName = dayName(rainDay.date);
                        return (
                            <div style={{
                                marginTop: "1rem", padding: "0.75rem 1rem",
                                background: "rgba(59,130,246,0.08)", border: "1px solid rgba(59,130,246,0.2)",
                                borderRadius: 8, display: "flex", alignItems: "center", gap: 10,
                            }}>
                                <AlertCircle size={16} style={{ color: "#3b82f6", flexShrink: 0 }} />
                                <p style={{ color: "rgba(255,255,255,0.7)", fontSize: "0.8rem" }}>
                                    Rain expected <strong style={{ color: "#3b82f6" }}>{rDayName}</strong> ({rainDay.precipitation.toFixed(1)} mm) — consider delaying pesticide or fertilizer application.
                                </p>
                            </div>
                        );
                    })()}
                </div>
            )}

            {/* ── Section Header: Soil ────────────────────────────────── */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: "0.5rem" }}>
                <Layers size={18} style={{ color: T.gold }} />
                <h2 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.3rem" }}>
                    Soil Profile
                </h2>
                {soil?.classification && (
                    <span style={{
                        marginLeft: "auto", fontSize: "0.75rem", color: T.textDim,
                        background: T.bgCardAlt, padding: "4px 12px", borderRadius: 6,
                        border: `1px solid ${T.border}`,
                    }}>
                        {soil.classification}
                    </span>
                )}
            </div>

            {/* ── Soil Column + Properties Table ──────────────────────── */}
            <div style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: "1.25rem" }}>

                {/* Soil column diagram */}
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1rem", display: "flex", flexDirection: "column", gap: 0,
                }}>
                    <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "0.75rem", textAlign: "center" }}>
                        Soil Layers
                    </p>
                    {profile.length > 0 ? profile.map((layer, i) => {
                        const heights: Record<string, number> = { "0-5cm": 40, "5-15cm": 55, "15-30cm": 70, "30-60cm": 90 };
                        const h = heights[layer.depth] ?? 60;
                        return (
                            <div key={i} style={{
                                height: h, background: layerColor(layer.organic_carbon),
                                borderTop: i === 0 ? `2px solid rgba(16,185,129,0.4)` : `1px dashed rgba(255,255,255,0.1)`,
                                display: "flex", alignItems: "center", justifyContent: "space-between",
                                padding: "0 10px",
                            }}>
                                <span style={{ color: T.textDim, fontSize: "0.7rem", fontWeight: 600 }}>{layer.depth}</span>
                                <span style={{ color: T.textMuted, fontSize: "0.6rem" }}>OC {layer.organic_carbon} g/kg</span>
                            </div>
                        );
                    }) : (
                        <p style={{ color: T.textMuted, fontSize: "0.75rem", textAlign: "center", padding: "2rem 0" }}>No profile data</p>
                    )}
                    {profile.length > 0 && (
                        <div style={{ height: 20, background: "rgba(139,90,43,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ color: T.textMuted, fontSize: "0.55rem" }}>Bedrock</span>
                        </div>
                    )}
                </div>

                {/* Properties table */}
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1rem", overflowX: "auto",
                }}>
                    <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "0.75rem" }}>
                        Soil Properties by Layer
                    </p>
                    {profile.length > 0 ? (
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.75rem" }}>
                            <thead>
                                <tr>
                                    {["Depth", "Texture", "Clay%", "Sand%", "Silt%", "OC (g/kg)", "pH", "N", "CEC"].map(h => (
                                        <th key={h} style={{
                                            color: T.textMuted, fontWeight: 600, fontSize: "0.65rem",
                                            textAlign: "left", padding: "6px 8px",
                                            borderBottom: `1px solid ${T.border}`,
                                        }}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {profile.map((l, i) => (
                                    <tr key={i}>
                                        <td style={{ color: T.textDim, padding: "8px", borderBottom: `1px solid ${T.border}`, fontWeight: 600 }}>{l.depth}</td>
                                        <td style={{ color: T.text, padding: "8px", borderBottom: `1px solid ${T.border}` }}>{textureClass(l.clay_pct, l.sand_pct)}</td>
                                        <td style={{ color: T.textDim, padding: "8px", borderBottom: `1px solid ${T.border}` }}>{l.clay_pct}</td>
                                        <td style={{ color: T.textDim, padding: "8px", borderBottom: `1px solid ${T.border}` }}>{l.sand_pct}</td>
                                        <td style={{ color: T.textDim, padding: "8px", borderBottom: `1px solid ${T.border}` }}>{siltPct(l.clay_pct, l.sand_pct)}</td>
                                        <td style={{
                                            padding: "8px", borderBottom: `1px solid ${T.border}`,
                                            color: l.organic_carbon >= 1.0 ? T.green : l.organic_carbon >= 0.5 ? "#f59e0b" : "#ef4444",
                                        }}>{l.organic_carbon}</td>
                                        <td style={{ padding: "8px", borderBottom: `1px solid ${T.border}` }}>
                                            <span style={{
                                                display: "inline-flex", alignItems: "center", gap: 4,
                                                color: phColor(l.ph), fontWeight: 600,
                                            }}>
                                                {l.ph}
                                                <span style={{ fontSize: "0.55rem", opacity: 0.7, fontWeight: 400 }}>{phLabel(l.ph)}</span>
                                            </span>
                                        </td>
                                        <td style={{
                                            padding: "8px", borderBottom: `1px solid ${T.border}`,
                                            color: l.nitrogen >= 0.08 ? T.green : "#f59e0b",
                                        }}>{l.nitrogen}%</td>
                                        <td style={{ color: T.textDim, padding: "8px", borderBottom: `1px solid ${T.border}` }}>{l.cec}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    ) : (
                        <p style={{ color: T.textMuted, fontSize: "0.75rem", padding: "2rem 0", textAlign: "center" }}>No profile data</p>
                    )}

                    {/* Water Holding Capacity */}
                    {soil?.water_holding_capacity != null && (
                        <div style={{
                            marginTop: "0.75rem", padding: "0.6rem 0.75rem",
                            background: T.bgCardAlt, borderRadius: 8,
                            display: "flex", alignItems: "center", gap: 8,
                        }}>
                            <Droplets size={14} style={{ color: "#3b82f6" }} />
                            <span style={{ color: T.textDim, fontSize: "0.75rem" }}>Water Holding Capacity:</span>
                            <span style={{ color: T.text, fontSize: "0.85rem", fontWeight: 700 }}>
                                {(soil.water_holding_capacity * 100).toFixed(0)}%
                            </span>
                        </div>
                    )}
                </div>
            </div>

            {/* ── Health Score Gauge + Limiting Factors ────────────────── */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem" }}>

                {/* Gauge */}
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.5rem", textAlign: "center",
                }}>
                    <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "1rem" }}>
                        Soil Health Score
                    </p>
                    <div style={{ position: "relative", width: 160, height: 90, margin: "0 auto" }}>
                        <svg width="160" height="90" viewBox="0 0 160 90">
                            {/* Background arc */}
                            <path d="M 10 85 A 70 70 0 0 1 150 85" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="12" strokeLinecap="round" />
                            {/* Value arc */}
                            <path
                                d="M 10 85 A 70 70 0 0 1 150 85"
                                fill="none"
                                stroke={gaugeColor}
                                strokeWidth="12"
                                strokeLinecap="round"
                                strokeDasharray={`${(gaugeAngle / 180) * 220} 220`}
                                style={{ transition: "stroke-dasharray 0.8s ease" }}
                            />
                        </svg>
                        <div style={{ position: "absolute", bottom: 0, left: "50%", transform: "translateX(-50%)" }}>
                            <p style={{ color: gaugeColor, fontFamily: "var(--serif)", fontSize: "2rem", lineHeight: 1 }}>{healthScore}</p>
                            <p style={{ color: T.textMuted, fontSize: "0.6rem" }}>/100</p>
                        </div>
                    </div>
                </div>

                {/* Limiting factors + recommendations */}
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    {soil?.limiting_factors && soil.limiting_factors.length > 0 && (
                        <>
                            <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "0.6rem" }}>
                                Limiting Factors
                            </p>
                            {soil.limiting_factors.map((f, i) => (
                                <div key={i} style={{
                                    display: "flex", alignItems: "flex-start", gap: 6,
                                    marginBottom: 6, fontSize: "0.8rem", color: "#f59e0b",
                                }}>
                                    <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                                    <span>{f}</span>
                                </div>
                            ))}
                        </>
                    )}

                    {soil?.recommendations && soil.recommendations.length > 0 && (
                        <>
                            <p style={{
                                color: T.textMuted, fontSize: "0.65rem", fontWeight: 600,
                                letterSpacing: "0.05em", textTransform: "uppercase",
                                marginBottom: "0.6rem",
                                marginTop: soil?.limiting_factors?.length ? "1rem" : 0,
                            }}>
                                Recommendations
                            </p>
                            {soil.recommendations.map((r, i) => (
                                <div key={i} style={{
                                    display: "flex", alignItems: "flex-start", gap: 6,
                                    marginBottom: 6, fontSize: "0.8rem", color: "rgba(255,255,255,0.6)",
                                }}>
                                    <CheckCircle size={13} style={{ color: T.green, flexShrink: 0, marginTop: 2 }} />
                                    <span>{r}</span>
                                </div>
                            ))}
                        </>
                    )}

                    {(!soil?.limiting_factors?.length && !soil?.recommendations?.length) && (
                        <p style={{ color: T.textMuted, fontSize: "0.8rem", padding: "1.5rem 0", textAlign: "center" }}>
                            No limiting factors detected
                        </p>
                    )}
                </div>
            </div>

            {/* No data fallback */}
            {!weather && profile.length === 0 && (
                <div style={{
                    background: T.bgCard, border: `1px dashed ${T.border}`,
                    borderRadius: 12, padding: "3rem", textAlign: "center",
                }}>
                    <CloudRain size={32} style={{ color: T.textMuted, margin: "0 auto 1rem" }} />
                    <p style={{ color: T.textDim, fontSize: "0.9rem" }}>
                        Weather and soil data not available for this analysis.
                    </p>
                </div>
            )}
        </div>
    );
}


/* ═══════════════════════════════════════════════════════════════════════════════
   TAB 4 — MARKET
   ═══════════════════════════════════════════════════════════════════════════════ */

function MarketTab({ result, loading }: { result: AnalysisResult | null; loading: boolean }) {
    if (loading || !result) {
        return (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "4rem" }}>
                <div className="auth-spinner" style={{ width: 28, height: 28 }} />
            </div>
        );
    }

    const market = result.market;
    const forecast = result.forecast;
    const crop = result.crop;

    if (!market) {
        return (
            <div style={{ padding: "3rem", textAlign: "center" }}>
                <TrendingUp size={32} style={{ color: T.textMuted, margin: "0 auto 1rem" }} />
                <p style={{ color: T.textDim, fontSize: "0.9rem" }}>Market data not available for this analysis.</p>
            </div>
        );
    }

    const priceVsMsp = market.msp > 0 ? ((market.modal_price_per_quintal - market.msp) / market.msp * 100) : 0;
    const trendColor = market.price_trend === "rising" ? T.green : market.price_trend === "falling" ? T.red : T.gold;
    const trendIcon = market.price_trend === "rising" ? <TrendingUp size={16} /> : market.price_trend === "falling" ? <TrendingDown size={16} /> : <Minus size={16} />;
    const yieldQPerHa = forecast?.yield_quintals_per_ha ?? 0;
    const revenueCalc = yieldQPerHa * market.modal_price_per_quintal;

    return (
        <div style={{ padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1.5rem", overflow: "auto", flex: 1 }}>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <TrendingUp size={18} style={{ color: T.green }} />
                <h2 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.3rem" }}>
                    Market Intelligence
                </h2>
            </div>

            {/* Price Cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
                {/* Current Price */}
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                        Market Price
                    </p>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                        <span style={{ color: T.text, fontSize: "1.8rem", fontWeight: 800, fontFamily: "var(--serif)" }}>
                            ₹{market.modal_price_per_quintal.toLocaleString()}
                        </span>
                        <span style={{ color: T.textMuted, fontSize: "0.75rem" }}>/quintal</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
                        <span style={{ color: trendColor, display: "flex" }}>{trendIcon}</span>
                        <span style={{ color: trendColor, fontSize: "0.78rem", fontWeight: 600, textTransform: "capitalize" }}>
                            {market.price_trend}
                        </span>
                    </div>
                </div>

                {/* MSP */}
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                        MSP (Min. Support Price)
                    </p>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                        <span style={{ color: T.text, fontSize: "1.8rem", fontWeight: 800, fontFamily: "var(--serif)" }}>
                            ₹{market.msp.toLocaleString()}
                        </span>
                        <span style={{ color: T.textMuted, fontSize: "0.75rem" }}>/quintal</span>
                    </div>
                    {market.msp > 0 && (
                        <div style={{ marginTop: 8 }}>
                            <span style={{
                                padding: "3px 10px", borderRadius: 6,
                                background: priceVsMsp >= 0 ? T.greenDim : "rgba(239,68,68,0.12)",
                                color: priceVsMsp >= 0 ? T.green : T.red,
                                fontSize: "0.72rem", fontWeight: 700,
                            }}>
                                {priceVsMsp >= 0 ? "+" : ""}{priceVsMsp.toFixed(1)}% vs MSP
                            </span>
                        </div>
                    )}
                </div>

                {/* Revenue per Hectare */}
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
                        Est. Revenue / Hectare
                    </p>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                        <span style={{ color: T.green, fontSize: "1.8rem", fontWeight: 800, fontFamily: "var(--serif)" }}>
                            ₹{(market.revenue_per_hectare || revenueCalc).toLocaleString()}
                        </span>
                    </div>
                    <span style={{ color: T.textMuted, fontSize: "0.72rem", marginTop: 8, display: "block" }}>
                        Based on {yieldQPerHa} q/ha yield estimate
                    </span>
                </div>
            </div>

            {/* Revenue Breakdown */}
            <div style={{
                background: T.bgCard, border: `1px solid ${T.border}`,
                borderRadius: 12, padding: "1.25rem",
            }}>
                <p style={{ color: T.textMuted, fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "1rem" }}>
                    Revenue Breakdown
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {[
                        { label: "Crop", value: (crop?.type ?? "").charAt(0).toUpperCase() + (crop?.type ?? "").slice(1), sub: `${crop?.season ?? ""} season` },
                        { label: "Yield Estimate", value: `${yieldQPerHa} q/ha`, sub: forecast?.confidence_interval ? `Range: ${forecast.confidence_interval.low}–${forecast.confidence_interval.high} q/ha` : "" },
                        { label: "Market Price", value: `₹${market.modal_price_per_quintal.toLocaleString()}/q`, sub: `Trend: ${market.price_trend}` },
                        { label: "Gross Revenue", value: `₹${(market.revenue_per_hectare || revenueCalc).toLocaleString()}/ha`, sub: `${yieldQPerHa} q × ₹${market.modal_price_per_quintal.toLocaleString()}`, highlight: true },
                    ].map((row, i) => (
                        <div key={i} style={{
                            display: "flex", alignItems: "center", justifyContent: "space-between",
                            padding: "10px 12px", borderRadius: 8,
                            background: (row as any).highlight ? "rgba(16,185,129,0.06)" : "rgba(255,255,255,0.02)",
                            border: (row as any).highlight ? "1px solid rgba(16,185,129,0.15)" : `1px solid ${T.border}`,
                        }}>
                            <div>
                                <span style={{ color: T.text, fontSize: "0.85rem", fontWeight: 600 }}>{row.label}</span>
                                {row.sub && <span style={{ color: T.textMuted, fontSize: "0.7rem", marginLeft: 8 }}>{row.sub}</span>}
                            </div>
                            <span style={{
                                color: (row as any).highlight ? T.green : T.text,
                                fontSize: (row as any).highlight ? "1.1rem" : "0.9rem",
                                fontWeight: 700, fontFamily: "var(--serif)",
                            }}>
                                {row.value}
                            </span>
                        </div>
                    ))}
                </div>
            </div>

            {/* Harvest Window */}
            {forecast?.harvest_window && (
                <div style={{
                    padding: "1rem 1.25rem", borderRadius: 12,
                    background: "rgba(212,168,83,0.06)", border: "1px solid rgba(212,168,83,0.2)",
                    display: "flex", alignItems: "center", gap: 12,
                }}>
                    <Calendar size={20} style={{ color: T.gold, flexShrink: 0 }} />
                    <div>
                        <p style={{ color: T.text, fontSize: "0.88rem", fontWeight: 600 }}>
                            Optimal Harvest Window
                        </p>
                        <p style={{ color: T.textDim, fontSize: "0.8rem", marginTop: 2 }}>
                            {new Date(forecast.harvest_window.optimal_start).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}
                            {" — "}
                            {new Date(forecast.harvest_window.optimal_end).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}
                            <span style={{ color: T.gold, marginLeft: 8, fontWeight: 600 }}>
                                ({Math.max(0, Math.ceil((new Date(forecast.harvest_window.optimal_start).getTime() - Date.now()) / 86400000))} days away)
                            </span>
                        </p>
                    </div>
                </div>
            )}

            {/* MSP Advice */}
            {priceVsMsp > 0 && (
                <div style={{
                    padding: "1rem 1.25rem", borderRadius: 12,
                    background: T.greenDim, border: "1px solid rgba(16,185,129,0.2)",
                    display: "flex", alignItems: "flex-start", gap: 12,
                }}>
                    <CheckCircle size={18} style={{ color: T.green, flexShrink: 0, marginTop: 2 }} />
                    <div>
                        <p style={{ color: T.green, fontSize: "0.85rem", fontWeight: 600 }}>Market Price Above MSP</p>
                        <p style={{ color: T.textDim, fontSize: "0.8rem", marginTop: 4 }}>
                            Current market price is {priceVsMsp.toFixed(1)}% above the Minimum Support Price. Consider selling at market rate for better returns.
                        </p>
                    </div>
                </div>
            )}
            {priceVsMsp < 0 && (
                <div style={{
                    padding: "1rem 1.25rem", borderRadius: 12,
                    background: "rgba(249,115,22,0.06)", border: "1px solid rgba(249,115,22,0.2)",
                    display: "flex", alignItems: "flex-start", gap: 12,
                }}>
                    <AlertTriangle size={18} style={{ color: T.orange, flexShrink: 0, marginTop: 2 }} />
                    <div>
                        <p style={{ color: T.orange, fontSize: "0.85rem", fontWeight: 600 }}>Market Price Below MSP</p>
                        <p style={{ color: T.textDim, fontSize: "0.8rem", marginTop: 4 }}>
                            Current market price is {Math.abs(priceVsMsp).toFixed(1)}% below MSP. Consider selling through government procurement centers at MSP rate of ₹{market.msp.toLocaleString()}/quintal.
                        </p>
                    </div>
                </div>
            )}

            {/* Yield Confidence */}
            {forecast?.confidence_interval && (
                <div style={{
                    background: T.bgCard, border: `1px solid ${T.border}`,
                    borderRadius: 12, padding: "1.25rem",
                }}>
                    <p style={{ color: T.textMuted, fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "1rem" }}>
                        Yield & Revenue Range
                    </p>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0.75rem", textAlign: "center" }}>
                        {[
                            { label: "Low", yield: forecast.confidence_interval.low, color: T.red },
                            { label: "Expected", yield: yieldQPerHa, color: T.green },
                            { label: "High", yield: forecast.confidence_interval.high, color: "#3b82f6" },
                        ].map((s, i) => (
                            <div key={i} style={{
                                padding: "1rem", borderRadius: 8,
                                background: i === 1 ? "rgba(16,185,129,0.06)" : "rgba(255,255,255,0.02)",
                                border: i === 1 ? "1px solid rgba(16,185,129,0.15)" : `1px solid ${T.border}`,
                            }}>
                                <p style={{ color: s.color, fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", marginBottom: 6 }}>{s.label}</p>
                                <p style={{ color: T.text, fontSize: "1.2rem", fontWeight: 800, fontFamily: "var(--serif)" }}>{s.yield} q/ha</p>
                                <p style={{ color: T.textMuted, fontSize: "0.72rem", marginTop: 4 }}>
                                    ₹{(s.yield * market.modal_price_per_quintal).toLocaleString()}/ha
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}


/* ═══════════════════════════════════════════════════════════════════════════════
   FIELDCERT MINT MODAL
   ═══════════════════════════════════════════════════════════════════════════════ */

type MintStep = "idle" | "connecting" | "uploading" | "approve" | "minting" | "confirmed" | "error";

interface MintResult {
    tokenId: string;
    txHash: string;
    ipfsUrl: string;
    ipfsCid: string;
    walletAddress: string;
}

interface CreditScore {
    score: number;
    num_seasons: number;
    avg_health: number;
}

interface CertItem {
    token_id: number;
    gps_lat: number;
    gps_lon: number;
    crop_type: string;
    health_score: number;
    yield_percentile: number;
    analysis_timestamp: number;
    season_id: string;
    ipfs_hash: string;
    ipfs_url: string;
}

const SEPOLIA_EXPLORER = "https://sepolia.etherscan.io";

const STEP_LABELS: Record<MintStep, string> = {
    idle: "",
    connecting: "Connecting wallet...",
    uploading: "Uploading metadata to IPFS...",
    approve: "Approve transaction in MetaMask...",
    minting: "Minting on Ethereum...",
    confirmed: "Confirmed!",
    error: "Transaction failed",
};

function MintProgressDot({ active, done }: { active: boolean; done: boolean }) {
    return (
        <div style={{
            width: 10, height: 10, borderRadius: "50%",
            background: done ? T.green : active ? T.gold : "rgba(255,255,255,0.1)",
            transition: "all 0.3s",
            boxShadow: active ? `0 0 8px ${T.gold}60` : done ? `0 0 8px ${T.green}40` : "none",
        }} />
    );
}

function FieldCertModal({ analysisId, onClose }: { analysisId: string; onClose: () => void }) {
    const [step, setStep] = useState<MintStep>("idle");
    const [walletAddress, setWalletAddress] = useState<string | null>(null);
    const [mintResult, setMintResult] = useState<MintResult | null>(null);
    const [error, setError] = useState<string | null>(null);

    // Credit score & certs
    const [creditScore, setCreditScore] = useState<CreditScore | null>(null);
    const [certs, setCerts] = useState<CertItem[]>([]);
    const [certsLoading, setCertsLoading] = useState(false);

    const steps: MintStep[] = ["connecting", "uploading", "approve", "minting", "confirmed"];
    const currentIdx = steps.indexOf(step);

    // Fetch credit score + certs when wallet connected
    useEffect(() => {
        if (!walletAddress) return;
        let cancelled = false;
        setCertsLoading(true);

        Promise.allSettled([
            fetch(`${getBackendUrl()}/api/blockchain/credit-score/${walletAddress}`).then(r => r.ok ? r.json() : null),
            fetch(`${getBackendUrl()}/api/blockchain/certs/${walletAddress}`).then(r => r.ok ? r.json() : null),
        ]).then(([csResult, certsResult]) => {
            if (cancelled) return;
            if (csResult.status === "fulfilled" && csResult.value) setCreditScore(csResult.value);
            if (certsResult.status === "fulfilled" && certsResult.value) setCerts(certsResult.value);
            setCertsLoading(false);
        });

        return () => { cancelled = true; };
    }, [walletAddress]);

    async function connectWallet() {
        setStep("connecting");
        setError(null);
        try {
            if (!(window as any).ethereum) throw new Error("MetaMask not found. Please install MetaMask.");
            const { BrowserProvider } = await import("ethers");
            const provider = new BrowserProvider((window as any).ethereum);
            const accounts = await provider.send("eth_requestAccounts", []);
            if (!accounts[0]) throw new Error("No account selected");
            setWalletAddress(accounts[0]);
            setStep("idle");
        } catch (e: any) {
            setError(e?.message || "Failed to connect wallet");
            setStep("error");
        }
    }

    async function handleMint() {
        if (!walletAddress) return;
        setError(null);

        try {
            // Step 1: Upload metadata to IPFS via backend
            setStep("uploading");
            const prepRes = await fetch(`${getBackendUrl()}/api/blockchain/prepare-mint`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ analysis_id: analysisId }),
            });
            if (!prepRes.ok) {
                const body = await prepRes.json().catch(() => ({}));
                throw new Error(body.detail || "Failed to prepare mint data");
            }
            const prepData = await prepRes.json();

            // Step 2: Switch to Sepolia network
            setStep("approve");
            const SEPOLIA_CHAIN_ID = "0xaa36a7"; // 11155111
            try {
                await (window as any).ethereum.request({
                    method: "wallet_switchEthereumChain",
                    params: [{ chainId: SEPOLIA_CHAIN_ID }],
                });
            } catch (switchErr: any) {
                // 4902 = chain not added yet
                if (switchErr.code === 4902) {
                    await (window as any).ethereum.request({
                        method: "wallet_addEthereumChain",
                        params: [{
                            chainId: SEPOLIA_CHAIN_ID,
                            chainName: "Sepolia Testnet",
                            nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 },
                            rpcUrls: ["https://rpc.sepolia.org"],
                            blockExplorerUrls: ["https://sepolia.etherscan.io"],
                        }],
                    });
                } else {
                    throw switchErr;
                }
            }

            const { BrowserProvider, Contract } = await import("ethers");
            const provider = new BrowserProvider((window as any).ethereum);
            const signer = await provider.getSigner();

            const contract = new Contract(
                prepData.contract_address,
                prepData.contract_abi,
                signer,
            );

            const certData = prepData.encoded_cert_data;
            const structArg = [
                certData.gpsLat,
                certData.gpsLon,
                certData.cropType,
                certData.healthScore,
                certData.yieldEstimatePercentile,
                certData.analysisTimestamp,
                certData.seasonId,
                certData.ipfsMetadataHash,
            ];

            // Step 3: Send tx from user's wallet
            setStep("minting");
            const tx = await contract.mintCert(structArg);
            const receipt = await tx.wait();

            // Parse token ID from FieldCertMinted event
            let tokenId = "?";
            for (const log of receipt.logs) {
                try {
                    const parsed = contract.interface.parseLog({ topics: [...log.topics], data: log.data });
                    if (parsed?.name === "FieldCertMinted") {
                        tokenId = parsed.args[0].toString();
                        break;
                    }
                } catch { /* not our event */ }
            }

            setMintResult({
                tokenId,
                txHash: receipt.hash,
                ipfsUrl: prepData.ipfs_url,
                ipfsCid: prepData.ipfs_cid,
                walletAddress,
            });
            setStep("confirmed");

        } catch (e: any) {
            const msg = e?.reason || e?.message || "Transaction failed";
            setError(msg.length > 200 ? msg.slice(0, 200) + "..." : msg);
            setStep("error");
        }
    }

    function creditScoreColor(s: number) {
        if (s >= 700) return T.green;
        if (s >= 400) return T.gold;
        return T.red;
    }

    return (
        <div style={{
            position: "fixed", inset: 0, zIndex: 9999,
            background: "rgba(0,0,0,0.7)", backdropFilter: "blur(8px)",
            display: "flex", alignItems: "center", justifyContent: "center",
            padding: "1rem",
        }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <div style={{
                background: T.navy, border: `1px solid ${T.border}`,
                borderRadius: 16, width: "100%", maxWidth: 520,
                maxHeight: "90vh", overflow: "auto",
                padding: "1.75rem",
            }}>
                {/* Header */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.25rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div style={{
                            width: 36, height: 36, borderRadius: 10,
                            background: T.greenDim, display: "flex",
                            alignItems: "center", justifyContent: "center",
                        }}>
                            <Shield size={18} style={{ color: T.green }} />
                        </div>
                        <div>
                            <h2 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.2rem", lineHeight: 1.2 }}>
                                Mint FieldCert
                            </h2>
                            <p style={{ color: T.textMuted, fontSize: "0.72rem" }}>Sepolia Testnet</p>
                        </div>
                    </div>
                    <button onClick={onClose} style={{
                        background: "none", border: "none", cursor: "pointer",
                        color: T.textMuted, padding: 4,
                    }}>
                        <X size={18} />
                    </button>
                </div>

                {/* Wallet connection */}
                {!walletAddress ? (
                    <button onClick={connectWallet} disabled={step === "connecting"} style={{
                        width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
                        padding: "12px 0", borderRadius: 10,
                        background: "rgba(255,255,255,0.06)", border: `1px solid ${T.border}`,
                        color: T.text, fontWeight: 700, fontSize: "0.9rem",
                        fontFamily: "var(--sans)", cursor: step === "connecting" ? "wait" : "pointer",
                        opacity: step === "connecting" ? 0.6 : 1,
                    }}>
                        {step === "connecting"
                            ? <div className="auth-spinner" style={{ width: 16, height: 16 }} />
                            : <Wallet size={18} />
                        }
                        {step === "connecting" ? "Connecting..." : "Connect MetaMask Wallet"}
                    </button>
                ) : (
                    <div style={{
                        display: "flex", alignItems: "center", gap: 8,
                        padding: "10px 14px", borderRadius: 10,
                        background: T.greenDim, border: `1px solid rgba(16,185,129,0.2)`,
                        marginBottom: "1rem",
                    }}>
                        <Wallet size={15} style={{ color: T.green }} />
                        <span style={{ color: T.green, fontSize: "0.8rem", fontWeight: 600, fontFamily: "monospace" }}>
                            {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
                        </span>
                        <a
                            href={`${SEPOLIA_EXPLORER}/address/${walletAddress}`}
                            target="_blank" rel="noopener noreferrer"
                            style={{ marginLeft: "auto", color: T.textMuted, display: "flex" }}
                        >
                            <ExternalLink size={13} />
                        </a>
                    </div>
                )}

                {/* Progress steps (visible during/after minting) */}
                {currentIdx >= 0 && step !== "idle" && step !== "error" && (
                    <div style={{
                        display: "flex", alignItems: "center", gap: 6,
                        padding: "12px 14px", borderRadius: 10,
                        background: "rgba(255,255,255,0.03)", border: `1px solid ${T.border}`,
                        marginBottom: "1rem",
                    }}>
                        {steps.map((s, i) => (
                            <MintProgressDot key={s} active={i === currentIdx} done={i < currentIdx} />
                        ))}
                        <span style={{
                            color: step === "confirmed" ? T.green : T.gold,
                            fontSize: "0.8rem", fontWeight: 600, marginLeft: 8,
                        }}>
                            {STEP_LABELS[step]}
                        </span>
                    </div>
                )}

                {/* Error */}
                {error && (
                    <div style={{
                        padding: "10px 14px", borderRadius: 10,
                        background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)",
                        marginBottom: "1rem", display: "flex", alignItems: "flex-start", gap: 8,
                    }}>
                        <AlertTriangle size={16} style={{ color: T.red, flexShrink: 0, marginTop: 2 }} />
                        <div style={{ flex: 1 }}>
                            <p style={{ color: T.red, fontSize: "0.8rem", fontWeight: 600, marginBottom: 6 }}>{error}</p>
                            <button onClick={() => { setStep("idle"); setError(null); }} style={{
                                display: "inline-flex", alignItems: "center", gap: 5,
                                padding: "5px 14px", borderRadius: 6,
                                background: "rgba(239,68,68,0.15)", border: "none",
                                color: T.red, fontSize: "0.75rem", fontWeight: 700,
                                cursor: "pointer", fontFamily: "var(--sans)",
                            }}>
                                <RefreshCw size={12} /> Retry
                            </button>
                        </div>
                    </div>
                )}

                {/* Mint button */}
                {walletAddress && step !== "confirmed" && (
                    <button
                        onClick={handleMint}
                        disabled={step !== "idle" && step !== "error"}
                        style={{
                            width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
                            padding: "13px 0", borderRadius: 10,
                            background: (step !== "idle" && step !== "error") ? "rgba(16,185,129,0.3)" : T.green,
                            border: "none", color: "#fff",
                            fontWeight: 700, fontSize: "0.9rem", fontFamily: "var(--sans)",
                            cursor: (step !== "idle" && step !== "error") ? "wait" : "pointer",
                            boxShadow: "0 4px 20px rgba(16,185,129,0.3)",
                            marginBottom: "1rem",
                        }}
                    >
                        {(step !== "idle" && step !== "error")
                            ? <div className="auth-spinner" style={{ width: 16, height: 16 }} />
                            : <Shield size={17} />
                        }
                        Mint Certificate
                    </button>
                )}

                {/* Success result */}
                {step === "confirmed" && mintResult && (
                    <div style={{
                        padding: "1.25rem", borderRadius: 12,
                        background: "rgba(16,185,129,0.06)", border: `1px solid rgba(16,185,129,0.2)`,
                        marginBottom: "1rem",
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                            <CheckCircle size={20} style={{ color: T.green }} />
                            <span style={{ color: T.green, fontSize: "1rem", fontWeight: 700 }}>FieldCert Minted!</span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                            <MintInfoRow label="Token ID" value={`#${mintResult.tokenId}`} />
                            <MintInfoRow
                                label="Transaction"
                                value={mintResult.txHash.slice(0, 10) + "..." + mintResult.txHash.slice(-6)}
                                href={`${SEPOLIA_EXPLORER}/tx/${mintResult.txHash}`}
                            />
                            <MintInfoRow
                                label="IPFS Metadata"
                                value={mintResult.ipfsCid.slice(0, 12) + "..."}
                                href={mintResult.ipfsUrl}
                            />
                            <MintInfoRow
                                label="Wallet"
                                value={mintResult.walletAddress.slice(0, 6) + "..." + mintResult.walletAddress.slice(-4)}
                                href={`${SEPOLIA_EXPLORER}/address/${mintResult.walletAddress}`}
                            />
                        </div>
                    </div>
                )}

                {/* Credit Score (after wallet connection) */}
                {walletAddress && creditScore && (
                    <div style={{
                        padding: "1rem 1.25rem", borderRadius: 12,
                        background: "rgba(255,255,255,0.03)", border: `1px solid ${T.border}`,
                        marginBottom: "1rem",
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
                            <Award size={15} style={{ color: T.gold }} />
                            <span style={{ color: "rgba(255,255,255,0.6)", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                                On-Chain Credit Score
                            </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "1.5rem" }}>
                            {/* Score gauge */}
                            <div style={{ position: "relative", width: 70, height: 70 }}>
                                <svg width={70} height={70} viewBox="0 0 70 70">
                                    <circle cx={35} cy={35} r={30} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={5} />
                                    <circle
                                        cx={35} cy={35} r={30} fill="none"
                                        stroke={creditScoreColor(creditScore.score)}
                                        strokeWidth={5} strokeLinecap="round"
                                        strokeDasharray={`${(creditScore.score / 1000) * 188.5} 188.5`}
                                        transform="rotate(-90 35 35)"
                                        style={{ transition: "stroke-dasharray 0.5s" }}
                                    />
                                </svg>
                                <div style={{
                                    position: "absolute", inset: 0,
                                    display: "flex", alignItems: "center", justifyContent: "center",
                                }}>
                                    <span style={{
                                        color: creditScoreColor(creditScore.score),
                                        fontFamily: "var(--serif)", fontSize: "1.15rem", fontWeight: 700,
                                    }}>
                                        {creditScore.score}
                                    </span>
                                </div>
                            </div>
                            <div style={{ flex: 1 }}>
                                <div style={{ display: "flex", gap: "1.5rem" }}>
                                    <div>
                                        <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, textTransform: "uppercase", marginBottom: 2 }}>Seasons</p>
                                        <p style={{ color: T.text, fontSize: "1.1rem", fontFamily: "var(--serif)" }}>{creditScore.num_seasons}</p>
                                    </div>
                                    <div>
                                        <p style={{ color: T.textMuted, fontSize: "0.65rem", fontWeight: 600, textTransform: "uppercase", marginBottom: 2 }}>Avg Health</p>
                                        <p style={{ color: T.text, fontSize: "1.1rem", fontFamily: "var(--serif)" }}>{creditScore.avg_health.toFixed(1)}</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Certificates list */}
                {walletAddress && certs.length > 0 && (
                    <div style={{
                        padding: "1rem 1.25rem", borderRadius: 12,
                        background: "rgba(255,255,255,0.03)", border: `1px solid ${T.border}`,
                    }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                            <Shield size={14} style={{ color: T.textMuted }} />
                            <span style={{ color: "rgba(255,255,255,0.6)", fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                                Your Certificates ({certs.length})
                            </span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {certs.map(c => (
                                <div key={c.token_id} style={{
                                    display: "flex", alignItems: "center", gap: 10,
                                    padding: "8px 10px", borderRadius: 8,
                                    background: "rgba(255,255,255,0.03)",
                                }}>
                                    <span style={{
                                        color: T.green, fontSize: "0.75rem", fontWeight: 700,
                                        fontFamily: "monospace", minWidth: 36,
                                    }}>#{c.token_id}</span>
                                    <span style={{ color: T.text, fontSize: "0.8rem", fontWeight: 600, textTransform: "capitalize", flex: 1 }}>
                                        {c.crop_type}
                                    </span>
                                    <span style={{
                                        padding: "2px 8px", borderRadius: 12,
                                        background: c.health_score >= 70 ? T.greenDim : c.health_score >= 45 ? T.goldDim : "rgba(239,68,68,0.12)",
                                        color: c.health_score >= 70 ? T.green : c.health_score >= 45 ? T.gold : T.red,
                                        fontSize: "0.7rem", fontWeight: 700,
                                    }}>
                                        {c.health_score}
                                    </span>
                                    <span style={{ color: T.textMuted, fontSize: "0.7rem" }}>{c.season_id}</span>
                                    <a
                                        href={c.ipfs_url}
                                        target="_blank" rel="noopener noreferrer"
                                        style={{ color: T.textMuted, display: "flex" }}
                                    >
                                        <ExternalLink size={12} />
                                    </a>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {walletAddress && certsLoading && (
                    <div style={{ display: "flex", justifyContent: "center", padding: "1rem" }}>
                        <div className="auth-spinner" style={{ width: 20, height: 20 }} />
                    </div>
                )}
            </div>
        </div>
    );
}

function MintInfoRow({ label, value, href }: { label: string; value: string; href?: string }) {
    return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ color: T.textMuted, fontSize: "0.75rem", fontWeight: 600 }}>{label}</span>
            {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" style={{
                    display: "inline-flex", alignItems: "center", gap: 4,
                    color: T.green, fontSize: "0.8rem", fontWeight: 600,
                    fontFamily: "monospace", textDecoration: "none",
                }}>
                    {value} <ExternalLink size={11} />
                </a>
            ) : (
                <span style={{ color: T.text, fontSize: "0.8rem", fontWeight: 600, fontFamily: "monospace" }}>
                    {value}
                </span>
            )}
        </div>
    );
}


/* ═══════════════════════════════════════════════════════════════════════════════
   MAIN PAGE
   ═══════════════════════════════════════════════════════════════════════════════ */

export default function AnalysisResultPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);

    const [result, setResult] = useState<AnalysisResult | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [activeTileIndex, setActiveTileIndex] = useState(0);
    const [activeLayer, setActiveLayer] = useState<IndexLayer>("ndvi");
    const [activeTab, setActiveTab] = useState("pulse");
    const [mintModalOpen, setMintModalOpen] = useState(false);

    /* Fetch result: check localStorage mock first, then API with polling */
    useEffect(() => {
        let cancelled = false;

        // Check for mock data (stored when backend was unavailable)
        const mockKey = `fieldmind_mock_${id}`;
        const mockJson = typeof window !== "undefined" ? localStorage.getItem(mockKey) : null;
        if (mockJson) {
            try {
                const data = JSON.parse(mockJson);
                setResult(data);
                setLoading(false);
                return;
            } catch { /* fall through to API */ }
        }

        const poll = async () => {
            try {
                const res = await fetch(`${getBackendUrl()}/api/analysis/${id}/result`);
                if (!res.ok) {
                    const body = await res.json().catch(() => ({}));
                    if (res.status === 422 && body?.detail?.code === "PROCESSING") {
                        if (!cancelled) setTimeout(poll, 3000);
                        return;
                    }
                    throw new Error(body?.detail?.detail || "Failed to load analysis");
                }
                const data = await res.json();
                if (!cancelled) { setResult(data); setLoading(false); }
            } catch (e) {
                if (!cancelled) { setError(e instanceof Error ? e.message : "Error"); setLoading(false); }
            }
        };
        poll();
        return () => { cancelled = true; };
    }, [id]);

    const handleTileChange = useCallback((i: number) => setActiveTileIndex(i), []);

    /* Fire alert trigger once when analysis result first loads */
    const alertTriggered = useRef(false);
    useEffect(() => {
        if (!result || alertTriggered.current) return;
        alertTriggered.current = true;
        // Skip alert trigger for mock analyses
        if (typeof id === "string" && id.startsWith("mock-")) return;
        fetch(`${getBackendUrl()}/api/alerts/trigger`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ analysis_id: id }),
        }).catch(() => { /* silent — alert config may not exist */ });
    }, [result, id]);

    /* Derived data */
    const health = result?.health;
    const narrative = result?.narrative;
    const satellite = result?.satellite;
    const stressEvents = health?.stress_events ?? [];
    const indices = satellite?.indices ?? {};
    const ndviTs = satellite?.ndvi_timeseries ?? [];
    const sparkData = ndviTs.map(p => p.value ?? 0);
    const trend = health?.trend ?? "stable";
    const heatmapTiles = satellite?.ndvi_heatmap_tiles ?? [];

    /* Error state */
    if (error) {
        return (
            <DashboardShell>
                <div style={{
                    padding: "4rem 2rem", textAlign: "center",
                    display: "flex", flexDirection: "column", alignItems: "center",
                    gap: 12, fontFamily: "var(--sans)",
                }}>
                    <div style={{
                        width: 56, height: 56, borderRadius: "50%",
                        background: T.redGlow, display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                        <AlertCircle size={28} style={{ color: T.red }} />
                    </div>
                    <p style={{ color: T.text, fontSize: "1.1rem", fontWeight: 700 }}>Analysis Unavailable</p>
                    <p style={{ color: T.textDim, fontSize: "0.85rem", maxWidth: 400 }}>{error}</p>
                </div>
            </DashboardShell>
        );
    }

    const scoreVal = health?.score ?? 0;
    const scoreCol = scoreColor(scoreVal);
    const lat = result?.location.lat ?? 20.5;
    const lon = result?.location.lon ?? 78.9;
    const polygon = result?.location.polygon ?? null;

    return (
        <DashboardShell>
            <style>{`
                @keyframes skShimmer {
                    0% { background-position: 200% 0; }
                    100% { background-position: -200% 0; }
                }
                @keyframes pulseGlow {
                    0%, 100% { box-shadow: 0 0 4px currentColor; opacity: 1; }
                    50% { box-shadow: 0 0 12px currentColor; opacity: 0.7; }
                }
                @keyframes alertPulse {
                    0%, 100% { border-color: rgba(239,68,68,0.18); }
                    50% { border-color: rgba(239,68,68,0.35); }
                }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(-4px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                @keyframes slideIn {
                    from { opacity: 0; transform: translateY(8px); }
                    to { opacity: 1; transform: translateY(0); }
                }

                .analysis-main-split {
                    display: flex; flex: 1; overflow: hidden; min-height: 0;
                }
                .analysis-map-col {
                    width: 55%; flex-shrink: 0; display: flex; flex-direction: column;
                    border-right: 1px solid rgba(255,255,255,0.06);
                }
                .analysis-health-col {
                    flex: 1; min-width: 0; overflow-y: auto;
                    padding: 16px;
                    display: flex; flex-direction: column; gap: 18px;
                }
                .component-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
                .index-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
                .crop-info-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; }

                @media (max-width: 900px) {
                    .analysis-main-split { flex-direction: column; }
                    .analysis-map-col { width: 100%; height: 50vh; border-right: none; border-bottom: 1px solid rgba(255,255,255,0.06); }
                    .analysis-health-col { padding: 12px; }
                    .component-grid { grid-template-columns: 1fr 1fr; }
                    .index-grid { grid-template-columns: 1fr 1fr; }
                    .crop-info-grid { grid-template-columns: repeat(3, 1fr); }
                }
                @media (max-width: 580px) {
                    .component-grid { grid-template-columns: 1fr; }
                    .index-grid { grid-template-columns: 1fr; }
                    .crop-info-grid { grid-template-columns: 1fr 1fr; }
                }

                /* Custom scrollbar for health panel */
                .analysis-health-col::-webkit-scrollbar { width: 4px; }
                .analysis-health-col::-webkit-scrollbar-track { background: transparent; }
                .analysis-health-col::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
                .analysis-health-col::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
            `}</style>

            <div style={{
                display: "flex", flexDirection: "column", height: "100%",
                overflow: "hidden", fontFamily: "var(--sans)",
                background: `linear-gradient(165deg, ${T.bg} 0%, ${T.navy} 40%, ${T.navyMid} 100%)`,
            }}>

                {/* ── Tab Bar ──────────────────────────────────────────── */}
                <div style={{
                    display: "flex", alignItems: "center", gap: 0,
                    padding: "0 1.25rem",
                    borderBottom: `1px solid ${T.border}`,
                    background: "rgba(0,0,0,0.25)",
                    flexShrink: 0,
                    backdropFilter: "blur(12px)",
                }}>
                    {[
                        { key: "pulse",    label: "Field Pulse",    icon: <Zap size={13} /> },
                        { key: "crop",     label: "Crop Timeline",  icon: <Activity size={13} /> },
                        { key: "weather",  label: "Weather & Soil",  icon: <CloudRain size={13} /> },
                        { key: "market",   label: "Market",         icon: <TrendingUp size={13} /> },
                    ].map(tab => {
                        const active = activeTab === tab.key;
                        return (
                            <div key={tab.key} onClick={() => setActiveTab(tab.key)} style={{
                                display: "flex", alignItems: "center", gap: 6,
                                padding: "13px 16px", cursor: "pointer",
                                borderBottom: active ? `2px solid ${T.green}` : "2px solid transparent",
                                color: active ? T.green : T.textMuted,
                                fontSize: "0.8rem", fontWeight: active ? 700 : 500,
                                marginBottom: -1,
                                transition: "all 0.2s ease",
                            }}>
                                {tab.icon}
                                <span>{tab.label}</span>
                            </div>
                        );
                    })}

                    {/* Right: crop metadata + Mint button */}
                    {result && (
                        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
                            <div style={{
                                display: "flex", alignItems: "center", gap: 6,
                                background: "rgba(255,255,255,0.04)",
                                padding: "5px 12px", borderRadius: 6,
                            }}>
                                <Leaf size={12} style={{ color: T.green }} />
                                <span style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.73rem", fontWeight: 500 }}>
                                    <span style={{ color: T.text, fontWeight: 600, textTransform: "capitalize" }}>{result.crop.type}</span>
                                    {" "}&middot;{" "}
                                    {result.crop.growth_stage.replace(/_/g, " ")}
                                    {" "}&middot;{" "}
                                    <span style={{ color: T.gold }}>{result.crop.days_after_sowing} DAS</span>
                                </span>
                            </div>
                            {result._warnings && (
                                <span title={result._warnings.join("; ")} style={{ cursor: "help", display: "flex" }}>
                                    <AlertTriangle size={14} style={{ color: T.gold }} />
                                </span>
                            )}
                            <button onClick={() => setMintModalOpen(true)} style={{
                                display: "flex", alignItems: "center", gap: 6,
                                padding: "6px 14px", borderRadius: 7,
                                background: T.greenDim, border: `1px solid rgba(16,185,129,0.25)`,
                                color: T.green, fontWeight: 700, fontSize: "0.75rem",
                                fontFamily: "var(--sans)", cursor: "pointer",
                                transition: "all 0.15s",
                            }}
                                onMouseEnter={e => { e.currentTarget.style.background = "rgba(16,185,129,0.25)"; }}
                                onMouseLeave={e => { e.currentTarget.style.background = T.greenDim; }}
                            >
                                <Shield size={13} />
                                Mint FieldCert
                            </button>
                        </div>
                    )}
                </div>

                {/* ── Tab Content ─────────────────────────────────────── */}
                <div style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column" }}>

                    {activeTab === "pulse" && (<>
                    {/* Narrative Banner */}
                    <div style={{ padding: "12px 16px", flexShrink: 0 }}>
                        <NarrativeBanner narrative={narrative ?? null} loading={loading} />
                    </div>

                    {/* Main Split: Map (55%) + Health (45%) */}
                    <div className="analysis-main-split">

                        {/* ── Map Column ─────────────────────────────────── */}
                        <div className="analysis-map-col">
                            {/* Map label bar */}
                            <div style={{
                                display: "flex", alignItems: "center", gap: 6,
                                padding: "7px 12px", flexShrink: 0,
                                borderBottom: `1px solid ${T.border}`,
                                background: "rgba(0,0,0,0.3)",
                            }}>
                                <Leaf size={12} style={{ color: T.green }} />
                                <span style={{
                                    color: T.green, fontSize: "0.72rem", fontWeight: 700,
                                    letterSpacing: "0.04em",
                                }}>
                                    NDVI Vegetation Map
                                </span>
                                <span style={{ color: T.textMuted, fontSize: "0.62rem", marginLeft: 4 }}>
                                    Satellite imagery &middot; {heatmapTiles.length} frames
                                </span>
                            </div>

                            {/* Map container */}
                            <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
                                {loading ? (
                                    <div style={{
                                        width: "100%", height: "100%",
                                        background: `linear-gradient(135deg, ${T.bg} 0%, ${T.navy} 100%)`,
                                        display: "flex", flexDirection: "column",
                                        alignItems: "center", justifyContent: "center", gap: 12,
                                    }}>
                                        <div className="auth-spinner" style={{ width: 32, height: 32 }} />
                                        <span style={{ color: T.textMuted, fontSize: "0.78rem" }}>Loading satellite imagery...</span>
                                    </div>
                                ) : (
                                    <AnalysisMap
                                        lat={lat} lon={lon}
                                        polygon={polygon}
                                        heatmapTiles={heatmapTiles}
                                        stressEvents={stressEvents}
                                        healthScore={scoreVal}
                                        activeTileIndex={activeTileIndex}
                                        activeLayer={activeLayer}
                                    />
                                )}
                            </div>

                            {/* Timelapse Player */}
                            <TimelapsePlayer
                                tiles={heatmapTiles}
                                currentIndex={activeTileIndex}
                                onIndexChange={handleTileChange}
                            />
                        </div>

                        {/* ── Health Dashboard Column ────────────────────── */}
                        <div className="analysis-health-col">

                            {/* Composite Health Score */}
                            <div style={{
                                background: "linear-gradient(135deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0.06) 100%)",
                                border: `1px solid ${T.border}`,
                                borderRadius: 14, padding: "20px",
                                display: "flex", alignItems: "center", gap: 20,
                                animation: loading ? undefined : "slideIn 0.5s ease",
                            }}>
                                {loading ? (
                                    <>
                                        <Skeleton w="130px" h="130px" r="50%" />
                                        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
                                            <Skeleton h="22px" w="50%" />
                                            <Skeleton h="14px" w="70%" />
                                            <Skeleton h="14px" w="60%" />
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <CircleGauge value={scoreVal} size={130} stroke={10} color={scoreCol} showGrade />
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ color: T.text, fontSize: "1.05rem", fontWeight: 700, marginBottom: 6 }}>
                                                Composite Health
                                            </div>
                                            <div style={{
                                                display: "flex", alignItems: "center", gap: 6,
                                                color: T.textDim, fontSize: "0.78rem", marginBottom: 10,
                                            }}>
                                                <TrendArrow trend={trend} />
                                                <span style={{ textTransform: "capitalize" }}>{trend.replace(/_/g, " ")}</span>
                                                <span style={{ color: T.textMuted }}>&middot;</span>
                                                <span style={{ color: scoreCol, fontWeight: 600 }}>{scoreVal}/100</span>
                                            </div>
                                            {health?.primary_concern && (
                                                <div style={{
                                                    display: "flex", alignItems: "flex-start", gap: 6,
                                                    background: "rgba(255,255,255,0.03)",
                                                    padding: "8px 10px", borderRadius: 8,
                                                }}>
                                                    <AlertTriangle size={13} style={{ color: T.gold, flexShrink: 0, marginTop: 1 }} />
                                                    <span style={{ color: "rgba(255,255,255,0.6)", fontSize: "0.78rem", lineHeight: 1.4 }}>
                                                        {health.primary_concern}
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* Component Score Breakdown */}
                            <div>
                                <SectionHeader title="Component Scores" />
                                <div className="component-grid">
                                    {loading
                                        ? Array(4).fill(null).map((_, i) => <Skeleton key={i} h="80px" r="10px" />)
                                        : COMPONENT_META.map(({ key, label, icon }) => {
                                            const v = (health?.component_scores as Record<string, number>)?.[key] ?? 0;
                                            const c = scoreColor(v);
                                            return (
                                                <div key={key} style={{
                                                    background: T.bgCard, border: `1px solid ${T.border}`,
                                                    borderRadius: 10, padding: "12px",
                                                    display: "flex", alignItems: "center", gap: 12,
                                                    transition: "border-color 0.2s",
                                                }}
                                                    onMouseEnter={e => e.currentTarget.style.borderColor = T.borderLit}
                                                    onMouseLeave={e => e.currentTarget.style.borderColor = T.border}
                                                >
                                                    <CircleGauge value={v} size={52} stroke={5} color={c} />
                                                    <div style={{ flex: 1 }}>
                                                        <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 2 }}>
                                                            {icon}
                                                            <span style={{ color: T.text, fontSize: "0.78rem", fontWeight: 600 }}>{label}</span>
                                                        </div>
                                                        <span style={{ color: c, fontSize: "1.15rem", fontWeight: 800, fontFamily: "var(--serif)" }}>{v}</span>
                                                        <span style={{ color: T.textMuted, fontSize: "0.65rem", marginLeft: 4 }}>/100</span>
                                                    </div>
                                                </div>
                                            );
                                        })
                                    }
                                </div>
                            </div>

                            {/* Current Readings Grid */}
                            {(() => {
                                const availableIndices = Object.keys(INDEX_META).filter(name => indices[name] != null);
                                if (!loading && availableIndices.length === 0) return null;
                                return (
                                    <div>
                                        <SectionHeader title="Current Readings" />
                                        <div className="index-grid">
                                            {loading
                                                ? Array(6).fill(null).map((_, i) => <Skeleton key={i} h="68px" r="10px" />)
                                                : availableIndices.map(name => (
                                                    <IndexCard
                                                        key={name}
                                                        name={name}
                                                        value={indices[name] ?? null}
                                                        sparkData={name === "ndvi" ? sparkData : []}
                                                        trend={trend}
                                                    />
                                                ))
                                            }
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Active Stress Alerts */}
                            <div>
                                <SectionHeader title="Active Stress Alerts" count={stressEvents.length} />
                                {loading ? (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                        <Skeleton h="90px" r="10px" />
                                        <Skeleton h="70px" r="10px" />
                                    </div>
                                ) : stressEvents.length === 0 ? (
                                    <div style={{
                                        textAlign: "center", padding: "2rem",
                                        background: "rgba(16,185,129,0.04)",
                                        border: `1px solid rgba(16,185,129,0.12)`,
                                        borderRadius: 10,
                                    }}>
                                        <CheckCircle size={24} style={{ color: T.green, margin: "0 auto 8px" }} />
                                        <p style={{ color: T.green, fontSize: "0.85rem", fontWeight: 600 }}>All Clear</p>
                                        <p style={{ color: T.textMuted, fontSize: "0.72rem", marginTop: 4 }}>No active stress events detected</p>
                                    </div>
                                ) : (
                                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                        {stressEvents.map((evt, i) => <StressAlertCard key={i} evt={evt} />)}
                                    </div>
                                )}
                            </div>

                            {/* Bottom spacer for scroll */}
                            <div style={{ height: 8, flexShrink: 0 }} />
                        </div>
                    </div>
                    </>)}

                    {activeTab === "crop" && (
                        <CropTimelineTab result={result} loading={loading} />
                    )}

                    {activeTab === "weather" && (
                        <WeatherSoilTab result={result} loading={loading} />
                    )}

                    {activeTab === "market" && (
                        <MarketTab result={result} loading={loading} />
                    )}
                </div>
            </div>

            {/* FieldCert Mint Modal */}
            {mintModalOpen && (
                <FieldCertModal analysisId={id} onClose={() => setMintModalOpen(false)} />
            )}
        </DashboardShell>
    );
}
