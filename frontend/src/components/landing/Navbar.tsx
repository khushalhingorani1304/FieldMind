"use client";

import { useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/context/LanguageContext";
import LanguageToggle from "@/components/LanguageToggle";

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useLanguage();

  return (
    <nav className="nav">
      <Link href="/" className="nav-logo">
        <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M16 2C16 2 8 8 8 16C8 20.4 11.6 24 16 24" stroke="#D4A853" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 2C16 2 24 8 24 16C24 20.4 20.4 24 16 24" stroke="#4ADE80" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 2V24" stroke="rgba(255,255,255,0.3)" strokeWidth="1" strokeDasharray="2 2" />
          <circle cx="16" cy="28" r="2" fill="#D4A853" />
        </svg>
        <span>FieldMind</span>
      </Link>

      {/* Desktop + mobile-open nav links */}
      <ul className={`nav-links${mobileOpen ? " open" : ""}`}>
        <li><a href="#features" onClick={() => setMobileOpen(false)}>{t("nav.features")}</a></li>
        <li><a href="#how-it-works" onClick={() => setMobileOpen(false)}>{t("nav.howItWorks")}</a></li>
        <li><a href="#data-sources" onClick={() => setMobileOpen(false)}>{t("nav.dataSources")}</a></li>
        <li><a href="#pricing" onClick={() => setMobileOpen(false)}>{t("nav.pricing")}</a></li>
        <li><Link href="/auth/signup" className="nav-cta" onClick={() => setMobileOpen(false)}>{t("nav.startFree")}</Link></li>
        <li className="nav-lang-desktop"><LanguageToggle /></li>
      </ul>

      {/* Right-side controls (always visible) */}
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
        {/* Language toggle visible on mobile alongside hamburger */}
        <span className="nav-lang-mobile"><LanguageToggle /></span>
        <button
          className="nav-mobile-toggle"
          aria-label="Toggle navigation"
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          <span></span><span></span><span></span>
        </button>
      </div>
    </nav>
  );
}
