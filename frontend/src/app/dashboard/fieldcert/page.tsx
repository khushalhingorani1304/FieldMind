"use client";

import { useEffect, useState } from "react";
import DashboardShell from "@/components/dashboard/DashboardShell";
import {
    Shield, Wallet, ExternalLink, Award, AlertTriangle, X,
} from "lucide-react";
import { getBackendUrl } from "@/lib/backend";

/* ── Types ──────────────────────────────────────────────────────────────── */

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

interface CreditScore {
    score: number;
    num_seasons: number;
    avg_health: number;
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
    red:       "#ef4444",
    redDim:    "rgba(239,68,68,0.12)",
};

const SEPOLIA_EXPLORER = "https://sepolia.etherscan.io";

function scoreColor(s: number) {
    if (s >= 700) return T.green;
    if (s >= 400) return T.gold;
    return T.red;
}

function healthColor(s: number) {
    if (s >= 70) return T.green;
    if (s >= 45) return T.gold;
    return T.red;
}

function healthBg(s: number) {
    if (s >= 70) return T.greenDim;
    if (s >= 45) return T.goldDim;
    return T.redDim;
}

function formatTimestamp(ts: number) {
    if (!ts) return "—";
    return new Date(ts * 1000).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function FieldCertPage() {
    const [walletAddress, setWalletAddress] = useState<string | null>(null);
    const [connecting, setConnecting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [certs, setCerts] = useState<CertItem[]>([]);
    const [creditScore, setCreditScore] = useState<CreditScore | null>(null);
    const [loading, setLoading] = useState(false);

    async function connectWallet() {
        setConnecting(true);
        setError(null);
        try {
            if (!(window as any).ethereum) throw new Error("MetaMask not found. Please install MetaMask.");
            const { BrowserProvider } = await import("ethers");
            const provider = new BrowserProvider((window as any).ethereum);
            const accounts = await provider.send("eth_requestAccounts", []);
            if (!accounts[0]) throw new Error("No account selected");
            setWalletAddress(accounts[0]);
        } catch (e: any) {
            setError(e?.message || "Failed to connect wallet");
        } finally {
            setConnecting(false);
        }
    }

    useEffect(() => {
        if (!walletAddress) return;
        let cancelled = false;
        setLoading(true);

        Promise.allSettled([
            fetch(`${getBackendUrl()}/api/blockchain/credit-score/${walletAddress}`).then(r => r.ok ? r.json() : null),
            fetch(`${getBackendUrl()}/api/blockchain/certs/${walletAddress}`).then(r => r.ok ? r.json() : null),
        ]).then(([csResult, certsResult]) => {
            if (cancelled) return;
            if (csResult.status === "fulfilled" && csResult.value) setCreditScore(csResult.value);
            if (certsResult.status === "fulfilled" && certsResult.value) setCerts(certsResult.value);
            setLoading(false);
        });

        return () => { cancelled = true; };
    }, [walletAddress]);

    return (
        <DashboardShell>
            <div style={{ padding: "2rem", maxWidth: 960, fontFamily: "var(--sans)" }}>

                {/* Header */}
                <div style={{ marginBottom: "2rem" }}>
                    <h1 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.8rem", marginBottom: 4 }}>
                        FieldCert
                    </h1>
                    <p style={{ color: T.textDim, fontSize: "0.9rem" }}>
                        Your on-chain farming certificates and credit score on Sepolia testnet.
                    </p>
                </div>

                {/* Wallet connection */}
                {!walletAddress ? (
                    <div style={{
                        background: T.bgCard, border: `1px solid ${T.border}`,
                        borderRadius: 14, padding: "2.5rem", textAlign: "center",
                    }}>
                        <div style={{
                            width: 64, height: 64, borderRadius: "50%",
                            background: T.greenDim, border: "1px solid rgba(16,185,129,0.15)",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            margin: "0 auto 1.25rem",
                        }}>
                            <Wallet size={28} style={{ color: T.green, opacity: 0.8 }} />
                        </div>
                        <h2 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.2rem", marginBottom: 8 }}>
                            Connect Your Wallet
                        </h2>
                        <p style={{ color: T.textDim, fontSize: "0.85rem", maxWidth: 360, margin: "0 auto 1.5rem", lineHeight: 1.5 }}>
                            Connect MetaMask to view your minted FieldCerts and on-chain credit score.
                        </p>

                        {error && (
                            <div style={{
                                display: "inline-flex", alignItems: "center", gap: 6,
                                padding: "8px 14px", borderRadius: 8,
                                background: T.redDim, border: "1px solid rgba(239,68,68,0.25)",
                                color: T.red, fontSize: "0.8rem", fontWeight: 600,
                                marginBottom: "1rem",
                            }}>
                                <AlertTriangle size={14} />
                                {error}
                            </div>
                        )}

                        <div>
                            <button onClick={connectWallet} disabled={connecting} style={{
                                display: "inline-flex", alignItems: "center", gap: 8,
                                padding: "12px 28px", borderRadius: 10,
                                background: T.green, color: "#fff", border: "none",
                                fontWeight: 700, fontSize: "0.9rem", fontFamily: "var(--sans)",
                                cursor: connecting ? "wait" : "pointer",
                                opacity: connecting ? 0.6 : 1,
                                boxShadow: "0 4px 20px rgba(16,185,129,0.3)",
                            }}>
                                {connecting
                                    ? <div className="auth-spinner" style={{ width: 16, height: 16 }} />
                                    : <Wallet size={17} />
                                }
                                {connecting ? "Connecting..." : "Connect MetaMask"}
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* Connected wallet badge */}
                        <div style={{
                            display: "flex", alignItems: "center", gap: 8,
                            padding: "10px 14px", borderRadius: 10,
                            background: T.greenDim, border: "1px solid rgba(16,185,129,0.2)",
                            marginBottom: "1.5rem",
                        }}>
                            <Wallet size={15} style={{ color: T.green }} />
                            <span style={{ color: T.green, fontSize: "0.82rem", fontWeight: 600, fontFamily: "monospace" }}>
                                {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
                            </span>
                            <a
                                href={`${SEPOLIA_EXPLORER}/address/${walletAddress}`}
                                target="_blank" rel="noopener noreferrer"
                                style={{ color: T.textMuted, display: "flex", marginLeft: "auto" }}
                            >
                                <ExternalLink size={13} />
                            </a>
                            <button onClick={() => { setWalletAddress(null); setCerts([]); setCreditScore(null); }} style={{
                                background: "none", border: "none", cursor: "pointer", color: T.textMuted, display: "flex", padding: 0,
                            }}>
                                <X size={14} />
                            </button>
                        </div>

                        {loading ? (
                            <div style={{ display: "flex", justifyContent: "center", padding: "3rem" }}>
                                <div className="auth-spinner" style={{ width: 28, height: 28 }} />
                            </div>
                        ) : (
                            <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

                                {/* Credit Score Card */}
                                {creditScore && (
                                    <div style={{
                                        background: T.bgCard, border: `1px solid ${T.border}`,
                                        borderRadius: 14, padding: "1.5rem",
                                    }}>
                                        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: "1.25rem" }}>
                                            <Award size={16} style={{ color: T.gold }} />
                                            <h2 style={{
                                                color: "rgba(255,255,255,0.7)", fontSize: "0.85rem",
                                                fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase",
                                            }}>
                                                On-Chain Credit Score
                                            </h2>
                                        </div>

                                        <div style={{ display: "flex", alignItems: "center", gap: "2.5rem" }}>
                                            {/* Gauge */}
                                            <div style={{ position: "relative", width: 100, height: 100, flexShrink: 0 }}>
                                                <svg width={100} height={100} viewBox="0 0 100 100">
                                                    <circle cx={50} cy={50} r={42} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={6} />
                                                    <circle
                                                        cx={50} cy={50} r={42} fill="none"
                                                        stroke={scoreColor(creditScore.score)}
                                                        strokeWidth={6} strokeLinecap="round"
                                                        strokeDasharray={`${(creditScore.score / 1000) * 263.9} 263.9`}
                                                        transform="rotate(-90 50 50)"
                                                        style={{ transition: "stroke-dasharray 0.5s" }}
                                                    />
                                                </svg>
                                                <div style={{
                                                    position: "absolute", inset: 0,
                                                    display: "flex", flexDirection: "column",
                                                    alignItems: "center", justifyContent: "center",
                                                }}>
                                                    <span style={{
                                                        color: scoreColor(creditScore.score),
                                                        fontFamily: "var(--serif)", fontSize: "1.6rem", fontWeight: 700,
                                                    }}>
                                                        {creditScore.score}
                                                    </span>
                                                    <span style={{ color: T.textMuted, fontSize: "0.6rem", fontWeight: 600 }}>/ 1000</span>
                                                </div>
                                            </div>

                                            {/* Stats */}
                                            <div style={{ display: "flex", gap: "2.5rem" }}>
                                                <div>
                                                    <p style={{ color: T.textMuted, fontSize: "0.7rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>
                                                        Seasons Tracked
                                                    </p>
                                                    <p style={{ color: T.text, fontSize: "1.5rem", fontFamily: "var(--serif)" }}>
                                                        {creditScore.num_seasons}
                                                    </p>
                                                </div>
                                                <div>
                                                    <p style={{ color: T.textMuted, fontSize: "0.7rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 4 }}>
                                                        Avg Health
                                                    </p>
                                                    <p style={{ color: T.text, fontSize: "1.5rem", fontFamily: "var(--serif)" }}>
                                                        {creditScore.avg_health.toFixed(1)}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Certificates List */}
                                <div style={{
                                    background: T.bgCard, border: `1px solid ${T.border}`,
                                    borderRadius: 14, padding: "1.5rem",
                                }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: "1rem" }}>
                                        <Shield size={15} style={{ color: T.textMuted }} />
                                        <h2 style={{
                                            color: "rgba(255,255,255,0.7)", fontSize: "0.85rem",
                                            fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase",
                                        }}>
                                            Your Certificates ({certs.length})
                                        </h2>
                                    </div>

                                    {certs.length === 0 ? (
                                        <div style={{
                                            border: "1px dashed rgba(255,255,255,0.08)",
                                            borderRadius: 10, padding: "2.5rem", textAlign: "center",
                                        }}>
                                            <Shield size={28} style={{ color: T.textMuted, margin: "0 auto 0.75rem" }} />
                                            <p style={{ color: T.textMuted, fontSize: "0.85rem" }}>
                                                No certificates minted yet. Mint one from an analysis page.
                                            </p>
                                        </div>
                                    ) : (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                            {certs.map(c => (
                                                <div key={c.token_id} style={{
                                                    display: "flex", alignItems: "center", gap: 12,
                                                    padding: "12px 14px", borderRadius: 10,
                                                    background: "rgba(255,255,255,0.03)",
                                                    border: `1px solid ${T.border}`,
                                                }}>
                                                    {/* Token ID */}
                                                    <span style={{
                                                        color: T.green, fontSize: "0.85rem", fontWeight: 700,
                                                        fontFamily: "monospace", minWidth: 44,
                                                    }}>#{c.token_id}</span>

                                                    {/* Crop + Season */}
                                                    <div style={{ flex: 1, minWidth: 0 }}>
                                                        <p style={{ color: T.text, fontSize: "0.85rem", fontWeight: 600, textTransform: "capitalize" }}>
                                                            {c.crop_type}
                                                        </p>
                                                        <p style={{ color: T.textMuted, fontSize: "0.72rem" }}>
                                                            {c.season_id} &middot; {formatTimestamp(c.analysis_timestamp)}
                                                        </p>
                                                    </div>

                                                    {/* Health score badge */}
                                                    <span style={{
                                                        padding: "3px 10px", borderRadius: 14,
                                                        background: healthBg(c.health_score),
                                                        color: healthColor(c.health_score),
                                                        fontSize: "0.75rem", fontWeight: 700,
                                                    }}>
                                                        {c.health_score}
                                                    </span>

                                                    {/* Yield badge */}
                                                    <span style={{
                                                        padding: "3px 10px", borderRadius: 14,
                                                        background: "rgba(255,255,255,0.04)",
                                                        color: T.textDim,
                                                        fontSize: "0.72rem", fontWeight: 600,
                                                    }}>
                                                        P{c.yield_percentile}
                                                    </span>

                                                    {/* IPFS link */}
                                                    <a
                                                        href={c.ipfs_url}
                                                        target="_blank" rel="noopener noreferrer"
                                                        title="View metadata on IPFS"
                                                        style={{ color: T.textMuted, display: "flex" }}
                                                    >
                                                        <ExternalLink size={13} />
                                                    </a>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </DashboardShell>
    );
}
