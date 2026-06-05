"use client";

import Link from "next/link";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { Zap, MapPin, Clock, TrendingUp } from "lucide-react";

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, color = "#D4A853" }: { label: string; value: string; sub?: string; color?: string }) {
    return (
        <div style={{
            background: "rgba(255,255,255,0.04)",
            border: "1px solid rgba(255,255,255,0.08)",
            borderRadius: "12px", padding: "1.5rem",
        }}>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: "0.75rem", fontWeight: 600, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: "0.5rem" }}>
                {label}
            </p>
            <p style={{ color, fontFamily: "var(--serif)", fontSize: "2rem", lineHeight: 1, marginBottom: "0.25rem" }}>
                {value}
            </p>
            {sub && <p style={{ color: "rgba(255,255,255,0.35)", fontSize: "0.75rem" }}>{sub}</p>}
        </div>
    );
}

// ── Empty state for recent analyses ──────────────────────────────────────────

function EmptyAnalyses() {
    return (
        <div style={{
            background: "rgba(255,255,255,0.03)",
            border: "1px dashed rgba(255,255,255,0.1)",
            borderRadius: "12px", padding: "3rem",
            textAlign: "center",
        }}>
            <MapPin size={32} style={{ color: "rgba(255,255,255,0.15)", margin: "0 auto 1rem" }} />
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: "0.9rem", marginBottom: "1.25rem" }}>
                No field analyses yet. Run your first analysis to get started.
            </p>
            <Link href="/dashboard/analyze" style={{
                display: "inline-flex", alignItems: "center", gap: "8px",
                padding: "10px 24px", borderRadius: "8px",
                background: "#10b981", color: "#fff",
                textDecoration: "none", fontWeight: 700, fontSize: "0.875rem",
                fontFamily: "var(--sans)",
            }}>
                <Zap size={16} />
                Run First Analysis
            </Link>
        </div>
    );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
    const { user, isLoading } = useCurrentUser();

    if (isLoading) {
        return (
            <DashboardShell>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", padding: "4rem" }}>
                    <div className="auth-spinner" style={{ width: 32, height: 32 }} />
                </div>
            </DashboardShell>
        );
    }

    const isPro = user?.plan === "PRO" || user?.plan === "DISTRICT";

    return (
        <DashboardShell>
            <div style={{ padding: "2rem", maxWidth: "1100px", fontFamily: "var(--sans)" }}>

                {/* Header */}
                <div style={{ marginBottom: "2rem" }}>
                    <h1 style={{ color: "#FEFDFB", fontFamily: "var(--serif)", fontSize: "1.8rem", marginBottom: "0.4rem" }}>
                        My Fields
                    </h1>
                    <p style={{ color: "rgba(255,255,255,0.45)", fontSize: "0.9rem" }}>
                        Manage your fields and view past analyses.
                    </p>
                </div>

                {/* Stats row */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "1rem", marginBottom: "2rem" }}>
                    <StatCard label="Total Fields" value="0" sub="Register your first field" />
                    <StatCard label="Analyses Run" value="0" sub="This month" color="#10b981" />
                    <StatCard label="Avg Health Score" value="—" sub="No data yet" color="#10b981" />
                    <StatCard label="Plan" value={user?.plan || "FREE"} sub={isPro ? "Full access" : "3 analyses/month"} color={isPro ? "#10b981" : "#D4A853"} />
                </div>

                {/* Quick actions */}
                <div style={{ display: "flex", gap: "0.75rem", marginBottom: "2rem", flexWrap: "wrap" }}>
                    <Link href="/dashboard/analyze" style={{
                        display: "inline-flex", alignItems: "center", gap: "8px",
                        padding: "11px 22px", borderRadius: "8px",
                        background: "#10b981", color: "#fff",
                        textDecoration: "none", fontWeight: 700, fontSize: "0.875rem",
                        boxShadow: "0 4px 16px rgba(16,185,129,0.3)",
                    }}>
                        <Zap size={16} />
                        New Analysis
                    </Link>
                    {!isPro && (
                        <Link href="/dashboard/upgrade" style={{
                            display: "inline-flex", alignItems: "center", gap: "8px",
                            padding: "11px 22px", borderRadius: "8px",
                            background: "rgba(212,168,83,0.1)", color: "#D4A853",
                            textDecoration: "none", fontWeight: 600, fontSize: "0.875rem",
                            border: "1px solid rgba(212,168,83,0.25)",
                        }}>
                            <TrendingUp size={16} />
                            Upgrade to Pro
                        </Link>
                    )}
                </div>

                {/* Recent analyses */}
                <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1rem" }}>
                        <Clock size={16} style={{ color: "rgba(255,255,255,0.35)" }} />
                        <h2 style={{ color: "rgba(255,255,255,0.7)", fontSize: "0.85rem", fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase" }}>
                            Recent Analyses
                        </h2>
                    </div>
                    <EmptyAnalyses />
                </div>
            </div>
        </DashboardShell>
    );
}
