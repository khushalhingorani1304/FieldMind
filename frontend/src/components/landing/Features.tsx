"use client";

import { useLanguage } from "@/context/LanguageContext";

export default function Features() {
    const { t } = useLanguage();

    return (
        <section className="features" id="features">
            <div className="features-header reveal">
                <p className="section-label">{t("features.label")}</p>
                <h2 className="section-title">
                    {t("features.title1")}<br />{t("features.title2")}
                </h2>
                <p className="section-desc">{t("features.desc")}</p>
            </div>
            <div className="features-grid reveal">
                <div className="feature-card">
                    <div className="feature-number">01</div>
                    <h3 className="feature-name">{t("features.f1.name")}</h3>
                    <p className="feature-desc">{t("features.f1.desc")}</p>
                </div>
                <div className="feature-card">
                    <div className="feature-number">02</div>
                    <h3 className="feature-name">{t("features.f2.name")}</h3>
                    <p className="feature-desc">{t("features.f2.desc")}</p>
                </div>
                <div className="feature-card">
                    <div className="feature-number">03</div>
                    <h3 className="feature-name">{t("features.f3.name")}</h3>
                    <p className="feature-desc">{t("features.f3.desc")}</p>
                </div>
                <div className="feature-card">
                    <div className="feature-number">04</div>
                    <h3 className="feature-name">{t("features.f4.name")}</h3>
                    <p className="feature-desc">{t("features.f4.desc")}</p>
                </div>
                <div className="feature-card">
                    <div className="feature-number">05</div>
                    <h3 className="feature-name">{t("features.f5.name")}</h3>
                    <p className="feature-desc">{t("features.f5.desc")}</p>
                </div>
                <div className="feature-card">
                    <div className="feature-number">06</div>
                    <h3 className="feature-name">{t("features.f6.name")}</h3>
                    <p className="feature-desc">{t("features.f6.desc")}</p>
                </div>
            </div>
        </section>
    );
}
