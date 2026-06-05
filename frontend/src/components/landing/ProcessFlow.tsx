"use client";

import React, { useRef, useState, useEffect } from "react";
import { motion, useSpring, useMotionValue } from "framer-motion";
import { useLanguage } from "@/context/LanguageContext";

const STEP_IDS = [1, 2, 3, 4, 5, 6];

export default function ProcessFlow() {
    const { t } = useLanguage();
    const containerRef = useRef<HTMLDivElement>(null);

    const STEPS = STEP_IDS.map((id) => ({
        id,
        title: t(`step.${id}.title`),
        desc: t(`step.${id}.desc`),
    }));

    // Track magnetic offsets for each step
    const offsets = STEP_IDS.map(() => ({
        x: useMotionValue(0),
        y: useMotionValue(0),
    }));

    // Spring config for smooth "loose chain" motion
    const springConfig = { damping: 20, stiffness: 100, mass: 0.2 };
    const springs = offsets.map(o => ({
        x: useSpring(o.x, springConfig),
        y: useSpring(o.y, springConfig),
    }));

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!containerRef.current) return;

            const { clientX, clientY } = e;
            const markers = containerRef.current.querySelectorAll('.step-marker');

            markers.forEach((marker, i) => {
                const rect = marker.getBoundingClientRect();
                const centerX = rect.left + rect.width / 2;
                const centerY = rect.top + rect.height / 2;

                const distX = clientX - centerX;
                const distY = clientY - centerY;
                const distance = Math.sqrt(distX * distX + distY * distY);
                const range = 250;
                const strength = 0.45;

                if (distance < range) {
                    const influence = Math.pow(1 - distance / range, 2);
                    offsets[i].x.set(distX * strength * influence);
                    offsets[i].y.set(distY * strength * influence);
                } else {
                    offsets[i].x.set(0);
                    offsets[i].y.set(0);
                }
            });
        };

        window.addEventListener("mousemove", handleMouseMove);
        return () => window.removeEventListener("mousemove", handleMouseMove);
    }, []);

    // Generate the SVG path data for the "loose chain"
    const [pathData, setPathData] = useState("");

    useEffect(() => {
        const updatePath = () => {
            if (!containerRef.current) return;
            const markers = containerRef.current.querySelectorAll('.step-marker');
            const containerRect = containerRef.current.getBoundingClientRect();

            let d = "";
            markers.forEach((marker, i) => {
                const rect = marker.getBoundingClientRect();
                const x = rect.left - containerRect.left + rect.width / 2;
                const y = rect.top - containerRect.top + rect.height / 2;

                if (i === 0) {
                    d += `M ${x} ${y}`;
                } else {
                    const prevRect = markers[i - 1].getBoundingClientRect();
                    const prevX = prevRect.left - containerRect.left + prevRect.width / 2;
                    const prevY = prevRect.top - containerRect.top + prevRect.height / 2;

                    const cpX1 = prevX + (x - prevX) * 0.33;
                    const cpX2 = prevX + (x - prevX) * 0.66;
                    const sag = 5;

                    d += ` C ${cpX1} ${prevY + sag}, ${cpX2} ${y + sag}, ${x} ${y}`;
                }
            });
            setPathData(d);
        };

        let frame: number;
        const loop = () => {
            updatePath();
            frame = requestAnimationFrame(loop);
        };
        frame = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(frame);
    }, []);

    return (
        <div className="steps-track reveal" ref={containerRef}>
            {/* Dynamic SVG Chain */}
            <svg
                className="process-chain-svg"
                style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    height: "100%",
                    pointerEvents: "none",
                    zIndex: 0
                }}
            >
                <motion.path
                    d={pathData}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.15)"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                />
            </svg>

            {STEPS.map((step, i) => (
                <div key={step.id} className="step">
                    <motion.div style={{ x: springs[i].x, y: springs[i].y }}>
                        <div className="step-marker">{step.id}</div>
                        <h3 className="step-title">{step.title}</h3>
                        <p className="step-desc">{step.desc}</p>
                    </motion.div>
                </div>
            ))}
        </div>
    );
}
