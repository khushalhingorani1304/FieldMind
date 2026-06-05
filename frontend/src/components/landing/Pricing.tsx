"use client";

import Link from "next/link";
import { useLanguage } from "@/context/LanguageContext";

export default function Pricing() {
    const { t } = useLanguage();

    return (
        <section className="pricing" id="pricing">
            <div className="pricing-header reveal">
                <p className="section-label">{t("price.label")}</p>
                <h2 className="section-title">
                    {t("price.title1")}<br />{t("price.title2")}
                </h2>
                <p className="section-desc">{t("price.desc")}</p>
            </div>
            <div className="pricing-grid reveal">
                <div className="pricing-card">
                    <p className="pricing-tier">{t("price.free.tier")}</p>
                    <p className="pricing-price">{t("price.free.price")}</p>
                    <p className="pricing-desc">{t("price.free.desc")}</p>
                    <ul className="pricing-features">
                        <li>{t("price.free.f1")}</li>
                        <li>{t("price.free.f2")}</li>
                        <li>{t("price.free.f3")}</li>
                        <li>{t("price.free.f4")}</li>
                        <li>{t("price.free.f5")}</li>
                    </ul>
                    <Link href="/auth/signup" className="pricing-btn-free">{t("price.free.cta")}</Link>
                </div>
                <div className="pricing-card pro">
                    <p className="pricing-tier">{t("price.pro.tier")}</p>
                    <p className="pricing-price">{t("price.pro.price")}</p>
                    <p className="pricing-desc">{t("price.pro.desc")}</p>
                    <ul className="pricing-features">
                        <li>{t("price.pro.f1")}</li>
                        <li>{t("price.pro.f2")}</li>
                        <li>{t("price.pro.f3")}</li>
                        <li>{t("price.pro.f4")}</li>
                        <li>{t("price.pro.f5")}</li>
                        <li>{t("price.pro.f6")}</li>
                        <li>{t("price.pro.f7")}</li>
                        <li>{t("price.pro.f8")}</li>
                    </ul>
                    <Link href="/auth/signup" className="pricing-btn-pro">{t("price.pro.cta")}</Link>
                </div>
            </div>
        </section>
    );
}
