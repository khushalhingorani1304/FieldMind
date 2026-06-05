"use client";

import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polygon, ImageOverlay, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix default icons
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
    iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
    iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
    shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

// ── Types ─────────────────────────────────────────────────────────────────────

export interface StressEvent {
    type: string;
    severity: "low" | "moderate" | "high" | "critical";
    affected_quadrant: string;
    evidence: string;
    recommendation: string;
    urgency: string;
}

export interface HeatmapTile {
    date: string;
    tile: string; // base64 PNG
}

export interface AnalysisMapProps {
    lat: number;
    lon: number;
    polygon: [number, number][][] | null;
    heatmapTiles: HeatmapTile[];
    stressEvents: StressEvent[];
    healthScore: number;
    activeTileIndex: number; // controlled externally by timelapse player
    activeLayer: string;
}

// ── Severity colours ──────────────────────────────────────────────────────────

const SEVERITY_COLOR: Record<string, string> = {
    critical: "#ef4444",
    high: "#f97316",
    moderate: "#D4A853",
    low: "#10b981",
};

// ── Health score → colour ─────────────────────────────────────────────────────

function scoreColor(score: number): string {
    if (score >= 80) return "#10b981";
    if (score >= 60) return "#D4A853";
    if (score >= 40) return "#f97316";
    return "#ef4444";
}

// ── Compute bounds from polygon or center buffer ──────────────────────────────

function computeBounds(
    lat: number,
    lon: number,
    polygon: [number, number][][] | null,
): [[number, number], [number, number]] {
    if (polygon && polygon[0]?.length) {
        const ring = polygon[0];
        const lats = ring.map(p => p[0]);
        const lons = ring.map(p => p[1]);
        return [
            [Math.min(...lats), Math.min(...lons)],
            [Math.max(...lats), Math.max(...lons)],
        ];
    }
    const buf = 0.006;
    return [[lat - buf, lon - buf], [lat + buf, lon + buf]];
}

// ── Quadrant badge icon ───────────────────────────────────────────────────────

function makeQuadrantIcon(label: string, score: number) {
    const color = scoreColor(score);
    const html = `
        <div style="
            background: rgba(10,35,25,0.92);
            border: 1.5px solid ${color};
            border-radius: 8px;
            padding: 4px 8px;
            font-family: var(--sans);
            font-size: 11px;
            font-weight: 700;
            color: ${color};
            white-space: nowrap;
            box-shadow: 0 2px 8px rgba(0,0,0,0.4);
        ">${label} ${score}</div>`;
    return L.divIcon({ html, className: "", iconAnchor: [0, 0] });
}

// ── Stress marker icon ────────────────────────────────────────────────────────

function makeStressIcon(severity: string) {
    const color = SEVERITY_COLOR[severity] || "#D4A853";
    const html = `
        <div style="
            width: 14px; height: 14px; border-radius: 50%;
            background: ${color};
            border: 2px solid rgba(255,255,255,0.6);
            box-shadow: 0 0 0 4px ${color}33, 0 0 8px ${color}66;
        "></div>`;
    return L.divIcon({ html, className: "", iconAnchor: [7, 7] });
}

// ── FlyTo controller ──────────────────────────────────────────────────────────

function FlyTo({ lat, lon }: { lat: number; lon: number }) {
    const map = useMap();
    useEffect(() => {
        map.flyTo([lat, lon], 14, { duration: 1.2 });
    }, [lat, lon, map]);
    return null;
}

// ── Main component ────────────────────────────────────────────────────────────

export default function AnalysisMap({
    lat, lon, polygon, heatmapTiles, stressEvents, healthScore, activeTileIndex, activeLayer,
}: AnalysisMapProps) {
    const bounds = computeBounds(lat, lon, polygon);
    const activeTile = heatmapTiles[activeTileIndex] ?? null;
    const hasHeatmap = activeTile !== null && activeLayer === "ndvi";

    // Quadrant offsets (NW, NE, SW, SE)
    const buf = 0.003;
    const quadrants = [
        { label: "NW", dlat: buf, dlon: -buf },
        { label: "NE", dlat: buf, dlon: buf },
        { label: "SW", dlat: -buf, dlon: -buf },
        { label: "SE", dlat: -buf, dlon: buf },
    ];

    // Per-quadrant score approximation: field-wide events reduce all equally
    const fieldWideStress = stressEvents.filter(e => e.affected_quadrant === "field-wide").length;
    const baseQuadrantScore = Math.max(0, healthScore - fieldWideStress * 3);

    // Stress events with specific quadrant
    const locatedStress = stressEvents.filter(
        e => e.affected_quadrant && e.affected_quadrant !== "field-wide"
    );

    // Field-wide stress markers at center
    const fieldwideStress = stressEvents.filter(e => e.affected_quadrant === "field-wide");

    return (
        <MapContainer
            center={[lat, lon]}
            zoom={14}
            style={{ width: "100%", height: "100%" }}
            zoomControl={true}
        >
            <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='© <a href="https://openstreetmap.org">OpenStreetMap</a>'
                maxZoom={19}
            />

            {/* NDVI heatmap tile overlay */}
            {hasHeatmap && (
                <ImageOverlay
                    url={`data:image/png;base64,${activeTile.tile}`}
                    bounds={bounds}
                    opacity={0.65}
                    zIndex={10}
                />
            )}

            {/* No overlay banner for non-NDVI layers */}
            {activeLayer !== "ndvi" && (
                <></>
            )}

            {/* Field boundary polygon */}
            {polygon && polygon[0]?.length > 0 && (
                <Polygon
                    positions={polygon[0].map(([la, lo]) => [la, lo] as [number, number])}
                    pathOptions={{
                        color: "#10b981",
                        fillColor: "rgba(16,185,129,0.08)",
                        weight: 2.5,
                        fillOpacity: 0.15,
                        dashArray: "6 4",
                    }}
                />
            )}

            {/* Center field marker */}
            <Marker position={[lat, lon]}>
                <Popup>
                    <div style={{ fontFamily: "var(--sans)", fontSize: "0.8rem" }}>
                        <strong>Field Centre</strong><br />
                        {lat.toFixed(4)}°N, {lon.toFixed(4)}°E<br />
                        Health: <span style={{ color: scoreColor(healthScore), fontWeight: 700 }}>{healthScore}/100</span>
                    </div>
                </Popup>
            </Marker>

            {/* Quadrant health badges */}
            {quadrants.map(({ label, dlat, dlon }) => (
                <Marker
                    key={label}
                    position={[lat + dlat, lon + dlon]}
                    icon={makeQuadrantIcon(label, baseQuadrantScore)}
                >
                    <Popup>
                        <div style={{ fontFamily: "var(--sans)", fontSize: "0.8rem" }}>
                            <strong>{label} Quadrant</strong><br />
                            Estimated health: {baseQuadrantScore}/100
                        </div>
                    </Popup>
                </Marker>
            ))}

            {/* Field-wide stress markers */}
            {fieldwideStress.map((evt, i) => (
                <Marker
                    key={`fw-${i}`}
                    position={[lat + (i * 0.0005), lon + (i * 0.0005)]}
                    icon={makeStressIcon(evt.severity)}
                >
                    <Popup>
                        <div style={{ fontFamily: "var(--sans)", fontSize: "0.8rem", maxWidth: "200px" }}>
                            <div style={{ fontWeight: 700, color: SEVERITY_COLOR[evt.severity], marginBottom: "4px", textTransform: "capitalize" }}>
                                {evt.severity} — {evt.type.replace(/_/g, " ")}
                            </div>
                            <div style={{ marginBottom: "4px", color: "#555" }}>{evt.evidence}</div>
                            <div style={{ color: "#10b981" }}>{evt.recommendation}</div>
                        </div>
                    </Popup>
                </Marker>
            ))}

            {/* Located stress markers */}
            {locatedStress.map((evt, i) => (
                <Marker
                    key={`loc-${i}`}
                    position={[lat - 0.002, lon + (i * 0.003 - 0.003)]}
                    icon={makeStressIcon(evt.severity)}
                >
                    <Popup>
                        <div style={{ fontFamily: "var(--sans)", fontSize: "0.8rem", maxWidth: "200px" }}>
                            <div style={{ fontWeight: 700, color: SEVERITY_COLOR[evt.severity], marginBottom: "4px", textTransform: "capitalize" }}>
                                {evt.severity} — {evt.type.replace(/_/g, " ")}
                            </div>
                            <div style={{ marginBottom: "4px", color: "#555" }}>{evt.evidence}</div>
                            <div style={{ color: "#10b981" }}>{evt.recommendation}</div>
                        </div>
                    </Popup>
                </Marker>
            ))}

            <FlyTo lat={lat} lon={lon} />
        </MapContainer>
    );
}
