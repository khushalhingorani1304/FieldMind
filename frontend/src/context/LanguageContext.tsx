"use client";

import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { translations, type Lang } from "@/lib/translations";

interface LanguageContextValue {
    lang: Lang;
    setLang: (l: Lang) => void;
    t: (key: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
    lang: "en",
    setLang: () => {},
    t: (key) => translations[key]?.en ?? key,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
    const [lang, setLangState] = useState<Lang>("en");

    // Restore from localStorage on mount
    useEffect(() => {
        try {
            const stored = localStorage.getItem("fieldmind_lang") as Lang | null;
            if (stored === "en" || stored === "hi") setLangState(stored);
        } catch {}
    }, []);

    const setLang = useCallback((l: Lang) => {
        setLangState(l);
        try { localStorage.setItem("fieldmind_lang", l); } catch {}
    }, []);

    const t = useCallback(
        (key: string) => translations[key]?.[lang] ?? translations[key]?.en ?? key,
        [lang]
    );

    return (
        <LanguageContext.Provider value={{ lang, setLang, t }}>
            {children}
        </LanguageContext.Provider>
    );
}

export function useLanguage() {
    return useContext(LanguageContext);
}
