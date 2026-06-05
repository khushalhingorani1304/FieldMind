"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import DashboardShell from "@/components/dashboard/DashboardShell";
import {
    MapPin, Zap, Leaf, Activity, Shield,
    Satellite, RefreshCw, Eye, AlertTriangle,
} from "lucide-react";

import { getBackendUrl } from "@/lib/backend";

/* ── Types ──────────────────────────────────────────────────────────────── */

interface FieldSummary {
    analysis_id: string;
    field_name: string | null;
    lat: number;
    lon: number;
    last_analyzed: string | null;
    health_score: number | null;
    crop_type: string | null;
    growth_stage: string | null;
    fieldcert_status: string;
}

/* ── Design tokens ──────────────────────────────────────────────────────── */

const T = {
    bgCard:    "rgba(255,255,255,0.04)",
    border:    "rgba(255,255,255,0.08)",
    borderLit: "rgba(255,255,255,0.12)",
    text:      "#FEFDFB",
    textDim:   "rgba(255,255,255,0.45)",
    textMuted: "rgba(255,255,255,0.28)",
    green:     "#10b981",
    greenDim:  "rgba(16,185,129,0.15)",
    gold:      "#D4A853",
    goldDim:   "rgba(212,168,83,0.12)",
    orange:    "#f97316",
    red:       "#ef4444",
    redDim:    "rgba(239,68,68,0.12)",
};

function scoreColor(s: number) {
    if (s >= 70) return T.green;
    if (s >= 45) return T.gold;
    if (s >= 25) return T.orange;
    return T.red;
}

function scoreBg(s: number) {
    if (s >= 70) return T.greenDim;
    if (s >= 45) return T.goldDim;
    return T.redDim;
}

function scoreLabel(s: number) {
    if (s >= 70) return "Healthy";
    if (s >= 45) return "Moderate";
    if (s >= 25) return "At Risk";
    return "Critical";
}

function formatDate(iso: string) {
    const d = new Date(iso);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function tileUrl(lat: number, lon: number, zoom = 14) {
    const n = Math.pow(2, zoom);
    const x = Math.floor(((lon + 180) / 360) * n);
    const y = Math.floor(
        ((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n
    );
    return `https://mt1.google.com/vt/lyrs=s&x=${x}&y=${y}&z=${zoom}`;
}

/* ── Summary Stat Card ──────────────────────────────────────────────────── */

function StatCard({ icon, label, value, color = T.green }: {
    icon: React.ReactNode; label: string; value: string | number; color?: string;
}) {
    return (
        <div style={{
            background: T.bgCard, border: `1px solid ${T.border}`,
            borderRadius: 12, padding: "1.25rem 1.5rem",
            display: "flex", alignItems: "center", gap: "1rem",
        }}>
            <div style={{
                width: 40, height: 40, borderRadius: 10,
                background: `${color}15`, display: "flex",
                alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
                {icon}
            </div>
            <div>
                <p style={{ color: T.textDim, fontSize: "0.7rem", fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 2 }}>
                    {label}
                </p>
                <p style={{ color, fontFamily: "var(--serif)", fontSize: "1.6rem", lineHeight: 1 }}>
                    {value}
                </p>
            </div>
        </div>
    );
}

/* ── Health Badge ───────────────────────────────────────────────────────── */

function HealthBadge({ score }: { score: number }) {
    const color = scoreColor(score);
    const bg = scoreBg(score);
    const label = scoreLabel(score);
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 5,
            padding: "3px 10px", borderRadius: 20,
            background: bg, color, fontSize: "0.75rem", fontWeight: 700,
        }}>
            <span style={{
                width: 7, height: 7, borderRadius: "50%",
                background: color, display: "inline-block",
            }} />
            {score} - {label}
        </span>
    );
}

/* ── FieldCert Badge ────────────────────────────────────────────────────── */

function CertBadge({ status }: { status: string }) {
    const minted = status !== "none" && status !== "";
    if (minted) {
        return (
            <span style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                padding: "3px 10px", borderRadius: 20,
                background: T.greenDim, color: T.green,
                fontSize: "0.7rem", fontWeight: 700,
            }}>
                <Shield size={11} />
                Minted
            </span>
        );
    }
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 4,
            padding: "3px 10px", borderRadius: 20,
            background: "rgba(255,255,255,0.04)", color: T.textMuted,
            fontSize: "0.7rem", fontWeight: 600,
        }}>
            <Shield size={11} />
            Not minted
        </span>
    );
}

/* ── Field Card ─────────────────────────────────────────────────────────── */

function FieldCard({ field, onReanalyze }: { field: FieldSummary; onReanalyze: (f: FieldSummary) => void }) {
    const [hovered, setHovered] = useState(false);
    const name = field.field_name || `Field-${field.analysis_id.slice(0, 6).toUpperCase()}`;

    return (
        <div
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            style={{
                background: hovered ? "rgba(255,255,255,0.06)" : T.bgCard,
                border: `1px solid ${hovered ? T.borderLit : T.border}`,
                borderRadius: 14, overflow: "hidden",
                transition: "all 0.2s ease",
            }}
        >
            {/* Satellite thumbnail */}
            <div style={{
                width: "100%", height: 140, position: "relative",
                background: "#071a12",
                backgroundImage: `url(${tileUrl(field.lat, field.lon)})`,
                backgroundSize: "cover", backgroundPosition: "center",
            }}>
                {/* Gradient overlay */}
                <div style={{
                    position: "absolute", inset: 0,
                    background: "linear-gradient(to top, rgba(0,0,0,0.6) 0%, transparent 50%)",
                }} />
                {/* Coordinates pill */}
                <div style={{
                    position: "absolute", bottom: 8, left: 8,
                    display: "flex", alignItems: "center", gap: 4,
                    background: "rgba(0,0,0,0.6)", backdropFilter: "blur(6px)",
                    padding: "3px 8px", borderRadius: 6,
                    fontSize: "0.65rem", color: "rgba(255,255,255,0.7)", fontWeight: 500,
                }}>
                    <MapPin size={10} />
                    {field.lat.toFixed(4)}, {field.lon.toFixed(4)}
                </div>
                {/* Cert badge */}
                <div style={{ position: "absolute", top: 8, right: 8 }}>
                    <CertBadge status={field.fieldcert_status} />
                </div>
            </div>

            {/* Card body */}
            <div style={{ padding: "1rem 1.15rem 1.15rem" }}>
                {/* Title row */}
                <h3 style={{
                    color: T.text, fontFamily: "var(--serif)", fontSize: "1.1rem",
                    marginBottom: 6, lineHeight: 1.2,
                    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                }}>
                    {name}
                </h3>

                {/* Health score */}
                <div style={{ marginBottom: 10 }}>
                    {field.health_score != null
                        ? <HealthBadge score={field.health_score} />
                        : <span style={{ color: T.textMuted, fontSize: "0.75rem" }}>No health data</span>
                    }
                </div>

                {/* Crop & growth stage */}
                <div style={{
                    display: "flex", alignItems: "center", gap: 6,
                    marginBottom: 6, fontSize: "0.8rem", color: T.textDim,
                }}>
                    <Leaf size={13} style={{ color: T.green, flexShrink: 0 }} />
                    <span style={{ textTransform: "capitalize" }}>
                        {field.crop_type || "Unknown crop"}
                        {field.growth_stage && <> &middot; {field.growth_stage}</>}
                    </span>
                </div>

                {/* Last analyzed */}
                <div style={{ fontSize: "0.75rem", color: T.textMuted, marginBottom: 14 }}>
                    {field.last_analyzed
                        ? `Analyzed ${formatDate(field.last_analyzed)}`
                        : "Processing..."
                    }
                </div>

                {/* Action buttons */}
                <div style={{ display: "flex", gap: 8 }}>
                    <Link
                        href={`/dashboard/analysis/${field.analysis_id}`}
                        style={{
                            flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                            padding: "8px 0", borderRadius: 8,
                            background: T.green, color: "#fff",
                            textDecoration: "none", fontWeight: 700, fontSize: "0.78rem",
                            fontFamily: "var(--sans)",
                        }}
                    >
                        <Eye size={14} />
                        View Analysis
                    </Link>
                    <button
                        onClick={() => onReanalyze(field)}
                        style={{
                            flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                            padding: "8px 0", borderRadius: 8,
                            background: "rgba(255,255,255,0.06)",
                            border: `1px solid ${T.border}`,
                            color: T.textDim, fontWeight: 600, fontSize: "0.78rem",
                            fontFamily: "var(--sans)", cursor: "pointer",
                            transition: "all 0.15s ease",
                        }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor = T.borderLit; e.currentTarget.style.color = T.text; }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor = T.border; e.currentTarget.style.color = T.textDim; }}
                    >
                        <RefreshCw size={13} />
                        Re-analyze
                    </button>
                </div>
            </div>
        </div>
    );
}

/* ── Empty State ────────────────────────────────────────────────────────── */

function EmptyState() {
    return (
        <div style={{
            background: "rgba(255,255,255,0.02)",
            border: "1px dashed rgba(255,255,255,0.1)",
            borderRadius: 16, padding: "4rem 2rem",
            textAlign: "center", marginTop: "1rem",
        }}>
            {/* Satellite illustration */}
            <div style={{
                width: 80, height: 80, borderRadius: "50%",
                background: "rgba(16,185,129,0.07)",
                border: "1px solid rgba(16,185,129,0.15)",
                display: "flex", alignItems: "center", justifyContent: "center",
                margin: "0 auto 1.5rem",
            }}>
                <Satellite size={36} style={{ color: T.green, opacity: 0.7 }} />
            </div>
            <h2 style={{
                color: T.text, fontFamily: "var(--serif)", fontSize: "1.4rem",
                marginBottom: "0.5rem",
            }}>
                No fields analyzed yet
            </h2>
            <p style={{
                color: T.textDim, fontSize: "0.9rem",
                maxWidth: 380, margin: "0 auto 1.75rem", lineHeight: 1.5,
            }}>
                Start by analyzing your first field to get satellite insights,
                health scores, and crop intelligence.
            </p>
            <Link href="/dashboard/analyze" style={{
                display: "inline-flex", alignItems: "center", gap: 8,
                padding: "12px 28px", borderRadius: 10,
                background: T.green, color: "#fff",
                textDecoration: "none", fontWeight: 700, fontSize: "0.9rem",
                fontFamily: "var(--sans)",
                boxShadow: "0 4px 20px rgba(16,185,129,0.3)",
            }}>
                <Zap size={17} />
                Analyze Your First Field
            </Link>
        </div>
    );
}

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function FieldsPage() {
    const { user, isLoading: authLoading } = useCurrentUser();
    const router = useRouter();
    const [fields, setFields] = useState<FieldSummary[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!user?.id) return;

        let cancelled = false;
        (async () => {
            try {
                const res = await fetch(`${getBackendUrl()}/api/fields?user_id=${encodeURIComponent(user.id)}`);
                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    throw new Error(err.detail || "Failed to load fields");
                }
                const data: FieldSummary[] = await res.json();
                if (!cancelled) setFields(data);
            } catch (e) {
                if (!cancelled) setError(e instanceof Error ? e.message : "Something went wrong");
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [user?.id]);

    function handleReanalyze(field: FieldSummary) {
        const params = new URLSearchParams({
            lat: String(field.lat),
            lon: String(field.lon),
            ...(field.field_name ? { name: field.field_name } : {}),
            ...(field.crop_type ? { crop: field.crop_type } : {}),
        });
        router.push(`/dashboard/analyze?${params.toString()}`);
    }

    /* ── Derived stats ──────────────────────────────────────────────────── */

    const withScore = fields.filter(f => f.health_score != null);
    const avgHealth = withScore.length
        ? Math.round(withScore.reduce((s, f) => s + f.health_score!, 0) / withScore.length)
        : null;
    const alertFields = withScore.filter(f => f.health_score! < 45).length;
    const mintedCount = fields.filter(f => f.fieldcert_status !== "none" && f.fieldcert_status !== "").length;

    /* ── Render ──────────────────────────────────────────────────────────── */

    if (authLoading || loading) {
        return (
            <DashboardShell>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", padding: "4rem" }}>
                    <div className="auth-spinner" style={{ width: 32, height: 32 }} />
                </div>
            </DashboardShell>
        );
    }

    return (
        <DashboardShell>
            <div style={{ padding: "2rem", maxWidth: 1200, fontFamily: "var(--sans)" }}>

                {/* Header */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.75rem", flexWrap: "wrap", gap: "1rem" }}>
                    <div>
                        <h1 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.8rem", marginBottom: 4 }}>
                            My Fields
                        </h1>
                        <p style={{ color: T.textDim, fontSize: "0.9rem" }}>
                            Monitor all your fields and their latest analysis results.
                        </p>
                    </div>
                    {fields.length > 0 && (
                        <Link href="/dashboard/analyze" style={{
                            display: "inline-flex", alignItems: "center", gap: 8,
                            padding: "10px 22px", borderRadius: 8,
                            background: T.green, color: "#fff",
                            textDecoration: "none", fontWeight: 700, fontSize: "0.85rem",
                            fontFamily: "var(--sans)",
                            boxShadow: "0 4px 16px rgba(16,185,129,0.3)",
                        }}>
                            <Zap size={15} />
                            New Analysis
                        </Link>
                    )}
                </div>

                {/* Error banner */}
                {error && (
                    <div style={{
                        background: T.redDim, border: `1px solid rgba(239,68,68,0.25)`,
                        borderRadius: 10, padding: "0.75rem 1rem", marginBottom: "1.5rem",
                        display: "flex", alignItems: "center", gap: 8,
                        color: T.red, fontSize: "0.85rem", fontWeight: 600,
                    }}>
                        <AlertTriangle size={16} />
                        {error}
                    </div>
                )}

                {fields.length === 0 && !error ? (
                    <EmptyState />
                ) : fields.length > 0 && (
                    <>
                        {/* Summary Stats Bar */}
                        <div className="stats-grid" style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(4, 1fr)",
                            gap: "1rem", marginBottom: "2rem",
                        }}>
                            <StatCard
                                icon={<MapPin size={20} style={{ color: T.green }} />}
                                label="Total Fields"
                                value={fields.length}
                                color={T.green}
                            />
                            <StatCard
                                icon={<Activity size={20} style={{ color: avgHealth != null ? scoreColor(avgHealth) : T.textMuted }} />}
                                label="Avg Health Score"
                                value={avgHealth != null ? avgHealth : "--"}
                                color={avgHealth != null ? scoreColor(avgHealth) : T.textMuted}
                            />
                            <StatCard
                                icon={<AlertTriangle size={20} style={{ color: alertFields > 0 ? T.orange : T.green }} />}
                                label="Fields with Alerts"
                                value={alertFields}
                                color={alertFields > 0 ? T.orange : T.green}
                            />
                            <StatCard
                                icon={<Shield size={20} style={{ color: mintedCount > 0 ? T.green : T.textMuted }} />}
                                label="FieldCerts Minted"
                                value={mintedCount}
                                color={mintedCount > 0 ? T.green : T.textMuted}
                            />
                        </div>

                        {/* Field Cards Grid */}
                        <div className="fields-grid" style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                            gap: "1.25rem",
                        }}>
                            {fields.map(f => (
                                <FieldCard key={f.analysis_id} field={f} onReanalyze={handleReanalyze} />
                            ))}
                        </div>
                    </>
                )}
            </div>

            {/* Responsive style overrides */}
            <style>{`
                @media (max-width: 1024px) {
                    .fields-grid { grid-template-columns: repeat(2, 1fr) !important; }
                    .stats-grid  { grid-template-columns: repeat(2, 1fr) !important; }
                }
                @media (max-width: 640px) {
                    .fields-grid { grid-template-columns: 1fr !important; }
                    .stats-grid  { grid-template-columns: repeat(2, 1fr) !important; }
                }
            `}</style>
        </DashboardShell>
    );
}
