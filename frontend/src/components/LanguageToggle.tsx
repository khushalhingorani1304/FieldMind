"use client";

import { useLanguage } from "@/context/LanguageContext";

export default function LanguageToggle() {
    const { lang, setLang } = useLanguage();

    return (
        <button
            onClick={() => setLang(lang === "en" ? "hi" : "en")}
            aria-label="Toggle language"
            style={{
                display: "flex",
                alignItems: "center",
                gap: "2px",
                padding: "4px 10px",
                borderRadius: "20px",
                border: "1px solid rgba(255,255,255,0.18)",
                background: "rgba(255,255,255,0.06)",
                cursor: "pointer",
                fontFamily: "var(--sans)",
                fontSize: "0.75rem",
                fontWeight: 700,
                letterSpacing: "0.04em",
                color: "rgba(255,255,255,0.85)",
                transition: "all 0.15s ease",
                whiteSpace: "nowrap",
                flexShrink: 0,
            }}
            onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(255,255,255,0.12)";
                e.currentTarget.style.borderColor = "rgba(255,255,255,0.3)";
            }}
            onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(255,255,255,0.06)";
                e.currentTarget.style.borderColor = "rgba(255,255,255,0.18)";
            }}
        >
            <span style={{ color: lang === "en" ? "#D4A853" : "rgba(255,255,255,0.5)" }}>EN</span>
            <span style={{ color: "rgba(255,255,255,0.3)", padding: "0 2px" }}>|</span>
            <span style={{ color: lang === "hi" ? "#D4A853" : "rgba(255,255,255,0.5)" }}>हिं</span>
        </button>
    );
}
