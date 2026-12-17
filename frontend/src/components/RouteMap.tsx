import { useCallback, useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { HeatmapFrame, RiskLevel, RouteOptionSummary } from "../types/routing";

type GeoJsonData = Parameters<maplibregl.GeoJSONSource["setData"]>[0];
export type MapTheme = "positron" | "liberty";

interface RouteMapProps {
  routes: RouteOptionSummary[];
  selectedRouteId: string | null;
  heatmapFrames: HeatmapFrame[];
  forecastHour: number;
  showHeatmap: boolean;
  mapTheme: MapTheme;
  onSelectRoute: (routeId: string) => void;
}

const STYLE_URLS: Record<MapTheme, string> = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
};

const RISK_COLORS: Record<RiskLevel, string> = {
  Low: "#16a34a",
  Moderate: "#d97706",
  High: "#ea580c",
  Severe: "#dc2626",
  "No Travel": "#9f1239",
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
  mapTheme,
  onSelectRoute,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const styleReadyRef = useRef(false);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const currentThemeRef = useRef<MapTheme>(mapTheme);
  const onSelectRouteRef = useRef(onSelectRoute);
  onSelectRouteRef.current = onSelectRoute;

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

  const latestStateRef = useRef({
    routesGeoJson,
    checkpointsGeoJson,
    precomputedHeatmapFrames,
    forecastHour,
    showHeatmap,
  });
  latestStateRef.current = {
    routesGeoJson,
    checkpointsGeoJson,
    precomputedHeatmapFrames,
    forecastHour,
    showHeatmap,
  };

  const ensureLayers = useCallback((map: maplibregl.Map) => {
    const state = latestStateRef.current;

    if (!map.getSource("heatmap-source")) {
      map.addSource("heatmap-source", {
        type: "geojson",
        data: state.precomputedHeatmapFrames[state.forecastHour] ?? EMPTY_COLLECTION,
      });
    }
    if (!map.getSource("routes-source")) {
      map.addSource("routes-source", { type: "geojson", data: state.routesGeoJson });
    }
    if (!map.getSource("checkpoints-source")) {
      map.addSource("checkpoints-source", { type: "geojson", data: state.checkpointsGeoJson });
    }

    if (!map.getLayer("weather-heatmap")) {
      map.addLayer({
        id: "weather-heatmap",
        type: "heatmap",
        source: "heatmap-source",
        layout: { visibility: state.showHeatmap ? "visible" : "none" },
        paint: {
          "heatmap-weight": ["interpolate", ["linear"], ["get", "risk_score"], 1, 0.25, 5, 1.0],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 2, 0.85, 8, 1.6],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 2, 24, 8, 48],
          "heatmap-opacity": 0.65,
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0,
            "rgba(22, 163, 74, 0)",
            0.2,
            "rgba(22, 163, 74, 0.42)",
            0.45,
            "rgba(217, 119, 6, 0.65)",
            0.65,
            "rgba(234, 88, 12, 0.78)",
            0.85,
            "rgba(220, 38, 38, 0.88)",
            1,
            "rgba(159, 18, 57, 0.94)",
          ],
        },
      });
    }

    if (!map.getLayer("routes-casing")) {
      map.addLayer({
        id: "routes-casing",
        type: "line",
        source: "routes-source",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": ["case", ["get", "selected"], 8.5, 5.5],
          "line-opacity": ["case", ["get", "selected"], 0.95, 0.7],
        },
      });
    }

    if (!map.getLayer("routes-line")) {
      map.addLayer({
        id: "routes-line",
        type: "line",
        source: "routes-source",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": [
            "case",
            ["get", "has_no_travel"],
            "#be123c",
            ["get", "recommended"],
            "#0b3d4c",
            ["get", "selected"],
            "#0284c7",
            "#64748b",
          ],
          "line-width": ["case", ["get", "selected"], 5, 2.75],
          "line-opacity": ["case", ["get", "selected"], 1.0, 0.65],
        },
      });
    }

    if (!map.getLayer("checkpoints-circle")) {
      map.addLayer({
        id: "checkpoints-circle",
        type: "circle",
        source: "checkpoints-source",
        paint: {
          "circle-radius": 6,
          "circle-color": ["get", "color"],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });
    }
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URLS[currentThemeRef.current],
      center: [-95.7, 38.5],
      zoom: 3.6,
    });
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    map.on("style.load", () => {
      styleReadyRef.current = true;
      ensureLayers(map);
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
        ? `<div style="color:#b45309;font-weight:600;margin-top:4px;">Load weight escalated risk</div>`
        : "";

      popupRef.current?.remove();
      popupRef.current = new maplibregl.Popup({ offset: 10 })
        .setLngLat(coords)
        .setHTML(
          `<div style="color:#0f172a;font-size:12px;line-height:1.5;min-width:180px;">
            <div style="font-weight:700;color:#0b3d4c;">Mile ${escapeHtml(String(props.mile_marker ?? 0))} &bull; ${escapeHtml(String(props.overall_risk ?? ""))}</div>
            <div style="color:#475569;">ETA: ${escapeHtml(etaLabel)}</div>
            <div style="margin-top:2px;">Wind: <strong>${escapeHtml(String(props.wind_mph ?? 0))} mph</strong></div>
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

    mapRef.current = map;
    return () => {
      popupRef.current?.remove();
      styleReadyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [ensureLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentThemeRef.current === mapTheme) return;
    currentThemeRef.current = mapTheme;
    styleReadyRef.current = false;
    map.setStyle(STYLE_URLS[mapTheme]);
  }, [mapTheme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    (map.getSource("routes-source") as maplibregl.GeoJSONSource | undefined)?.setData(
      routesGeoJson,
    );
    (map.getSource("checkpoints-source") as maplibregl.GeoJSONSource | undefined)?.setData(
      checkpointsGeoJson,
    );
  }, [routesGeoJson, checkpointsGeoJson]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || routes.length === 0) return;

    const bounds = new maplibregl.LngLatBounds();
    for (const route of routes) {
      for (const pt of route.geometry) {
        bounds.extend(pt);
      }
    }
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { padding: 56, duration: 650 });
    }
  }, [routes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current) return;

    const frame = precomputedHeatmapFrames[forecastHour] ?? EMPTY_COLLECTION;
    (map.getSource("heatmap-source") as maplibregl.GeoJSONSource | undefined)?.setData(frame);
  }, [precomputedHeatmapFrames, forecastHour]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReadyRef.current || !map.getLayer("weather-heatmap")) return;
    map.setLayoutProperty("weather-heatmap", "visibility", showHeatmap ? "visible" : "none");
  }, [showHeatmap]);

  return (
    <div className="relative w-full h-full min-h-[460px] bg-slate-200">
      <div ref={containerRef} className="w-full h-full min-h-[460px]" />
      {routes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-slate-900/10 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-slate-200 bg-white/95 px-5 py-4 shadow-lg">
            <p className="text-sm font-semibold text-slate-900">
              Analyze a route to view weather risk &amp; ETAs
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Compare 3 truck routes, inspect checkpoints every 10/25/50 miles, and scrub the 0–48h
              corridor forecast.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
