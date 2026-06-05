"use client";

import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";

// Fix Leaflet's broken webpack icon resolution
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
    iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
    iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
    shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

// ── Types ─────────────────────────────────────────────────────────────────────

export interface FieldMapProps {
    lat: number | null;
    lon: number | null;
    onMapClick: (lat: number, lon: number) => void;
    onPolygonChange: (polygon: [number, number][] | null, areaHa: number | null) => void;
}

type Layer = "street" | "satellite" | "terrain";

const TILES: Record<Layer, { url: string; attribution: string }> = {
    street: {
        url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        attribution: '© <a href="https://openstreetmap.org">OpenStreetMap</a> contributors',
    },
    satellite: {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        attribution: "Tiles © Esri",
    },
    terrain: {
        url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
        attribution: '© <a href="https://opentopomap.org">OpenTopoMap</a>',
    },
};

// ── Polygon area (spherical excess, returns hectares) ─────────────────────────

function polygonAreaHa(latlngs: L.LatLng[]): number {
    const R = 6371000;
    let area = 0;
    const n = latlngs.length;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const lat1 = (latlngs[i].lat * Math.PI) / 180;
        const lat2 = (latlngs[j].lat * Math.PI) / 180;
        const dLon = ((latlngs[j].lng - latlngs[i].lng) * Math.PI) / 180;
        area += dLon * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    return (Math.abs(area) * R * R) / 2 / 10000;
}

// ── Click handler inner component ────────────────────────────────────────────

function ClickHandler({ onMapClick }: { onMapClick: (lat: number, lon: number) => void }) {
    useMapEvents({
        click(e) {
            onMapClick(e.latlng.lat, e.latlng.lng);
        },
    });
    return null;
}

// ── Draw control inner component ──────────────────────────────────────────────

function DrawControl({ onPolygonChange }: { onPolygonChange: (polygon: [number, number][] | null, areaHa: number | null) => void }) {
    const map = useMap();
    const drawnRef = useRef<L.FeatureGroup | null>(null);

    useEffect(() => {
        // Dynamically require leaflet-draw to avoid SSR issues
        require("leaflet-draw");

        const drawnItems = new L.FeatureGroup();
        drawnRef.current = drawnItems;
        map.addLayer(drawnItems);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const DrawControl = (L.Control as any).Draw;
        const drawControl = new DrawControl({
            position: "topright",
            draw: {
                polygon: {
                    allowIntersection: false,
                    showArea: true,
                    shapeOptions: { color: "#10b981", fillOpacity: 0.15, weight: 2 },
                },
                rectangle: false,
                circle: false,
                marker: false,
                polyline: false,
                circlemarker: false,
            },
            edit: { featureGroup: drawnItems },
        });
        map.addControl(drawControl);

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const onCreated = (e: any) => {
            drawnItems.clearLayers();
            drawnItems.addLayer(e.layer);
            const latlngs: L.LatLng[] = e.layer.getLatLngs()[0];
            const areaHa = polygonAreaHa(latlngs);
            const polygon = latlngs.map((ll: L.LatLng) => [ll.lat, ll.lng] as [number, number]);
            onPolygonChange(polygon, areaHa);
        };

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const onDeleted = () => {
            onPolygonChange(null, null);
        };

        map.on(L.Draw.Event.CREATED, onCreated);
        map.on(L.Draw.Event.DELETED, onDeleted);

        return () => {
            map.off(L.Draw.Event.CREATED, onCreated);
            map.off(L.Draw.Event.DELETED, onDeleted);
            map.removeControl(drawControl);
            map.removeLayer(drawnItems);
        };
    }, [map, onPolygonChange]);

    return null;
}

// ── Layer switcher overlay ────────────────────────────────────────────────────

function LayerSwitcher({ active, onChange }: { active: Layer; onChange: (l: Layer) => void }) {
    const labels: { key: Layer; label: string }[] = [
        { key: "street", label: "Street" },
        { key: "satellite", label: "Satellite" },
        { key: "terrain", label: "Terrain" },
    ];
    return (
        <div style={{
            position: "absolute", top: 56, right: 10, zIndex: 1000,
            background: "rgba(10,35,25,0.92)", backdropFilter: "blur(8px)",
            border: "1px solid rgba(255,255,255,0.12)",
            borderRadius: "8px", padding: "4px", display: "flex", flexDirection: "column", gap: "2px",
        }}>
            {labels.map(({ key, label }) => (
                <button
                    key={key}
                    onClick={() => onChange(key)}
                    style={{
                        padding: "5px 12px", borderRadius: "6px", border: "none",
                        cursor: "pointer", fontSize: "0.75rem", fontWeight: 600,
                        fontFamily: "var(--sans)", textAlign: "left",
                        background: active === key ? "rgba(16,185,129,0.2)" : "transparent",
                        color: active === key ? "#10b981" : "rgba(255,255,255,0.5)",
                        transition: "all 0.1s",
                    }}
                >
                    {active === key ? "● " : "○ "}{label}
                </button>
            ))}
        </div>
    );
}

// ── Main export ───────────────────────────────────────────────────────────────

export default function FieldMap({ lat, lon, onMapClick, onPolygonChange }: FieldMapProps) {
    const [activeLayer, setActiveLayer] = useState<Layer>("street");
    const [areaHa, setAreaHa] = useState<number | null>(null);

    const center: [number, number] = lat && lon ? [lat, lon] : [20.5937, 78.9629]; // India center
    const zoom = lat && lon ? 14 : 5;

    const handlePolygon = (polygon: [number, number][] | null, ha: number | null) => {
        setAreaHa(ha);
        onPolygonChange(polygon, ha);
    };

    return (
        <div style={{ position: "relative", width: "100%", height: "100%" }}>
            <MapContainer
                center={center}
                zoom={zoom}
                style={{ width: "100%", height: "100%" }}
                zoomControl={true}
            >
                <TileLayer
                    key={activeLayer}
                    url={TILES[activeLayer].url}
                    attribution={TILES[activeLayer].attribution}
                    maxZoom={19}
                />
                {lat !== null && lon !== null && (
                    <Marker position={[lat, lon]}>
                        <Popup>
                            <span style={{ fontFamily: "var(--sans)", fontSize: "0.8rem" }}>
                                {lat.toFixed(6)}°N, {lon.toFixed(6)}°E
                            </span>
                        </Popup>
                    </Marker>
                )}
                <ClickHandler onMapClick={onMapClick} />
                <DrawControl onPolygonChange={handlePolygon} />
            </MapContainer>

            {/* Layer switcher */}
            <LayerSwitcher active={activeLayer} onChange={setActiveLayer} />

            {/* Coordinate overlay */}
            {lat !== null && lon !== null && (
                <div style={{
                    position: "absolute", bottom: 32, left: 10, zIndex: 1000,
                    background: "rgba(10,35,25,0.92)", backdropFilter: "blur(8px)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "8px", padding: "6px 12px",
                    fontSize: "0.78rem", color: "#FEFDFB", fontFamily: "var(--sans)",
                    display: "flex", flexDirection: "column", gap: "2px",
                }}>
                    <span>📍 {lat.toFixed(4)}°N, {lon.toFixed(4)}°E</span>
                    {areaHa !== null && (
                        <span style={{ color: "#10b981" }}>
                            ⬡ {areaHa.toFixed(2)} ha ({(areaHa * 2.471).toFixed(2)} acres)
                        </span>
                    )}
                </div>
            )}

            {/* Hint overlay (no pin yet) */}
            {lat === null && (
                <div style={{
                    position: "absolute", bottom: 32, left: 10, zIndex: 1000,
                    background: "rgba(10,35,25,0.85)", backdropFilter: "blur(8px)",
                    border: "1px solid rgba(255,255,255,0.1)",
                    borderRadius: "8px", padding: "6px 12px",
                    fontSize: "0.75rem", color: "rgba(255,255,255,0.5)",
                    fontFamily: "var(--sans)",
                }}>
                    Click on the map to pin your field location
                </div>
            )}
        </div>
    );
}
