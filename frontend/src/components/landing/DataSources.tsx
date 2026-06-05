"use client";

import { useLanguage } from "@/context/LanguageContext";

export default function DataSources() {
    const { t } = useLanguage();

    return (
        <section className="data-sources" id="data-sources">
            <div className="data-sources-header reveal">
                <p className="section-label">{t("data.label")}</p>
                <h2 className="section-title">
                    {t("data.title1")}<br />{t("data.title2")}
                </h2>
                <p className="section-desc">{t("data.desc")}</p>
            </div>
            <div className="data-sources-grid reveal">
                {/* Satellite */}
                <div className="data-source-card">
                    <svg className="data-source-icon" viewBox="0 0 48 48" fill="none">
                        <circle cx="24" cy="24" r="18" stroke="currentColor" strokeWidth="1.5" opacity="0.2" />
                        <circle cx="24" cy="24" r="10" stroke="currentColor" strokeWidth="1.5" opacity="0.4" />
                        <circle cx="24" cy="24" r="3" fill="currentColor" />
                        <path d="M36 12L40 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M38 14L42 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M34 10L36 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                    <h3 className="data-source-name">{t("data.satellite.name")}</h3>
                    <p className="data-source-desc">{t("data.satellite.desc")}</p>
                    <span className="data-source-tag">Google Earth Engine</span>
                </div>
                {/* Weather */}
                <div className="data-source-card">
                    <svg className="data-source-icon" viewBox="0 0 48 48" fill="none">
                        <path d="M12 32C8.7 32 6 29.3 6 26C6 23.2 8 20.8 10.6 20.2C10.2 19.5 10 18.8 10 18C10 15.2 12.2 13 15 13C15.5 13 16 13.1 16.4 13.2C17.8 10.2 20.7 8 24 8C28.4 8 32 11.6 32 16C32 16.3 32 16.7 31.9 17C34.8 17.6 37 20.1 37 23C37 26.3 34.3 29 31 29" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M18 36V40" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M24 34V42" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M30 36V39" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                    <h3 className="data-source-name">{t("data.weather.name")}</h3>
                    <p className="data-source-desc">{t("data.weather.desc")}</p>
                    <span className="data-source-tag">Open-Meteo</span>
                </div>
                {/* Soil */}
                <div className="data-source-card">
                    <svg className="data-source-icon" viewBox="0 0 48 48" fill="none">
                        <path d="M8 20H40" stroke="currentColor" strokeWidth="1.5" />
                        <path d="M8 28H40" stroke="currentColor" strokeWidth="1.5" opacity="0.6" />
                        <path d="M8 36H40" stroke="currentColor" strokeWidth="1.5" opacity="0.3" />
                        <circle cx="16" cy="24" r="2" fill="currentColor" opacity="0.5" />
                        <circle cx="28" cy="32" r="1.5" fill="currentColor" opacity="0.4" />
                        <circle cx="34" cy="24" r="1" fill="currentColor" opacity="0.3" />
                        <path d="M24 8V20" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="2 3" />
                    </svg>
                    <h3 className="data-source-name">{t("data.soil.name")}</h3>
                    <p className="data-source-desc">{t("data.soil.desc")}</p>
                    <span className="data-source-tag">ISRIC SoilGrids</span>
                </div>
                {/* Crop Calendar */}
                <div className="data-source-card">
                    <svg className="data-source-icon" viewBox="0 0 48 48" fill="none">
                        <rect x="8" y="12" width="32" height="28" rx="2" stroke="currentColor" strokeWidth="1.5" />
                        <path d="M8 20H40" stroke="currentColor" strokeWidth="1.5" />
                        <path d="M16 8V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        <path d="M32 8V14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        <circle cx="20" cy="28" r="2" fill="currentColor" opacity="0.5" />
                        <circle cx="28" cy="28" r="2" fill="currentColor" />
                        <circle cx="20" cy="34" r="2" fill="currentColor" opacity="0.3" />
                    </svg>
                    <h3 className="data-source-name">{t("data.crop.name")}</h3>
                    <p className="data-source-desc">{t("data.crop.desc")}</p>
                    <span className="data-source-tag">ICAR Data</span>
                </div>
                {/* Market */}
                <div className="data-source-card">
                    <svg className="data-source-icon" viewBox="0 0 48 48" fill="none">
                        <path d="M8 38L16 26L24 32L32 18L40 10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        <circle cx="16" cy="26" r="2" fill="currentColor" opacity="0.4" />
                        <circle cx="32" cy="18" r="2" fill="currentColor" opacity="0.6" />
                        <circle cx="40" cy="10" r="2.5" fill="currentColor" />
                        <path d="M8 42H40" stroke="currentColor" strokeWidth="1" opacity="0.2" />
                    </svg>
                    <h3 className="data-source-name">{t("data.market.name")}</h3>
                    <p className="data-source-desc">{t("data.market.desc")}</p>
                    <span className="data-source-tag">data.gov.in</span>
                </div>
            </div>
        </section>
    );
}
