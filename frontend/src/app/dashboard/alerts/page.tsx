"use client";

import { useEffect, useState, useCallback } from "react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import DashboardShell from "@/components/dashboard/DashboardShell";
import {
    Bell, Send, Settings, CheckCircle, AlertTriangle,
    Phone, MessageSquare, ToggleLeft, ToggleRight, ChevronDown,
    Zap, Clock,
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

interface AlertHistoryItem {
    alert_id: string;
    sent_at: string;
    channel: string;
    severity: string;
    message_preview: string;
}

/* ── Design tokens ──────────────────────────────────────────────────────── */

const T = {
    bgCard:    "rgba(255,255,255,0.04)",
    bgCardAlt: "rgba(255,255,255,0.06)",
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
    orangeDim: "rgba(249,115,22,0.12)",
    red:       "#ef4444",
    redDim:    "rgba(239,68,68,0.12)",
};

const SEVERITY_MAP: Record<string, { color: string; bg: string; label: string }> = {
    good:     { color: T.green,  bg: T.greenDim,  label: "Good" },
    caution:  { color: T.gold,   bg: T.goldDim,   label: "Caution" },
    warning:  { color: T.orange, bg: T.orangeDim, label: "Warning" },
    critical: { color: T.red,    bg: T.redDim,    label: "Critical" },
};

function formatDate(iso: string) {
    if (!iso) return "—";
    const d = new Date(iso);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/* ── Section Header ─────────────────────────────────────────────────────── */

function SectionHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
    return (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: "1rem" }}>
            {icon}
            <h2 style={{
                color: "rgba(255,255,255,0.7)", fontSize: "0.85rem",
                fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase",
            }}>
                {title}
            </h2>
        </div>
    );
}

/* ── Severity Badge ─────────────────────────────────────────────────────── */

function SeverityBadge({ severity }: { severity: string }) {
    const s = SEVERITY_MAP[severity] || SEVERITY_MAP.caution;
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 4,
            padding: "2px 9px", borderRadius: 20,
            background: s.bg, color: s.color,
            fontSize: "0.7rem", fontWeight: 700,
        }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.color }} />
            {s.label}
        </span>
    );
}

/* ── Channel Badge ──────────────────────────────────────────────────────── */

function ChannelBadge({ channel }: { channel: string }) {
    const isWA = channel === "whatsapp";
    return (
        <span style={{
            display: "inline-flex", alignItems: "center", gap: 4,
            padding: "2px 9px", borderRadius: 20,
            background: isWA ? "rgba(37,211,102,0.12)" : "rgba(0,136,204,0.12)",
            color: isWA ? "#25D366" : "#0088cc",
            fontSize: "0.7rem", fontWeight: 700,
        }}>
            <MessageSquare size={10} />
            {isWA ? "WhatsApp" : "Telegram"}
        </span>
    );
}

/* ── Page ────────────────────────────────────────────────────────────────── */

export default function AlertsPage() {
    const { user, isLoading: authLoading } = useCurrentUser();

    // Fields list
    const [fields, setFields] = useState<FieldSummary[]>([]);
    const [fieldsLoading, setFieldsLoading] = useState(true);

    // Config form state
    const [selectedAnalysisId, setSelectedAnalysisId] = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");
    const [channel, setChannel] = useState<"whatsapp" | "telegram">("whatsapp");
    const [enabled, setEnabled] = useState(true);
    const [saving, setSaving] = useState(false);
    const [saveMsg, setSaveMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

    // Alert history
    const [history, setHistory] = useState<AlertHistoryItem[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);

    // Test alert
    const [triggering, setTriggering] = useState(false);
    const [triggerMsg, setTriggerMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

    /* ── Fetch fields ───────────────────────────────────────────────── */

    useEffect(() => {
        if (!user?.id) return;
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch(`${getBackendUrl()}/api/fields?user_id=${encodeURIComponent(user.id)}`);
                if (!res.ok) throw new Error("Failed to load fields");
                const data: FieldSummary[] = await res.json();
                if (!cancelled) {
                    setFields(data);
                    if (data.length > 0) setSelectedAnalysisId(data[0].analysis_id);
                }
            } catch {
                // silently fail — empty fields list shown
            } finally {
                if (!cancelled) setFieldsLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [user?.id]);

    /* ── Fetch history when field changes ────────────────────────── */

    const fetchHistory = useCallback(async (analysisId: string) => {
        if (!analysisId) { setHistory([]); return; }
        setHistoryLoading(true);
        try {
            const res = await fetch(`${getBackendUrl()}/api/alerts/history/${analysisId}`);
            if (!res.ok) throw new Error();
            const data: AlertHistoryItem[] = await res.json();
            setHistory(data);
        } catch {
            setHistory([]);
        } finally {
            setHistoryLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchHistory(selectedAnalysisId);
    }, [selectedAnalysisId, fetchHistory]);

    /* ── Save config ────────────────────────────────────────────── */

    async function handleSave() {
        if (!selectedAnalysisId) return;
        if (!phoneNumber.trim()) { setSaveMsg({ type: "err", text: "Phone number required" }); return; }

        setSaving(true);
        setSaveMsg(null);
        try {
            const res = await fetch(`${getBackendUrl()}/api/alerts/configure`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    analysis_id: selectedAnalysisId,
                    phone_number: phoneNumber.trim(),
                    channel,
                    enabled,
                }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.detail || "Failed to save");
            }
            setSaveMsg({ type: "ok", text: "Alert configuration saved" });
        } catch (e) {
            setSaveMsg({ type: "err", text: e instanceof Error ? e.message : "Save failed" });
        } finally {
            setSaving(false);
        }
    }

    /* ── Trigger test alert ─────────────────────────────────────── */

    async function handleTrigger() {
        if (!selectedAnalysisId) return;
        setTriggering(true);
        setTriggerMsg(null);
        try {
            const res = await fetch(`${getBackendUrl()}/api/alerts/trigger`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ analysis_id: selectedAnalysisId }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                throw new Error(body.detail || "Trigger failed");
            }
            const data = await res.json();
            setTriggerMsg({ type: "ok", text: `Alert sent (${data.status})` });
            // Refresh history
            fetchHistory(selectedAnalysisId);
        } catch (e) {
            setTriggerMsg({ type: "err", text: e instanceof Error ? e.message : "Trigger failed" });
        } finally {
            setTriggering(false);
        }
    }

    /* ── Helpers ─────────────────────────────────────────────────── */

    const selectedField = fields.find(f => f.analysis_id === selectedAnalysisId);

    function fieldLabel(f: FieldSummary) {
        const name = f.field_name || `Field-${f.analysis_id.slice(0, 6).toUpperCase()}`;
        const crop = f.crop_type ? ` (${f.crop_type})` : "";
        return `${name}${crop}`;
    }

    /* ── Render ──────────────────────────────────────────────────── */

    if (authLoading || fieldsLoading) {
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
            <div style={{ padding: "2rem", maxWidth: 960, fontFamily: "var(--sans)" }}>

                {/* Header */}
                <div style={{ marginBottom: "2rem" }}>
                    <h1 style={{ color: T.text, fontFamily: "var(--serif)", fontSize: "1.8rem", marginBottom: 4 }}>
                        Alerts
                    </h1>
                    <p style={{ color: T.textDim, fontSize: "0.9rem" }}>
                        Configure WhatsApp or Telegram notifications for your fields.
                    </p>
                </div>

                {fields.length === 0 ? (
                    /* Empty state */
                    <div style={{
                        background: "rgba(255,255,255,0.02)",
                        border: "1px dashed rgba(255,255,255,0.1)",
                        borderRadius: 16, padding: "3.5rem 2rem", textAlign: "center",
                    }}>
                        <Bell size={36} style={{ color: T.textMuted, margin: "0 auto 1rem" }} />
                        <p style={{ color: T.textDim, fontSize: "0.9rem", marginBottom: "1rem" }}>
                            No fields to configure alerts for. Analyze a field first.
                        </p>
                        <a href="/dashboard/analyze" style={{
                            display: "inline-flex", alignItems: "center", gap: 8,
                            padding: "10px 24px", borderRadius: 8,
                            background: T.green, color: "#fff",
                            textDecoration: "none", fontWeight: 700, fontSize: "0.85rem",
                        }}>
                            <Zap size={15} />
                            New Analysis
                        </a>
                    </div>
                ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>

                        {/* ─── Configuration Card ────────────────────────────── */}
                        <div style={{
                            background: T.bgCard, border: `1px solid ${T.border}`,
                            borderRadius: 14, padding: "1.5rem",
                        }}>
                            <SectionHeader
                                icon={<Settings size={15} style={{ color: T.textMuted }} />}
                                title="Alert Configuration"
                            />

                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.25rem" }}>
                                {/* Field selector */}
                                <div style={{ gridColumn: "1 / -1" }}>
                                    <label style={labelStyle}>Select Field</label>
                                    <div style={{ position: "relative" }}>
                                        <select
                                            value={selectedAnalysisId}
                                            onChange={e => setSelectedAnalysisId(e.target.value)}
                                            style={{
                                                ...inputStyle,
                                                appearance: "none", cursor: "pointer",
                                                paddingRight: 36,
                                            }}
                                        >
                                            {fields.map(f => (
                                                <option key={f.analysis_id} value={f.analysis_id}>
                                                    {fieldLabel(f)}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown size={15} style={{
                                            position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
                                            color: T.textMuted, pointerEvents: "none",
                                        }} />
                                    </div>
                                </div>

                                {/* Phone number */}
                                <div>
                                    <label style={labelStyle}>Phone Number (with country code)</label>
                                    <div style={{ position: "relative" }}>
                                        <Phone size={14} style={{
                                            position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)",
                                            color: T.textMuted,
                                        }} />
                                        <input
                                            type="tel"
                                            placeholder="+91 98765 43210"
                                            value={phoneNumber}
                                            onChange={e => setPhoneNumber(e.target.value)}
                                            style={{ ...inputStyle, paddingLeft: 36 }}
                                        />
                                    </div>
                                </div>

                                {/* Channel selector */}
                                <div>
                                    <label style={labelStyle}>Preferred Channel</label>
                                    <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                                        <ChannelRadio
                                            label="WhatsApp"
                                            value="whatsapp"
                                            selected={channel}
                                            color="#25D366"
                                            onSelect={() => setChannel("whatsapp")}
                                        />
                                        <ChannelRadio
                                            label="Telegram"
                                            value="telegram"
                                            selected={channel}
                                            color="#0088cc"
                                            onSelect={() => setChannel("telegram")}
                                        />
                                    </div>
                                </div>

                                {/* Enable toggle */}
                                <div style={{ gridColumn: "1 / -1", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                    <div>
                                        <p style={{ color: T.text, fontSize: "0.85rem", fontWeight: 600 }}>
                                            Enable alerts for this field
                                        </p>
                                        <p style={{ color: T.textMuted, fontSize: "0.75rem" }}>
                                            Receive notifications when new analysis data is available
                                        </p>
                                    </div>
                                    <button onClick={() => setEnabled(!enabled)} style={{
                                        background: "none", border: "none", cursor: "pointer", padding: 0,
                                        color: enabled ? T.green : T.textMuted, transition: "color 0.15s",
                                    }}>
                                        {enabled
                                            ? <ToggleRight size={36} />
                                            : <ToggleLeft size={36} />
                                        }
                                    </button>
                                </div>

                                {/* Actions row */}
                                <div style={{ gridColumn: "1 / -1", display: "flex", gap: 10, flexWrap: "wrap" }}>
                                    <button onClick={handleSave} disabled={saving} style={{
                                        display: "inline-flex", alignItems: "center", gap: 8,
                                        padding: "10px 24px", borderRadius: 8,
                                        background: T.green, color: "#fff", border: "none",
                                        fontWeight: 700, fontSize: "0.85rem", fontFamily: "var(--sans)",
                                        cursor: saving ? "wait" : "pointer",
                                        opacity: saving ? 0.6 : 1,
                                        boxShadow: "0 4px 16px rgba(16,185,129,0.25)",
                                    }}>
                                        {saving
                                            ? <div className="auth-spinner" style={{ width: 14, height: 14 }} />
                                            : <CheckCircle size={15} />
                                        }
                                        Save Configuration
                                    </button>

                                    <button onClick={handleTrigger} disabled={triggering} style={{
                                        display: "inline-flex", alignItems: "center", gap: 8,
                                        padding: "10px 24px", borderRadius: 8,
                                        background: "rgba(255,255,255,0.06)",
                                        border: `1px solid ${T.border}`,
                                        color: T.text, fontWeight: 600, fontSize: "0.85rem",
                                        fontFamily: "var(--sans)",
                                        cursor: triggering ? "wait" : "pointer",
                                        opacity: triggering ? 0.6 : 1,
                                    }}>
                                        {triggering
                                            ? <div className="auth-spinner" style={{ width: 14, height: 14 }} />
                                            : <Send size={14} />
                                        }
                                        Send Test Alert
                                    </button>
                                </div>

                                {/* Feedback messages */}
                                {saveMsg && (
                                    <FeedbackMsg type={saveMsg.type} text={saveMsg.text} />
                                )}
                                {triggerMsg && (
                                    <FeedbackMsg type={triggerMsg.type} text={triggerMsg.text} />
                                )}
                            </div>
                        </div>

                        {/* ─── Alert History ─────────────────────────────────── */}
                        <div style={{
                            background: T.bgCard, border: `1px solid ${T.border}`,
                            borderRadius: 14, padding: "1.5rem",
                        }}>
                            <SectionHeader
                                icon={<Clock size={15} style={{ color: T.textMuted }} />}
                                title={`Alert History${selectedField ? ` — ${selectedField.field_name || "Field-" + selectedField.analysis_id.slice(0, 6).toUpperCase()}` : ""}`}
                            />

                            {historyLoading ? (
                                <div style={{ display: "flex", justifyContent: "center", padding: "2rem" }}>
                                    <div className="auth-spinner" style={{ width: 24, height: 24 }} />
                                </div>
                            ) : history.length === 0 ? (
                                <div style={{
                                    border: "1px dashed rgba(255,255,255,0.08)",
                                    borderRadius: 10, padding: "2rem", textAlign: "center",
                                }}>
                                    <Bell size={24} style={{ color: T.textMuted, margin: "0 auto 0.75rem" }} />
                                    <p style={{ color: T.textMuted, fontSize: "0.85rem" }}>
                                        No alerts sent yet for this field.
                                    </p>
                                </div>
                            ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                                    {history.map((h, i) => (
                                        <div key={h.alert_id} style={{
                                            display: "flex", alignItems: "flex-start", gap: "1rem",
                                            padding: "1rem 0",
                                            borderTop: i > 0 ? `1px solid ${T.border}` : "none",
                                        }}>
                                            {/* Timeline dot + line */}
                                            <div style={{
                                                display: "flex", flexDirection: "column", alignItems: "center",
                                                paddingTop: 2, flexShrink: 0, width: 20,
                                            }}>
                                                <div style={{
                                                    width: 10, height: 10, borderRadius: "50%",
                                                    background: (SEVERITY_MAP[h.severity] || SEVERITY_MAP.caution).color,
                                                    boxShadow: `0 0 8px ${(SEVERITY_MAP[h.severity] || SEVERITY_MAP.caution).color}40`,
                                                }} />
                                                {i < history.length - 1 && (
                                                    <div style={{
                                                        width: 1, flex: 1, minHeight: 30,
                                                        background: "rgba(255,255,255,0.06)",
                                                    }} />
                                                )}
                                            </div>

                                            {/* Content */}
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                                                    <SeverityBadge severity={h.severity} />
                                                    <ChannelBadge channel={h.channel} />
                                                    <span style={{ color: T.textMuted, fontSize: "0.7rem", marginLeft: "auto" }}>
                                                        {formatDate(h.sent_at)}
                                                    </span>
                                                </div>
                                                <p style={{
                                                    color: T.textDim, fontSize: "0.82rem", lineHeight: 1.5,
                                                    overflow: "hidden", textOverflow: "ellipsis",
                                                    display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical",
                                                }}>
                                                    {h.message_preview}
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Responsive overrides */}
            <style>{`
                @media (max-width: 640px) {
                    .alert-config-grid { grid-template-columns: 1fr !important; }
                }
            `}</style>
        </DashboardShell>
    );
}

/* ── Shared input styles ────────────────────────────────────────────────── */

const labelStyle: React.CSSProperties = {
    display: "block", color: "rgba(255,255,255,0.5)",
    fontSize: "0.75rem", fontWeight: 600,
    letterSpacing: "0.04em", textTransform: "uppercase",
    marginBottom: 6,
};

const inputStyle: React.CSSProperties = {
    width: "100%", padding: "10px 14px", borderRadius: 8,
    background: "rgba(255,255,255,0.04)",
    border: "1px solid rgba(255,255,255,0.1)",
    color: "#FEFDFB", fontSize: "0.88rem",
    fontFamily: "var(--sans)",
    outline: "none",
};

/* ── Channel Radio ──────────────────────────────────────────────────────── */

function ChannelRadio({ label, value, selected, color, onSelect }: {
    label: string; value: string; selected: string; color: string; onSelect: () => void;
}) {
    const active = selected === value;
    return (
        <button onClick={onSelect} style={{
            flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
            padding: "10px 14px", borderRadius: 8,
            background: active ? `${color}18` : "rgba(255,255,255,0.03)",
            border: `1px solid ${active ? `${color}50` : "rgba(255,255,255,0.08)"}`,
            color: active ? color : "rgba(255,255,255,0.4)",
            fontWeight: 600, fontSize: "0.82rem", fontFamily: "var(--sans)",
            cursor: "pointer", transition: "all 0.15s",
        }}>
            <MessageSquare size={14} />
            {label}
        </button>
    );
}

/* ── Feedback message ───────────────────────────────────────────────────── */

function FeedbackMsg({ type, text }: { type: "ok" | "err"; text: string }) {
    const isOk = type === "ok";
    return (
        <div style={{
            gridColumn: "1 / -1",
            display: "flex", alignItems: "center", gap: 8,
            padding: "8px 12px", borderRadius: 8,
            background: isOk ? "rgba(16,185,129,0.1)" : "rgba(239,68,68,0.1)",
            border: `1px solid ${isOk ? "rgba(16,185,129,0.25)" : "rgba(239,68,68,0.25)"}`,
            color: isOk ? "#10b981" : "#ef4444",
            fontSize: "0.8rem", fontWeight: 600,
        }}>
            {isOk ? <CheckCircle size={14} /> : <AlertTriangle size={14} />}
            {text}
        </div>
    );
}
