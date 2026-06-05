"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getBackendUrl } from "@/lib/backend";
import {
    MapPin, Zap, Bell, Shield, Settings,
    ChevronLeft, ChevronRight, LogOut, Star, TrendingUp, X,
} from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import LanguageToggle from "@/components/LanguageToggle";

// ── Nav config ───────────────────────────────────────────────────────────────

const NAV_CONFIG = [
    { href: "/dashboard/fields",     labelKey: "dash.myFields",     Icon: MapPin,    mobile: true },
    { href: "/dashboard/analyze",    labelKey: "dash.newAnalysis",  Icon: Zap,       mobile: true },
    { href: "/dashboard/alerts",     labelKey: "dash.alerts",       Icon: Bell,      mobile: true },
    { href: "/dashboard/fieldcert",  labelKey: "dash.fieldcert",    Icon: Shield,    mobile: true },
    { href: "/dashboard/settings",   labelKey: "dash.settings",     Icon: Settings,  mobile: true },
];

const MOBILE_NAV_CONFIG = NAV_CONFIG.filter(n => n.mobile);

// ── Alert types ──────────────────────────────────────────────────────────────

interface AlertItem {
    alert_id: string;
    sent_at: string;
    channel: string;
    severity: string;
    message_preview: string;
}

const SEVERITY_DOT: Record<string, string> = {
    critical: "#ef4444",
    warning: "#f97316",
    caution: "#D4A853",
    good: "#10b981",
};

// ── WMO weather code → label + emoji ────────────────────────────────────────

const WMO: Record<number, [string, string]> = {
    0: ["Clear", "☀️"], 1: ["Mostly Clear", "🌤"], 2: ["Partly Cloudy", "⛅"],
    3: ["Overcast", "☁️"], 45: ["Foggy", "🌫"], 48: ["Foggy", "🌫"],
    51: ["Drizzle", "🌦"], 61: ["Rain", "🌧"], 63: ["Rain", "🌧"],
    65: ["Heavy Rain", "🌧"], 71: ["Snow", "❄️"], 80: ["Showers", "🌦"],
    95: ["Thunderstorm", "⛈"],
};

function wmoLabel(code: number): [string, string] {
    const exact = WMO[code];
    if (exact) return exact;
    const keys = Object.keys(WMO).map(Number).sort((a, b) => a - b);
    const nearest = keys.reduce((prev, cur) =>
        Math.abs(cur - code) < Math.abs(prev - code) ? cur : prev
    );
    return WMO[nearest] ?? ["Unknown", "🌡️"];
}

// ── Weather pill ─────────────────────────────────────────────────────────────

function WeatherPill() {
    const [weather, setWeather] = useState<{ temp: number; emoji: string; label: string } | null>(null);

    useEffect(() => {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(async (pos) => {
            try {
                const { latitude: lat, longitude: lon } = pos.coords;
                const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&timezone=auto`;
                const res = await fetch(url);
                const data = await res.json();
                const temp = Math.round(data.current.temperature_2m);
                const code = data.current.weather_code;
                const [label, emoji] = wmoLabel(code);
                setWeather({ temp, emoji, label });
            } catch { /* silent */ }
        }, undefined, { timeout: 8000 });
    }, []);

    if (!weather) return null;

    return (
        <div style={{
            display: "flex", alignItems: "center", gap: "0.4rem",
            padding: "5px 12px", borderRadius: "20px",
            background: "rgba(255,255,255,0.06)",
            border: "1px solid rgba(255,255,255,0.1)",
            fontSize: "0.82rem", color: "rgba(255,255,255,0.7)",
            fontFamily: "var(--sans)",
        }}>
            <span>{weather.emoji}</span>
            <span style={{ fontWeight: 600, color: "#FEFDFB" }}>{weather.temp}°C</span>
            <span>{weather.label}</span>
        </div>
    );
}

// ── Notification bell + dropdown ─────────────────────────────────────────────

function NotificationBell({ userId, t }: { userId?: string; t: (k: string) => string }) {
    const [alerts, setAlerts] = useState<AlertItem[]>([]);
    const [open, setOpen] = useState(false);
    const [dismissed, setDismissed] = useState<Set<string>>(new Set());
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!userId) return;
        const backendUrl = getBackendUrl();
        fetch(`${backendUrl}/api/alerts/recent?user_id=${encodeURIComponent(userId)}`)
            .then(r => r.ok ? r.json() : [])
            .then(data => setAlerts(data))
            .catch(() => {});
    }, [userId]);

    // Close dropdown on outside click
    useEffect(() => {
        if (!open) return;
        const handler = (e: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [open]);

    // Load dismissed from localStorage
    useEffect(() => {
        try {
            const stored = localStorage.getItem("fieldmind_dismissed_alerts");
            if (stored) setDismissed(new Set(JSON.parse(stored)));
        } catch {}
    }, []);

    const unread = alerts.filter(a => !dismissed.has(a.alert_id));
    const hasUnread = unread.length > 0;

    const dismissAll = () => {
        const allIds = new Set(alerts.map(a => a.alert_id));
        setDismissed(allIds);
        localStorage.setItem("fieldmind_dismissed_alerts", JSON.stringify([...allIds]));
    };

    const formatTime = (iso: string) => {
        try {
            const d = new Date(iso);
            const now = new Date();
            const diffMs = now.getTime() - d.getTime();
            const diffMin = Math.floor(diffMs / 60000);
            if (diffMin < 1) return "Just now";
            if (diffMin < 60) return `${diffMin}m ago`;
            const diffHr = Math.floor(diffMin / 60);
            if (diffHr < 24) return `${diffHr}h ago`;
            const diffDay = Math.floor(diffHr / 24);
            return `${diffDay}d ago`;
        } catch { return ""; }
    };

    return (
        <div ref={dropdownRef} style={{ position: "relative" }}>
            <button
                onClick={() => setOpen(o => !o)}
                style={{
                    background: "none", border: "1px solid rgba(255,255,255,0.1)",
                    borderRadius: "8px", padding: "6px", cursor: "pointer",
                    color: open ? "#10b981" : "rgba(255,255,255,0.5)", display: "flex",
                    position: "relative",
                    transition: "color 0.15s",
                }}
            >
                <Bell size={16} />
                {hasUnread && (
                    <span style={{
                        position: "absolute", top: 2, right: 2,
                        width: 8, height: 8, borderRadius: "50%",
                        background: "#ef4444",
                        border: "1.5px solid rgba(0,0,0,0.5)",
                    }} />
                )}
            </button>

            {open && (
                <div style={{
                    position: "absolute", top: "calc(100% + 8px)", right: 0,
                    width: "340px", maxHeight: "420px",
                    background: "rgba(11,61,46,0.98)",
                    backdropFilter: "blur(16px)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "12px",
                    boxShadow: "0 12px 40px rgba(0,0,0,0.5)",
                    overflow: "hidden",
                    zIndex: 1000,
                }}>
                    {/* Header */}
                    <div style={{
                        display: "flex", alignItems: "center", justifyContent: "space-between",
                        padding: "12px 14px",
                        borderBottom: "1px solid rgba(255,255,255,0.08)",
                    }}>
                        <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "#FEFDFB" }}>
                            {t("dash.notifications")}
                        </span>
                        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                            {hasUnread && (
                                <button
                                    onClick={dismissAll}
                                    style={{
                                        background: "none", border: "none", cursor: "pointer",
                                        fontSize: "0.7rem", color: "rgba(255,255,255,0.4)",
                                        fontFamily: "var(--sans)",
                                    }}
                                >
                                    {t("dash.markAllRead")}
                                </button>
                            )}
                            <button
                                onClick={() => setOpen(false)}
                                style={{
                                    background: "none", border: "none", cursor: "pointer",
                                    color: "rgba(255,255,255,0.35)", display: "flex",
                                }}
                            >
                                <X size={14} />
                            </button>
                        </div>
                    </div>

                    {/* Alert list */}
                    <div style={{ maxHeight: "360px", overflowY: "auto" }}>
                        {alerts.length === 0 ? (
                            <div style={{
                                padding: "2rem 1rem", textAlign: "center",
                                color: "rgba(255,255,255,0.3)", fontSize: "0.82rem",
                            }}>
                                {t("dash.noNotifs")}
                            </div>
                        ) : (
                            alerts.map(a => {
                                const isUnread = !dismissed.has(a.alert_id);
                                return (
                                    <div
                                        key={a.alert_id}
                                        style={{
                                            display: "flex", gap: "10px",
                                            padding: "11px 14px",
                                            borderBottom: "1px solid rgba(255,255,255,0.05)",
                                            background: isUnread ? "rgba(16,185,129,0.04)" : "transparent",
                                        }}
                                    >
                                        {/* Severity dot */}
                                        <div style={{
                                            width: 8, height: 8, borderRadius: "50%",
                                            background: SEVERITY_DOT[a.severity] || SEVERITY_DOT.caution,
                                            flexShrink: 0, marginTop: "5px",
                                        }} />
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{
                                                fontSize: "0.78rem",
                                                color: isUnread ? "#FEFDFB" : "rgba(255,255,255,0.55)",
                                                fontWeight: isUnread ? 500 : 400,
                                                lineHeight: 1.4,
                                                overflow: "hidden",
                                                display: "-webkit-box",
                                                WebkitLineClamp: 2,
                                                WebkitBoxOrient: "vertical",
                                            }}>
                                                {a.message_preview}
                                            </div>
                                            <div style={{
                                                fontSize: "0.68rem", color: "rgba(255,255,255,0.3)",
                                                marginTop: "3px",
                                            }}>
                                                {formatTime(a.sent_at)} · {a.channel}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* Footer link */}
                    {alerts.length > 0 && (
                        <Link
                            href="/dashboard/alerts"
                            onClick={() => setOpen(false)}
                            style={{
                                display: "block", textAlign: "center",
                                padding: "10px", fontSize: "0.75rem",
                                color: "#10b981", fontWeight: 600,
                                borderTop: "1px solid rgba(255,255,255,0.08)",
                                textDecoration: "none",
                            }}
                        >
                            {t("dash.viewAllAlerts")}
                        </Link>
                    )}
                </div>
            )}
        </div>
    );
}

// ── Shell ─────────────────────────────────────────────────────────────────────

interface DashboardShellProps {
    children: React.ReactNode;
    active?: string;
}

export default function DashboardShell({ children }: DashboardShellProps) {
    const pathname = usePathname();
    const { user } = useCurrentUser();
    const { t } = useLanguage();
    const [collapsed, setCollapsed] = useState(false);

    const NAV = NAV_CONFIG.map(n => ({ ...n, label: t(n.labelKey) }));
    const MOBILE_NAV = MOBILE_NAV_CONFIG.map(n => ({ ...n, label: t(n.labelKey) }));

    const SIDEBAR = collapsed ? 64 : 240;
    const TOPBAR = 56;

    const isActive = (href: string) =>
        href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);

    const isPro = user?.plan === "PRO" || user?.plan === "DISTRICT";

    return (
        <div
            data-lenis-prevent
            style={{
                display: "flex", height: "100vh", overflow: "hidden",
                background: "linear-gradient(165deg, #072A1F 0%, #0B3D2E 40%, #0A4633 100%)",
                fontFamily: "var(--sans)",
            }}
        >
            {/* ── Sidebar ──────────────────────────────────────── */}
            <aside className="dash-sidebar" style={{
                width: SIDEBAR, minWidth: SIDEBAR, height: "100vh",
                display: "flex", flexDirection: "column",
                background: "rgba(0,0,0,0.35)",
                borderRight: "1px solid rgba(255,255,255,0.07)",
                transition: "width 0.25s cubic-bezier(0.16, 1, 0.3, 1), min-width 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
                zIndex: 10, flexShrink: 0,
                overflow: "hidden",
            }}>
                {/* Logo */}
                <div style={{
                    height: TOPBAR, display: "flex", alignItems: "center",
                    padding: collapsed ? "0 0 0 18px" : "0 16px",
                    borderBottom: "1px solid rgba(255,255,255,0.07)",
                    gap: "10px", flexShrink: 0,
                }}>
                    <svg width="28" height="28" viewBox="0 0 40 40" fill="none" style={{ flexShrink: 0 }}>
                        <rect width="40" height="40" rx="8" fill="#D4A853" fillOpacity="0.15" />
                        <path d="M20 8L28 14V26L20 32L12 26V14L20 8Z" stroke="#D4A853" strokeWidth="1.5" fill="none" />
                        <circle cx="20" cy="18" r="3" fill="#D4A853" />
                        <path d="M20 21V28" stroke="#D4A853" strokeWidth="1.5" />
                        <path d="M16 24L20 28L24 24" stroke="#D4A853" strokeWidth="1.5" />
                    </svg>
                    {!collapsed && (
                        <span style={{ fontWeight: 800, fontSize: "1.05rem", color: "#FEFDFB", letterSpacing: "-0.03em", whiteSpace: "nowrap" }}>
                            FieldMind
                        </span>
                    )}
                </div>

                {/* Nav links */}
                <nav style={{ flex: 1, padding: "12px 8px", overflowY: "auto", overflowX: "hidden" }}>
                    {NAV.map(({ href, label, Icon }) => {
                        const active = isActive(href);
                        return (
                            <Link key={href} href={href} title={collapsed ? label : undefined} style={{
                                display: "flex", alignItems: "center",
                                gap: collapsed ? 0 : "10px",
                                justifyContent: collapsed ? "center" : "flex-start",
                                padding: collapsed ? "10px 0" : "9px 12px",
                                borderRadius: "8px", marginBottom: "2px",
                                textDecoration: "none",
                                color: active ? "#10b981" : "rgba(255,255,255,0.55)",
                                background: active ? "rgba(16,185,129,0.1)" : "transparent",
                                fontWeight: active ? 600 : 500,
                                fontSize: "0.875rem",
                                transition: "all 0.15s ease",
                                border: active ? "1px solid rgba(16,185,129,0.2)" : "1px solid transparent",
                                whiteSpace: "nowrap",
                            }}
                            onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = "rgba(255,255,255,0.05)"; }}
                            onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = "transparent"; }}
                            >
                                <Icon size={17} style={{ flexShrink: 0 }} />
                                {!collapsed && label}
                            </Link>
                        );
                    })}

                    {/* Upgrade nudge for FREE users */}
                    {!collapsed && !isPro && (
                        <Link href="/dashboard/upgrade" style={{
                            display: "flex", alignItems: "center", gap: "8px",
                            padding: "9px 12px", borderRadius: "8px", marginTop: "8px",
                            textDecoration: "none",
                            color: "#D4A853", fontSize: "0.8rem", fontWeight: 600,
                            background: "rgba(212,168,83,0.08)",
                            border: "1px solid rgba(212,168,83,0.2)",
                        }}>
                            <Star size={14} />
                            {t("dash.upgradePro")}
                        </Link>
                    )}
                </nav>

                {/* Collapse toggle + sign out */}
                <div style={{ padding: "8px", borderTop: "1px solid rgba(255,255,255,0.07)", flexShrink: 0 }}>
                    <button
                        onClick={() => setCollapsed(c => !c)}
                        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                        style={{
                            width: "100%", display: "flex", alignItems: "center",
                            justifyContent: collapsed ? "center" : "flex-start",
                            gap: "10px", padding: collapsed ? "10px 0" : "9px 12px",
                            borderRadius: "8px", background: "none", border: "none",
                            color: "rgba(255,255,255,0.35)", cursor: "pointer",
                            fontSize: "0.8rem", marginBottom: "2px",
                            transition: "all 0.15s ease",
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255,255,255,0.05)"; e.currentTarget.style.color = "rgba(255,255,255,0.6)"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = "none"; e.currentTarget.style.color = "rgba(255,255,255,0.35)"; }}
                    >
                        {collapsed ? <ChevronRight size={16} /> : <><ChevronLeft size={16} /><span>{t("dash.collapse")}</span></>}
                    </button>
                    <button
                        onClick={() => signOut({ callbackUrl: "/" })}
                        title="Sign out"
                        style={{
                            width: "100%", display: "flex", alignItems: "center",
                            justifyContent: collapsed ? "center" : "flex-start",
                            gap: "10px", padding: collapsed ? "10px 0" : "9px 12px",
                            borderRadius: "8px", background: "none", border: "none",
                            color: "rgba(255,100,100,0.6)", cursor: "pointer",
                            fontSize: "0.8rem", transition: "all 0.15s ease",
                            fontFamily: "var(--sans)",
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255,77,79,0.08)"; e.currentTarget.style.color = "rgba(255,100,100,0.9)"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.background = "none"; e.currentTarget.style.color = "rgba(255,100,100,0.6)"; }}
                    >
                        <LogOut size={15} />
                        {!collapsed && t("dash.signOut")}
                    </button>
                </div>
            </aside>

            {/* ── Main column ───────────────────────────────────── */}
            <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", minWidth: 0 }}>

                {/* Top bar */}
                <header style={{
                    height: TOPBAR, flexShrink: 0,
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "0 1.5rem",
                    borderBottom: "1px solid rgba(255,255,255,0.07)",
                    background: "rgba(0,0,0,0.2)",
                }}>
                    <WeatherPill />

                    <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                        <LanguageToggle />
                        <NotificationBell userId={user?.id} t={t} />

                        {/* User info */}
                        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                            {user?.image ? (
                                <img src={user.image} alt={user.name || "User"} style={{ width: 30, height: 30, borderRadius: "50%", border: "1.5px solid rgba(212,168,83,0.3)" }} />
                            ) : (
                                <div style={{
                                    width: 30, height: 30, borderRadius: "50%",
                                    background: "rgba(212,168,83,0.15)",
                                    display: "flex", alignItems: "center", justifyContent: "center",
                                    color: "#D4A853", fontWeight: 700, fontSize: "0.85rem",
                                }}>
                                    {user?.name?.charAt(0)?.toUpperCase() || "U"}
                                </div>
                            )}
                            <div style={{ lineHeight: 1.2 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                    <span className="dash-topbar-name" style={{ color: "#FEFDFB", fontSize: "0.82rem", fontWeight: 600 }}>
                                        {user?.name || "User"}
                                    </span>
                                    {isPro && (
                                        <span style={{
                                            display: "inline-flex", alignItems: "center", gap: "3px",
                                            padding: "1px 7px", borderRadius: "4px", fontSize: "0.6rem",
                                            fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase",
                                            color: "#10b981", background: "rgba(16,185,129,0.12)",
                                            border: "1px solid rgba(16,185,129,0.25)",
                                        }}>
                                            <TrendingUp size={8} />
                                            {user?.plan}
                                        </span>
                                    )}
                                </div>
                                <span className="dash-topbar-email" style={{ color: "rgba(255,255,255,0.35)", fontSize: "0.7rem" }}>
                                    {user?.email}
                                </span>
                            </div>
                        </div>
                    </div>
                </header>

                {/* Page content */}
                <main className="dash-main fm-page-enter" style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
                    {children}
                </main>
            </div>

            {/* ── Mobile bottom tab bar ───────────────────────── */}
            <nav className="dash-bottom-bar" style={{
                position: "fixed", bottom: 0, left: 0, right: 0,
                height: 64, zIndex: 100,
                background: "rgba(7,42,31,0.95)",
                backdropFilter: "blur(12px)",
                borderTop: "1px solid rgba(255,255,255,0.08)",
                alignItems: "center", justifyContent: "space-around",
                padding: "0 4px",
            }}>
                {MOBILE_NAV.map(({ href, label, Icon }) => {
                    const active = isActive(href);
                    return (
                        <Link key={href} href={href} style={{
                            display: "flex", flexDirection: "column", alignItems: "center",
                            gap: 2, padding: "6px 0", minWidth: 48,
                            textDecoration: "none",
                            color: active ? "#10b981" : "rgba(255,255,255,0.4)",
                            fontSize: "0.6rem", fontWeight: active ? 700 : 500,
                            transition: "color 0.15s",
                        }}>
                            <Icon size={20} />
                            <span>{label}</span>
                        </Link>
                    );
                })}
            </nav>
        </div>
    );
}
