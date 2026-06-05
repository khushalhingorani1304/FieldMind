"use client";

import { motion, useInView, useSpring, useTransform } from "framer-motion";
import { useEffect, useRef } from "react";
import HeroCanvas from "./HeroCanvas";
import Link from "next/link";
import { useLanguage } from "@/context/LanguageContext";

function AnimatedNumber({ value, suffixContent, prefixContent, decimals = 0 }: { value: number; suffixContent?: string; prefixContent?: string; decimals?: number }) {
    const ref = useRef(null);
    const isInView = useInView(ref, { once: false, margin: "-50px" });

    const spring = useSpring(0, {
        mass: 1,
        stiffness: 100,
        damping: 30,
    });

    const display = useTransform(spring, (current) =>
        current.toLocaleString('en-IN', {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
        })
    );

    useEffect(() => {
        if (isInView) {
            spring.set(value);
        } else {
            spring.set(0);
        }
    }, [isInView, value, spring]);

    return (
        <span ref={ref}>
            {prefixContent}
            <motion.span>{display}</motion.span>
            {suffixContent}
        </span>
    );
}

export default function Hero() {
    const { t } = useLanguage();

    return (
        <section className="hero">
            <div className="hero-grid-bg">
                <HeroCanvas />
            </div>
            <div className="hero-content">
                <p className="hero-eyebrow">{t("hero.eyebrow")}</p>
                <h1>
                    {t("hero.titleMain")} <em>{t("hero.titleEm")}</em>
                </h1>
                <p className="hero-sub">{t("hero.sub")}</p>
                <div className="hero-actions">
                    <Link href="/auth/signup" className="btn-primary">
                        {t("hero.analyzeCta")}
                        <svg viewBox="0 0 16 16" fill="none">
                            <path d="M3 8h10m0 0L9 4m4 4L9 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </Link>
                    <Link href="/auth/signup" className="btn-secondary">{t("hero.watchDemo")}</Link>
                </div>
            </div>
            <div className="hero-stats">
                <div className="hero-stat">
                    <div className="hero-stat-value"><AnimatedNumber value={140} suffixContent="M+" /></div>
                    <div className="hero-stat-label">{t("hero.statFarmPlots")}</div>
                </div>
                <div className="hero-stat">
                    <div className="hero-stat-value"><AnimatedNumber value={5} /></div>
                    <div className="hero-stat-label">{t("hero.statDataSources")}</div>
                </div>
                <div className="hero-stat">
                    <div className="hero-stat-value"><AnimatedNumber value={8} /></div>
                    <div className="hero-stat-label">{t("hero.statSpectral")}</div>
                </div>
                <div className="hero-stat">
                    <div className="hero-stat-value"><AnimatedNumber value={90} suffixContent="s" /></div>
                    <div className="hero-stat-label">{t("hero.statAnalysis")}</div>
                </div>
                <div className="hero-stat">
                    <div className="hero-stat-value"><AnimatedNumber value={0.001} prefixContent="₹" decimals={3} /></div>
                    <div className="hero-stat-label">{t("hero.statCert")}</div>
                </div>
            </div>
        </section>
    );
}
