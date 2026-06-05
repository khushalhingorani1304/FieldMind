"use client";

import React, { useRef, useEffect } from "react";
import { motion, useSpring, useMotionValue } from "framer-motion";

interface MagneticProps {
    children: React.ReactElement;
    strength?: number;
    range?: number; // Distance in pixels to start the pull
}

export default function Magnetic({
    children,
    strength = 0.4,
    range = 250
}: MagneticProps) {
    const ref = useRef<HTMLDivElement>(null);

    const x = useMotionValue(0);
    const y = useMotionValue(0);

    const springConfig = { damping: 20, stiffness: 150, mass: 0.1 };
    const springX = useSpring(x, springConfig);
    const springY = useSpring(y, springConfig);

    useEffect(() => {
        const handleGlobalMouseMove = (e: MouseEvent) => {
            if (!ref.current) return;

            const { clientX, clientY } = e;
            const rect = ref.current.getBoundingClientRect();

            const centerX = rect.left + rect.width / 2;
            const centerY = rect.top + rect.height / 2;

            const distanceX = clientX - centerX;
            const distanceY = clientY - centerY;

            // Calculate total distance using Pythagorean theorem
            const distance = Math.sqrt(distanceX * distanceX + distanceY * distanceY);

            if (distance < range) {
                // Calculate influence (1 at center, 0 at range limit)
                const influence = 1 - (distance / range);
                // Exponential falloff for "premium" feel (smooth entry/exit)
                const smoothedInfluence = Math.pow(influence, 2);

                x.set(distanceX * strength * smoothedInfluence);
                y.set(distanceY * strength * smoothedInfluence);
            } else {
                x.set(0);
                y.set(0);
            }
        };

        window.addEventListener("mousemove", handleGlobalMouseMove);
        return () => window.removeEventListener("mousemove", handleGlobalMouseMove);
    }, [strength, range, x, y]);

    return (
        <motion.div
            ref={ref}
            style={{ x: springX, y: springY }}
        >
            {children}
        </motion.div>
    );
}
