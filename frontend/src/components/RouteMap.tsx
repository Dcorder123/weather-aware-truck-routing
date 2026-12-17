import { useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { HeatmapFrame, RiskLevel, RouteOptionSummary } from "../types/routing";

type GeoJsonData = Parameters<maplibregl.GeoJSONSource["setData"]>[0];

interface RouteMapProps {
  routes: RouteOptionSummary[];
  selectedRouteId: string | null;
  heatmapFrames: HeatmapFrame[];
  forecastHour: number;
  showHeatmap: boolean;
  onSelectRoute: (routeId: string) => void;
}

const RISK_COLORS: Record<RiskLevel, string> = {
  Low: "#22c55e",
  Moderate: "#eab308",
  High: "#f97316",
  Severe: "#ef4444",
  "No Travel": "#d946ef",
};

const BASE_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    "carto-dark": {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap &copy; CARTO",
    },
  },
  layers: [{ id: "carto-dark-layer", type: "raster", source: "carto-dark" }],
};

const EMPTY_COLLECTION: GeoJsonData = { type: "FeatureCollection", features: [] };

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function RouteMap({
  routes,
  selectedRouteId,
  heatmapFrames,
  forecastHour,
  showHeatmap,
  onSelectRoute,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const loadedRef = useRef(false);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const onSelectRouteRef = useRef(onSelectRoute);
  onSelectRouteRef.current = onSelectRoute;

  // Precompute all 0-48h heatmap GeoJSON frames in memory for 60 FPS scrubbing.
  const precomputedHeatmapFrames = useMemo<GeoJsonData[]>(() => {
    return heatmapFrames.map((frame) => ({
      type: "FeatureCollection",
      features: frame.points.map((pt) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [pt.lon, pt.lat] },
        properties: {
          risk_score: pt.risk_score,
          wind_mph: pt.wind_mph,
          rain_in_hr: pt.rain_in_hr,
          snow_in_hr: pt.snow_in_hr,
        },
      })),
    }));
  }, [heatmapFrames]);

  const routesGeoJson = useMemo<GeoJsonData>(() => {
    return {
      type: "FeatureCollection",
      features: routes.map((route) => ({
        type: "Feature",
        geometry: { type: "LineString", coordinates: route.geometry },
        properties: {
          route_id: route.route_id,
          recommended: route.recommended,
          selected: route.route_id === selectedRouteId,
          has_no_travel: route.has_no_travel,
        },
      })),
    };
  }, [routes, selectedRouteId]);

  const checkpointsGeoJson = useMemo<GeoJsonData>(() => {
    const active = routes.find((r) => r.route_id === selectedRouteId) ?? routes[0];
    if (!active) return EMPTY_COLLECTION;

    return {
      type: "FeatureCollection",
      features: active.checkpoints.map((cp) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [cp.lon, cp.lat] },
        properties: {
          mile_marker: cp.mile_marker,
          eta: cp.eta,
          wind_mph: cp.wind_mph,
          rain_in_hr: cp.rain_in_hr,
          snow_in_hr: cp.snow_in_hr,
          overall_risk: cp.overall_risk,
          color: RISK_COLORS[cp.overall_risk],
          load_escalated: cp.load_escalated,
        },
      })),
    };
  }, [routes, selectedRouteId]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASE_STYLE,
      center: [-95.7, 38.5],
      zoom: 3.6,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    map.on("load", () => {
      loadedRef.current = true;
      map.addSource("heatmap-source", { type: "geojson", data: EMPTY_COLLECTION });
      map.addSource("routes-source", { type: "geojson", data: EMPTY_COLLECTION });
      map.addSource("checkpoints-source", { type: "geojson", data: EMPTY_COLLECTION });

      map.addLayer({
        id: "weather-heatmap",
        type: "heatmap",
        source: "heatmap-source",
        paint: {
          "heatmap-weight": ["interpolate", ["linear"], ["get", "risk_score"], 1, 0.2, 5, 1.0],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 2, 0.9, 8, 1.8],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 2, 26, 8, 52],
          "heatmap-opacity": 0.72,
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(34, 197, 94, 0)",
            0.2,
            "rgba(34, 197, 94, 0.55)",
            0.45,
            "rgba(234, 179, 8, 0.7)",
            0.65,
            "rgba(249, 115, 22, 0.82)",
            0.85,
            "rgba(239, 68, 68, 0.9)",
            1,
            "rgba(217, 70, 239, 0.95)",
          ],
        },
      });

      map.addLayer({
        id: "routes-casing",
        type: "line",
        source: "routes-source",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#020617",
          "line-width": ["case", ["get", "selected"], 8, 5],
          "line-opacity": ["case", ["get", "selected"], 0.85, 0.45],
        },
      });

      map.addLayer({
        id: "routes-line",
        type: "line",
        source: "routes-source",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": [
            "case",
            ["get", "has_no_travel"],
            "#d946ef",
            ["get", "recommended"],
            "#38bdf8",
            "#94a3b8",
          ],
          "line-width": ["case", ["get", "selected"], 5, 2.5],
          "line-opacity": ["case", ["get", "selected"], 1.0, 0.55],
        },
      });

      map.addLayer({
        id: "checkpoints-circle",
        type: "circle",
        source: "checkpoints-source",
        paint: {
          "circle-radius": 6,
          "circle-color": ["get", "color"],
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#020617",
        },
      });

      map.on("click", "routes-line", (e: maplibregl.MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties?.route_id as string | undefined;
        if (id) onSelectRouteRef.current(id);
      });

      map.on("click", "checkpoints-circle", (e: maplibregl.MapLayerMouseEvent) => {
        const feat = e.features?.[0];
        if (!feat || feat.geometry.type !== "Point") return;
        const props = feat.properties ?? {};
        const coords = feat.geometry.coordinates as [number, number];
        const etaDate = props.eta ? new Date(String(props.eta)) : null;
        const etaLabel = etaDate
          ? etaDate.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })
          : "N/A";
        const loadBadge = props.load_escalated
          ? `<div style="color:#fbbf24;font-weight:600;margin-top:2px;">Load weight escalated risk</div>`
          : "";

        popupRef.current?.remove();
        popupRef.current = new maplibregl.Popup({ offset: 10 })
          .setLngLat(coords)
          .setHTML(
            `<div style="color:#0f172a;font-size:12px;line-height:1.45;min-width:170px;">
              <div style="font-weight:700;">Mile ${escapeHtml(String(props.mile_marker ?? 0))} &bull; ${escapeHtml(String(props.overall_risk ?? ""))}</div>
              <div>ETA: ${escapeHtml(etaLabel)}</div>
              <div>Wind: ${escapeHtml(String(props.wind_mph ?? 0))} mph</div>
              <div>Rain: ${escapeHtml(String(props.rain_in_hr ?? 0))} in/hr &bull; Snow: ${escapeHtml(String(props.snow_in_hr ?? 0))} in/hr</div>
              ${loadBadge}
            </div>`,
          )
          .addTo(map);
      });

      for (const layerId of ["routes-line", "checkpoints-circle"]) {
        map.on("mouseenter", layerId, () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", layerId, () => {
          map.getCanvas().style.cursor = "";
        });
      }
    });

    mapRef.current = map;
    return () => {
      popupRef.current?.remove();
      loadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;

    (map.getSource("routes-source") as maplibregl.GeoJSONSource | undefined)?.setData(
      routesGeoJson,
    );
    (map.getSource("checkpoints-source") as maplibregl.GeoJSONSource | undefined)?.setData(
      checkpointsGeoJson,
    );
  }, [routesGeoJson, checkpointsGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current || routes.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();
    for (const route of routes) {
      for (const pt of route.geometry) {
        bounds.extend(pt);
      }
    }
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { padding: 48, duration: 700 });
    }
  }, [routes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;

    const frame = precomputedHeatmapFrames[forecastHour] ?? EMPTY_COLLECTION;
    (map.getSource("heatmap-source") as maplibregl.GeoJSONSource | undefined)?.setData(frame);
  }, [precomputedHeatmapFrames, forecastHour]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    map.setLayoutProperty(
      "weather-heatmap",
      "visibility",
      showHeatmap ? "visible" : "none",
    );
  }, [showHeatmap]);

  return (
    <div className="relative w-full h-full min-h-[460px] rounded-xl overflow-hidden border border-slate-800">
      <div ref={containerRef} className="w-full h-full min-h-[460px]" />
      {routes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-950/55 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-slate-700/80 bg-slate-900/90 px-5 py-4">
            <p className="text-sm font-medium text-slate-100">
              Enter trip origin &amp; destination to analyze 3 routes
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Checkpoints, ETAs, load-weight risk overrides, and 0–48h corridor heatmap will render here.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
