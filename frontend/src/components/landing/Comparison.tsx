"use client";

import { useLanguage } from "@/context/LanguageContext";

export default function Comparison() {
    const { t } = useLanguage();

    return (
        <section className="comparison" id="comparison">
            <div className="comparison-header reveal">
                <p className="section-label">{t("cmp.label")}</p>
                <h2 className="section-title">{t("cmp.title")}</h2>
                <p className="section-desc">{t("cmp.desc")}</p>
            </div>
            <div className="reveal">
                <table className="comparison-table">
                    <thead>
                        <tr>
                            <th style={{ width: "28%" }}>{t("cmp.col.capability")}</th>
                            <th style={{ width: "28%" }}>{t("cmp.col.fieldmind")}</th>
                            <th style={{ width: "22%" }}>{t("cmp.col.traditional")}</th>
                            <th style={{ width: "22%" }}>{t("cmp.col.single")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>{t("cmp.r1.cap")}</td>
                            <td>{t("cmp.r1.fm")}</td>
                            <td>{t("cmp.r1.tr")}</td>
                            <td>{t("cmp.r1.ss")}</td>
                        </tr>
                        <tr>
                            <td>{t("cmp.r2.cap")}</td>
                            <td>{t("cmp.r2.fm")}</td>
                            <td><span className="cross">--</span></td>
                            <td>{t("cmp.r2.ss")}</td>
                        </tr>
                        <tr>
                            <td>{t("cmp.r3.cap")}</td>
                            <td>{t("cmp.r3.fm")}</td>
                            <td><span className="cross">--</span></td>
                            <td>{t("cmp.r3.ss")}</td>
                        </tr>
                        <tr>
                            <td>{t("cmp.r4.cap")}</td>
                            <td>{t("cmp.r4.fm")}</td>
                            <td><span className="cross">--</span></td>
                            <td><span className="cross">--</span></td>
                        </tr>
                        <tr>
                            <td>{t("cmp.r5.cap")}</td>
                            <td>{t("cmp.r5.fm")}</td>
                            <td>{t("cmp.r5.tr")}</td>
                            <td>{t("cmp.r5.ss")}</td>
                        </tr>
                        <tr>
                            <td>{t("cmp.r6.cap")}</td>
                            <td>{t("cmp.r6.fm")}</td>
                            <td>{t("cmp.r6.tr")}</td>
                            <td>{t("cmp.r6.ss")}</td>
                        </tr>
                        <tr>
                            <td>{t("cmp.r7.cap")}</td>
                            <td>{t("cmp.r7.fm")}</td>
                            <td>{t("cmp.r7.tr")}</td>
                            <td>{t("cmp.r7.ss")}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>
    );
}
