"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import DashboardShell from "@/components/dashboard/DashboardShell";
import { User, Mail, Shield, LogOut, Star, Bell, ChevronRight } from "lucide-react";

const T = {
    bgCard: "rgba(255,255,255,0.04)",
    border: "rgba(255,255,255,0.08)",
    text: "#FEFDFB",
    textDim: "rgba(255,255,255,0.45)",
    green: "#10b981",
    gold: "#D4A853",
    red: "rgba(255,100,100,0.7)",
};

function SettingRow({ icon: Icon, label, value, action }: {
    icon: React.ElementType;
    label: string;
    value?: string;
    action?: React.ReactNode;
}) {
    return (
        <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "14px 16px",
            borderBottom: `1px solid ${T.border}`,
        }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                <Icon size={17} style={{ color: T.textDim, flexShrink: 0 }} />
                <div>
                    <div style={{ fontSize: "0.85rem", color: T.text, fontWeight: 500 }}>{label}</div>
                    {value && <div style={{ fontSize: "0.75rem", color: T.textDim, marginTop: "2px" }}>{value}</div>}
                </div>
            </div>
            {action}
        </div>
    );
}

export default function SettingsPage() {
    const { user } = useCurrentUser();
    const router = useRouter();
    const [signingOut, setSigningOut] = useState(false);

    const isPro = user?.plan === "PRO" || user?.plan === "DISTRICT";

    return (
        <DashboardShell>
            <div style={{
                maxWidth: "640px", margin: "0 auto",
                padding: "2rem 1.5rem",
                fontFamily: "var(--sans)",
            }}>
                <h1 style={{
                    fontFamily: "var(--serif)", fontSize: "1.6rem",
                    color: T.text, marginBottom: "0.5rem",
                }}>
                    Settings
                </h1>
                <p style={{ color: T.textDim, fontSize: "0.85rem", marginBottom: "2rem" }}>
                    Manage your account and preferences.
                </p>

                {/* Profile */}
                <div style={{
                    background: T.bgCard, borderRadius: "12px",
                    border: `1px solid ${T.border}`,
                    overflow: "hidden", marginBottom: "1.25rem",
                }}>
                    <div style={{
                        padding: "12px 16px", fontSize: "0.7rem", fontWeight: 700,
                        color: T.textDim, textTransform: "uppercase", letterSpacing: "0.05em",
                        borderBottom: `1px solid ${T.border}`,
                    }}>
                        Profile
                    </div>
                    <SettingRow icon={User} label="Name" value={user?.name || "Not set"} />
                    <SettingRow icon={Mail} label="Email" value={user?.email || "Not set"} />
                </div>

                {/* Plan */}
                <div style={{
                    background: T.bgCard, borderRadius: "12px",
                    border: `1px solid ${T.border}`,
                    overflow: "hidden", marginBottom: "1.25rem",
                }}>
                    <div style={{
                        padding: "12px 16px", fontSize: "0.7rem", fontWeight: 700,
                        color: T.textDim, textTransform: "uppercase", letterSpacing: "0.05em",
                        borderBottom: `1px solid ${T.border}`,
                    }}>
                        Subscription
                    </div>
                    <SettingRow
                        icon={Star}
                        label="Current Plan"
                        value={isPro ? `${user?.plan} Plan` : "Free Plan"}
                        action={
                            !isPro ? (
                                <button
                                    onClick={() => router.push("/dashboard/upgrade")}
                                    style={{
                                        display: "flex", alignItems: "center", gap: "4px",
                                        padding: "6px 14px", borderRadius: "6px",
                                        background: "rgba(212,168,83,0.12)",
                                        border: "1px solid rgba(212,168,83,0.25)",
                                        color: T.gold, fontSize: "0.78rem", fontWeight: 600,
                                        cursor: "pointer", fontFamily: "var(--sans)",
                                    }}
                                >
                                    Upgrade <ChevronRight size={14} />
                                </button>
                            ) : (
                                <span style={{
                                    padding: "4px 10px", borderRadius: "6px", fontSize: "0.7rem",
                                    fontWeight: 700, color: T.green,
                                    background: "rgba(16,185,129,0.12)",
                                    border: "1px solid rgba(16,185,129,0.25)",
                                }}>
                                    Active
                                </span>
                            )
                        }
                    />
                </div>

                {/* Quick links */}
                <div style={{
                    background: T.bgCard, borderRadius: "12px",
                    border: `1px solid ${T.border}`,
                    overflow: "hidden", marginBottom: "1.25rem",
                }}>
                    <div style={{
                        padding: "12px 16px", fontSize: "0.7rem", fontWeight: 700,
                        color: T.textDim, textTransform: "uppercase", letterSpacing: "0.05em",
                        borderBottom: `1px solid ${T.border}`,
                    }}>
                        Quick Links
                    </div>
                    <button
                        onClick={() => router.push("/dashboard/alerts")}
                        style={{
                            width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                            padding: "14px 16px", background: "none", border: "none",
                            borderBottom: `1px solid ${T.border}`,
                            cursor: "pointer", fontFamily: "var(--sans)",
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                            <Bell size={17} style={{ color: T.textDim }} />
                            <span style={{ fontSize: "0.85rem", color: T.text, fontWeight: 500 }}>Alert Preferences</span>
                        </div>
                        <ChevronRight size={16} style={{ color: T.textDim }} />
                    </button>
                    <button
                        onClick={() => router.push("/dashboard/fieldcert")}
                        style={{
                            width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
                            padding: "14px 16px", background: "none", border: "none",
                            cursor: "pointer", fontFamily: "var(--sans)",
                        }}
                    >
                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                            <Shield size={17} style={{ color: T.textDim }} />
                            <span style={{ fontSize: "0.85rem", color: T.text, fontWeight: 500 }}>FieldCert (Blockchain)</span>
                        </div>
                        <ChevronRight size={16} style={{ color: T.textDim }} />
                    </button>
                </div>

                {/* Sign out */}
                <button
                    onClick={() => { setSigningOut(true); signOut({ callbackUrl: "/" }); }}
                    disabled={signingOut}
                    style={{
                        width: "100%", display: "flex", alignItems: "center", justifyContent: "center",
                        gap: "8px", padding: "13px", borderRadius: "10px",
                        background: "rgba(255,77,79,0.08)",
                        border: "1px solid rgba(255,77,79,0.2)",
                        color: T.red, fontSize: "0.9rem", fontWeight: 600,
                        cursor: signingOut ? "not-allowed" : "pointer",
                        opacity: signingOut ? 0.5 : 1,
                        fontFamily: "var(--sans)",
                    }}
                >
                    <LogOut size={16} />
                    {signingOut ? "Signing out..." : "Sign Out"}
                </button>
            </div>
        </DashboardShell>
    );
}
