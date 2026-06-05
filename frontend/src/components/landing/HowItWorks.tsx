"use client";

import ProcessFlow from "./ProcessFlow";
import { useLanguage } from "@/context/LanguageContext";

export default function HowItWorks() {
    const { t } = useLanguage();

    return (
        <section className="how-it-works" id="how-it-works">
            <div className="how-it-works-header reveal">
                <p className="section-label" style={{ color: "var(--amber)" }}>{t("how.label")}</p>
                <h2 className="section-title">
                    {t("how.title1")}<br />{t("how.title2")}
                </h2>
                <p className="section-desc">{t("how.desc")}</p>
            </div>
            <ProcessFlow />
        </section>
    );
}
