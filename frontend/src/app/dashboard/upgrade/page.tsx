"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { openRazorpayCheckout, RazorpayPaymentResponse } from "@/lib/razorpay";
import { getBackendUrl } from "@/lib/backend";

const FREE_FEATURES = [
    "3 field analyses per month",
    "Basic spectral indices (NDVI, NDWI)",
    "7-day weather forecast",
    "Soil health overview",
    "English field reports",
];

const PRO_FEATURES = [
    "Unlimited field analyses",
    "All 8 spectral indices with heatmaps",
    "Full AI narrative (EN + HI)",
    "Yield forecasting & revenue estimation",
    "Blockchain FieldCert (NFT)",
    "WhatsApp & Telegram alerts",
    "Market price intelligence",
    "Priority support",
];

// ── Inline toast ────────────────────────────────────────────────────────────

type ToastKind = "success" | "error";

interface ToastState {
    message: string;
    kind: ToastKind;
}

function Toast({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
    const isSuccess = toast.kind === "success";
    return (
        <div
            style={{
                position: "fixed",
                bottom: "2rem",
                right: "2rem",
                zIndex: 9999,
                display: "flex",
                alignItems: "center",
                gap: "0.75rem",
                padding: "0.85rem 1.25rem",
                borderRadius: "10px",
                background: isSuccess ? "rgba(16, 185, 129, 0.12)" : "rgba(255, 77, 79, 0.12)",
                border: `1px solid ${isSuccess ? "rgba(16, 185, 129, 0.35)" : "rgba(255, 77, 79, 0.35)"}`,
                backdropFilter: "blur(12px)",
                color: isSuccess ? "#10b981" : "rgba(255, 100, 102, 0.9)",
                fontSize: "0.875rem",
                fontWeight: 500,
                fontFamily: "var(--sans)",
                boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
                maxWidth: "360px",
                animation: "slideUp 0.25s ease",
            }}
        >
            <span style={{ flex: 1 }}>{toast.message}</span>
            <button
                onClick={onClose}
                style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    color: "inherit",
                    opacity: 0.6,
                    fontSize: "1rem",
                    lineHeight: 1,
                    padding: 0,
                }}
            >
                ✕
            </button>
        </div>
    );
}

// ── Feature list ─────────────────────────────────────────────────────────────

function FeatureItem({ text, highlight = false }: { text: string; highlight?: boolean }) {
    return (
        <li
            style={{
                display: "flex",
                alignItems: "flex-start",
                gap: "0.6rem",
                fontSize: "0.85rem",
                color: highlight ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.55)",
                marginBottom: "0.6rem",
                lineHeight: 1.5,
            }}
        >
            <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                style={{ flexShrink: 0, marginTop: "1px" }}
            >
                <circle cx="8" cy="8" r="7" fill={highlight ? "rgba(16,185,129,0.2)" : "rgba(255,255,255,0.08)"} />
                <path
                    d="M5 8l2 2 4-4"
                    stroke={highlight ? "#10b981" : "rgba(255,255,255,0.35)"}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>
            {text}
        </li>
    );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function UpgradePage() {
    const router = useRouter();
    const { update: updateSession } = useSession();
    const { user, isLoading } = useCurrentUser();

    const [isPaying, setIsPaying] = useState(false);
    const [toast, setToast] = useState<ToastState | null>(null);

    const showToast = (message: string, kind: ToastKind) => {
        setToast({ message, kind });
        setTimeout(() => setToast(null), 5000);
    };

    const isAlreadyPro = user?.plan === "PRO" || user?.plan === "DISTRICT";

    const handleUpgrade = async () => {
        if (isPaying || isAlreadyPro) return;
        setIsPaying(true);

        try {
            // 1. Create Razorpay order
            const orderRes = await fetch(`${getBackendUrl()}/api/payments/create-order`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user_id: user?.id, plan: "PRO" }),
            });

            if (!orderRes.ok) {
                const err = await orderRes.json().catch(() => ({}));
                throw new Error(err.detail || "Failed to create payment order.");
            }

            const order = await orderRes.json();

            // 2. Open Razorpay checkout popup
            await openRazorpayCheckout({
                orderId: order.order_id,
                amount: order.amount,
                user: { name: user?.name, email: user?.email },
                onDismiss: () => {
                    showToast("Payment cancelled.", "error");
                    setIsPaying(false);
                },
                onSuccess: async (response: RazorpayPaymentResponse) => {
                    try {
                        // 3. Verify payment
                        const verifyRes = await fetch(`${getBackendUrl()}/api/payments/verify`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                                user_id: user?.id,
                                razorpay_payment_id: response.razorpay_payment_id,
                                razorpay_order_id: response.razorpay_order_id,
                                razorpay_signature: response.razorpay_signature,
                            }),
                        });

                        const verifyData = await verifyRes.json().catch(() => ({}));
                        if (!verifyRes.ok) {
                            throw new Error(verifyData.detail || "Payment verification failed.");
                        }
                        if (!verifyData.verified) {
                            throw new Error("Signature verification failed. Contact support if you were charged.");
                        }

                        // 4. Refresh JWT session to reflect new plan
                        await updateSession({ plan: verifyData.plan || "PRO" });

                        showToast("You're now on Pro! Redirecting…", "success");
                        setTimeout(() => router.push("/dashboard"), 1800);
                    } catch (err) {
                        showToast(err instanceof Error ? err.message : "Verification failed.", "error");
                        setIsPaying(false);
                    }
                },
            });
        } catch (err) {
            showToast(err instanceof Error ? err.message : "Something went wrong.", "error");
            setIsPaying(false);
        }
    };

    if (isLoading) {
        return (
            <div
                style={{
                    minHeight: "100vh",
                    background: "linear-gradient(165deg, #072A1F 0%, #0B3D2E 40%, #0A4633 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                }}
            >
                <div className="auth-spinner" style={{ width: 32, height: 32 }} />
            </div>
        );
    }

    return (
        <>
            <style>{`
                @keyframes slideUp {
                    from { transform: translateY(16px); opacity: 0; }
                    to   { transform: translateY(0);    opacity: 1; }
                }
            `}</style>

            <div
                style={{
                    minHeight: "100vh",
                    background: "linear-gradient(165deg, #072A1F 0%, #0B3D2E 40%, #0A4633 100%)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "3rem 1.5rem",
                    fontFamily: "var(--sans)",
                }}
            >
                {/* Back link */}
                <a
                    href="/dashboard"
                    style={{
                        alignSelf: "flex-start",
                        marginBottom: "2rem",
                        color: "rgba(255,255,255,0.4)",
                        fontSize: "0.8rem",
                        textDecoration: "none",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.4rem",
                        maxWidth: "900px",
                        width: "100%",
                        margin: "0 auto 2rem",
                    }}
                >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    Back to Dashboard
                </a>

                {/* Header */}
                <div style={{ textAlign: "center", marginBottom: "2.5rem", maxWidth: "540px" }}>
                    <h1
                        style={{
                            color: "#FEFDFB",
                            fontFamily: "var(--serif)",
                            fontSize: "2.2rem",
                            marginBottom: "0.75rem",
                            lineHeight: 1.2,
                        }}
                    >
                        Upgrade to Pro
                    </h1>
                    <p style={{ color: "rgba(255,255,255,0.5)", fontSize: "0.95rem", lineHeight: 1.6 }}>
                        Unlock unlimited analyses, AI narratives, yield forecasting, and the full FieldMind intelligence stack.
                    </p>
                </div>

                {/* Plan cards */}
                <div
                    style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: "1.25rem",
                        maxWidth: "820px",
                        width: "100%",
                        marginBottom: "2rem",
                    }}
                >
                    {/* Free card */}
                    <div
                        style={{
                            background: "rgba(255,255,255,0.03)",
                            border: "1px solid rgba(255,255,255,0.08)",
                            borderRadius: "14px",
                            padding: "2rem",
                        }}
                    >
                        <p
                            style={{
                                color: "rgba(255,255,255,0.4)",
                                fontSize: "0.7rem",
                                fontWeight: 700,
                                letterSpacing: "0.08em",
                                textTransform: "uppercase",
                                marginBottom: "0.5rem",
                            }}
                        >
                            Free
                        </p>
                        <p
                            style={{
                                color: "#FEFDFB",
                                fontFamily: "var(--serif)",
                                fontSize: "2rem",
                                marginBottom: "0.25rem",
                            }}
                        >
                            ₹0
                            <span style={{ fontSize: "0.9rem", color: "rgba(255,255,255,0.4)", fontFamily: "var(--sans)", fontWeight: 400 }}>
                                {" "}/ month
                            </span>
                        </p>
                        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: "0.8rem", marginBottom: "1.5rem" }}>
                            Core intelligence features.
                        </p>
                        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                            {FREE_FEATURES.map((f) => (
                                <FeatureItem key={f} text={f} />
                            ))}
                        </ul>
                    </div>

                    {/* Pro card */}
                    <div
                        style={{
                            background: "rgba(16, 185, 129, 0.06)",
                            border: "1px solid rgba(16, 185, 129, 0.3)",
                            borderRadius: "14px",
                            padding: "2rem",
                            position: "relative",
                        }}
                    >
                        {/* "Most popular" pill */}
                        <div
                            style={{
                                position: "absolute",
                                top: "-13px",
                                left: "50%",
                                transform: "translateX(-50%)",
                                background: "#10b981",
                                color: "#fff",
                                fontSize: "0.65rem",
                                fontWeight: 700,
                                letterSpacing: "0.07em",
                                textTransform: "uppercase",
                                padding: "4px 12px",
                                borderRadius: "99px",
                                whiteSpace: "nowrap",
                            }}
                        >
                            Most popular
                        </div>

                        <p
                            style={{
                                color: "#10b981",
                                fontSize: "0.7rem",
                                fontWeight: 700,
                                letterSpacing: "0.08em",
                                textTransform: "uppercase",
                                marginBottom: "0.5rem",
                            }}
                        >
                            Pro
                        </p>
                        <p
                            style={{
                                color: "#FEFDFB",
                                fontFamily: "var(--serif)",
                                fontSize: "2rem",
                                marginBottom: "0.25rem",
                            }}
                        >
                            ₹499
                            <span style={{ fontSize: "0.9rem", color: "rgba(255,255,255,0.4)", fontFamily: "var(--sans)", fontWeight: 400 }}>
                                {" "}/ month
                            </span>
                        </p>
                        <p style={{ color: "rgba(255,255,255,0.4)", fontSize: "0.8rem", marginBottom: "1.5rem" }}>
                            Full platform access for serious farmers.
                        </p>
                        <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                            {PRO_FEATURES.map((f) => (
                                <FeatureItem key={f} text={f} highlight />
                            ))}
                        </ul>
                    </div>
                </div>

                {/* CTA */}
                {isAlreadyPro ? (
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.6rem",
                            padding: "12px 28px",
                            borderRadius: "8px",
                            background: "rgba(16, 185, 129, 0.1)",
                            border: "1px solid rgba(16, 185, 129, 0.25)",
                            color: "#10b981",
                            fontSize: "0.9rem",
                            fontWeight: 600,
                        }}
                    >
                        <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                            <circle cx="9" cy="9" r="8" fill="rgba(16,185,129,0.2)" />
                            <path d="M5.5 9l2.5 2.5 4.5-4.5" stroke="#10b981" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        You are already on the {user?.plan} plan
                    </div>
                ) : (
                    <button
                        onClick={handleUpgrade}
                        disabled={isPaying}
                        style={{
                            background: isPaying ? "rgba(16, 185, 129, 0.4)" : "#10b981",
                            color: "#fff",
                            border: "none",
                            padding: "14px 36px",
                            borderRadius: "8px",
                            cursor: isPaying ? "not-allowed" : "pointer",
                            fontSize: "0.95rem",
                            fontWeight: 700,
                            fontFamily: "var(--sans)",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.6rem",
                            transition: "all 0.15s ease",
                            boxShadow: isPaying ? "none" : "0 4px 20px rgba(16,185,129,0.35)",
                        }}
                        onMouseEnter={(e) => {
                            if (!isPaying) e.currentTarget.style.background = "#0ea571";
                        }}
                        onMouseLeave={(e) => {
                            if (!isPaying) e.currentTarget.style.background = "#10b981";
                        }}
                    >
                        {isPaying ? (
                            <>
                                <span className="auth-spinner" style={{ width: 16, height: 16 }} />
                                Processing…
                            </>
                        ) : (
                            <>
                                <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                                    <rect x="1" y="4" width="16" height="11" rx="2" stroke="currentColor" strokeWidth="1.5" />
                                    <path d="M1 8h16" stroke="currentColor" strokeWidth="1.5" />
                                    <path d="M5 12h3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                                </svg>
                                Upgrade to Pro — ₹499/month
                            </>
                        )}
                    </button>
                )}

                <p style={{ color: "rgba(255,255,255,0.25)", fontSize: "0.75rem", marginTop: "1rem" }}>
                    Secured by Razorpay. Cancel anytime.
                </p>
            </div>

            {toast && <Toast toast={toast} onClose={() => setToast(null)} />}
        </>
    );
}
