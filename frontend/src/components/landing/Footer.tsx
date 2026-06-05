"use client";

import { useLanguage } from "@/context/LanguageContext";

export default function Footer() {
    const { t } = useLanguage();

    return (
        <footer className="footer">
            <div className="footer-top">
                <div className="footer-brand">
                    <a href="#" className="footer-logo">
                        <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
                            <path d="M16 2C16 2 8 8 8 16C8 20.4 11.6 24 16 24" stroke="#D4A853" strokeWidth="2" strokeLinecap="round" />
                            <path d="M16 2C16 2 24 8 24 16C24 20.4 20.4 24 16 24" stroke="#4ADE80" strokeWidth="2" strokeLinecap="round" />
                            <path d="M16 2V24" stroke="rgba(255,255,255,0.3)" strokeWidth="1" strokeDasharray="2 2" />
                            <circle cx="16" cy="28" r="2" fill="#D4A853" />
                        </svg>
                        <span>FieldMind</span>
                    </a>
                    <p className="footer-tagline">{t("footer.tagline")}</p>
                </div>
                <div className="footer-links">
                    <a href="#">{t("footer.about")}</a>
                    <a href="#">{t("footer.contact")}</a>
                    <a href="#">{t("footer.privacy")}</a>
                    <a href="#">{t("footer.terms")}</a>
                </div>
            </div>
            <div className="footer-bottom">
                <p className="footer-copy">{t("footer.rights")}</p>
                <div className="footer-tech">
                    <span className="footer-tech-badge">Next.js</span>
                    <span className="footer-tech-badge">FastAPI</span>
                    <span className="footer-tech-badge">Ethereum</span>
                    <span className="footer-tech-badge">Earth Engine</span>
                </div>
            </div>
        </footer>
    );
}
