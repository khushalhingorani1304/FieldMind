"use client";

import { useEffect, useRef } from "react";

interface Dot {
    x: number;
    y: number;
    baseAlpha: number;
    phase: number;
    speed: number;
    hue: number;
}

export default function HeroCanvas() {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        let dots: Dot[] = [];
        let animId: number;
        let time = 0;
        let mouseX = -1000;
        let mouseY = -1000;

        function resize() {
            if (!canvas || !ctx) return;
            const w = canvas.offsetWidth;
            const h = canvas.offsetHeight;
            canvas.width = w * window.devicePixelRatio;
            canvas.height = h * window.devicePixelRatio;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
            initDots(w, h);
        }

        function initDots(w: number, h: number) {
            dots = [];
            const spacing = 40;
            const cols = Math.ceil(w / spacing);
            const rows = Math.ceil(h / spacing);
            for (let i = 0; i < cols; i++) {
                for (let j = 0; j < rows; j++) {
                    dots.push({
                        x: i * spacing + spacing / 2,
                        y: j * spacing + spacing / 2,
                        baseAlpha: Math.random() * 0.2 + 0.3, // Brighter glow when focused
                        phase: Math.random() * Math.PI * 2,
                        speed: Math.random() * 0.005 + 0.002,
                        hue: Math.random() > 0.7 ? 45 : 150,
                    });
                }
            }
        }

        function draw() {
            if (!canvas || !ctx) return;
            const w = canvas.offsetWidth;
            const h = canvas.offsetHeight;
            ctx.clearRect(0, 0, w, h);
            time++;

            const maxDistance = 300; // Increased interaction radius

            for (const dot of dots) {
                const dx = dot.x - mouseX;
                const dy = dot.y - mouseY;
                const distance = Math.sqrt(dx * dx + dy * dy);

                let proximity = 0;
                if (distance < maxDistance) {
                    proximity = 1 - (distance / maxDistance);
                    // Single power of 1.5 for a smoother, more gradual fade than power of 2
                    proximity = Math.pow(proximity, 1.5);
                }

                if (proximity > 0) {
                    const pulse = Math.sin(time * dot.speed + dot.phase) * 0.5 + 0.5;
                    const alpha = dot.baseAlpha * proximity * (0.6 + pulse * 0.4);
                    // Larger radius scaling for a more pronounced effect
                    const radius = (1.5 + pulse * 1.5) * (0.4 + proximity * 0.6);

                    if (dot.hue === 45) {
                        ctx.fillStyle = `rgba(212, 168, 83, ${alpha})`;
                        ctx.shadowColor = `rgba(212, 168, 83, ${alpha})`;
                    } else {
                        ctx.fillStyle = `rgba(74, 222, 128, ${alpha})`;
                        ctx.shadowColor = `rgba(74, 222, 128, ${alpha})`;
                    }

                    // Stronger shadow blur for "smoother" fuzzy glow
                    ctx.shadowBlur = radius * 8 * proximity;
                    ctx.beginPath();
                    ctx.arc(dot.x, dot.y, radius, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.shadowBlur = 0;
                }
            }
            animId = requestAnimationFrame(draw);
        }

        const handleMouseMove = (e: MouseEvent) => {
            const rect = canvas.getBoundingClientRect();
            mouseX = e.clientX - rect.left;
            mouseY = e.clientY - rect.top;
        };

        const handleMouseLeave = () => {
            mouseX = -1000;
            mouseY = -1000;
        };

        resize();
        draw();

        window.addEventListener("resize", resize);
        window.addEventListener("mousemove", handleMouseMove);
        window.addEventListener("mouseleave", handleMouseLeave);

        return () => {
            window.removeEventListener("resize", resize);
            window.removeEventListener("mousemove", handleMouseMove);
            window.removeEventListener("mouseleave", handleMouseLeave);
            cancelAnimationFrame(animId);
        };
    }, []);

    return <canvas ref={canvasRef} id="heroCanvas" style={{ width: '100%', height: '100%', pointerEvents: 'none' }} />;
}
