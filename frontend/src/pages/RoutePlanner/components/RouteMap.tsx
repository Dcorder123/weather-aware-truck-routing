import { useCallback, useEffect, useMemo, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { HeatmapFrame, RouteOptionSummary, UnitSystem } from "../../../types/routing";
import { formatDistance, formatPrecip, formatWind } from "../../../utils/units";
import {
  buildCheckpointsGeoJson,
  buildHeatmapFramesGeoJson,
  buildRoutesGeoJson,
  EMPTY_COLLECTION,
} from "../utils/mapGeoJson";

export type MapTheme = "positron" | "liberty";

interface RouteMapProps {
  routes: RouteOptionSummary[];
  selectedRouteId: string | null;
  heatmapFrames: HeatmapFrame[];
  forecastHour: number;
  showHeatmap: boolean;
  mapTheme: MapTheme;
  unitSystem: UnitSystem;
  onSelectRoute: (routeId: string) => void;
}

const STYLE_URLS: Record<MapTheme, string> = {
  positron: "https://tiles.openfreemap.org/styles/positron",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fitMapToRoutes(map: maplibregl.Map, routes: RouteOptionSummary[]): void {
  if (routes.length === 0) return;
  const bounds = new maplibregl.LngLatBounds();
  for (const route of routes) {
    for (const pt of route.geometry) {
      bounds.extend(pt);
    }
  }
  if (!bounds.isEmpty()) {
    map.fitBounds(bounds, { padding: 56, duration: 650 });
  }
}

export default function RouteMap({
  routes,
  selectedRouteId,
  heatmapFrames,
  forecastHour,
  showHeatmap,
  mapTheme,
  unitSystem,
  onSelectRoute,
}: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const popupRef = useRef<maplibregl.Popup | null>(null);
  const currentThemeRef = useRef<MapTheme>(mapTheme);
  const unitSystemRef = useRef<UnitSystem>(unitSystem);
  unitSystemRef.current = unitSystem;
  const onSelectRouteRef = useRef(onSelectRoute);
  onSelectRouteRef.current = onSelectRoute;

  const precomputedHeatmapFrames = useMemo(
    () => buildHeatmapFramesGeoJson(heatmapFrames),
    [heatmapFrames],
  );

  const routesGeoJson = useMemo(
    () => buildRoutesGeoJson(routes, selectedRouteId),
    [routes, selectedRouteId],
  );

  const checkpointsGeoJson = useMemo(
    () => buildCheckpointsGeoJson(routes, selectedRouteId),
    [routes, selectedRouteId],
  );

  const latestStateRef = useRef({
    routes,
    routesGeoJson,
    checkpointsGeoJson,
    precomputedHeatmapFrames,
    forecastHour,
    showHeatmap,
  });
  latestStateRef.current = {
    routes,
    routesGeoJson,
    checkpointsGeoJson,
    precomputedHeatmapFrames,
    forecastHour,
    showHeatmap,
  };

  const ensureLayers = useCallback((map: maplibregl.Map) => {
    const state = latestStateRef.current;
    const frameData = state.precomputedHeatmapFrames[state.forecastHour] ?? EMPTY_COLLECTION;

    const existingHeatmap = map.getSource("heatmap-source") as maplibregl.GeoJSONSource | undefined;
    if (existingHeatmap) {
      existingHeatmap.setData(frameData);
    } else {
      map.addSource("heatmap-source", { type: "geojson", data: frameData });
    }

    const existingRoutes = map.getSource("routes-source") as maplibregl.GeoJSONSource | undefined;
    if (existingRoutes) {
      existingRoutes.setData(state.routesGeoJson);
    } else {
      map.addSource("routes-source", { type: "geojson", data: state.routesGeoJson });
    }

    const existingCps = map.getSource("checkpoints-source") as maplibregl.GeoJSONSource | undefined;
    if (existingCps) {
      existingCps.setData(state.checkpointsGeoJson);
    } else {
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
          "line-width": ["case", ["get", "selected"], 9, 5.5],
          "line-opacity": ["case", ["get", "selected"], 0.95, 0.85],
        },
      });
    }

    if (!map.getLayer("routes-line-alt")) {
      map.addLayer({
        id: "routes-line-alt",
        type: "line",
        source: "routes-source",
        filter: ["!", ["get", "selected"]],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["case", ["get", "has_no_travel"], "#e11d48", "#475569"],
          "line-width": 3.5,
          "line-opacity": 0.8,
          "line-dasharray": [2.2, 1.4],
        },
      });
    }

    if (!map.getLayer("routes-line-selected")) {
      map.addLayer({
        id: "routes-line-selected",
        type: "line",
        source: "routes-source",
        filter: ["==", ["get", "selected"], true],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["case", ["get", "has_no_travel"], "#be123c", "#0b3d4c"],
          "line-width": 5.5,
          "line-opacity": 1.0,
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

    map.on("load", () => {
      ensureLayers(map);
      fitMapToRoutes(map, latestStateRef.current.routes);
    });

    map.on("style.load", () => {
      ensureLayers(map);
    });

    for (const routeLayer of ["routes-line-alt", "routes-line-selected"]) {
      map.on("click", routeLayer, (e: maplibregl.MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties?.route_id as string | undefined;
        if (id) onSelectRouteRef.current(id);
      });
    }

    map.on("click", "checkpoints-circle", (e: maplibregl.MapLayerMouseEvent) => {
      const feat = e.features?.[0];
      if (!feat || feat.geometry.type !== "Point") return;
      const props = feat.properties ?? {};
      const coords = feat.geometry.coordinates as [number, number];
      const sys = unitSystemRef.current;
      const distLabel = formatDistance(Number(props.mile_marker ?? 0), sys, 1);
      const windLabel = formatWind(Number(props.wind_mph ?? 0), sys);
      const rainLabel = formatPrecip(Number(props.rain_in_hr ?? 0), sys);
      const snowLabel = formatPrecip(Number(props.snow_in_hr ?? 0), sys);
      const riskColor = String(props.color ?? "#0b3d4c");
      const riskLabel = String(props.overall_risk ?? "");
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
          `<div style="color:#0f172a;font-size:12px;line-height:1.5;min-width:190px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:2px;">
              <span style="font-weight:700;color:#0b3d4c;">${escapeHtml(distLabel)}</span>
              <span style="background:${escapeHtml(riskColor)};color:#fff;padding:1px 7px;border-radius:999px;font-size:10px;font-weight:600;">${escapeHtml(riskLabel)}</span>
            </div>
            <div style="color:#475569;">ETA: ${escapeHtml(etaLabel)}</div>
            <div style="margin-top:2px;">Wind: <strong>${escapeHtml(windLabel)}</strong></div>
            <div>Rain: ${escapeHtml(rainLabel)} &bull; Snow: ${escapeHtml(snowLabel)}</div>
            ${loadBadge}
          </div>`,
        )
        .addTo(map);
    });

    for (const layerId of ["routes-line-alt", "routes-line-selected", "checkpoints-circle"]) {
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
      map.remove();
      mapRef.current = null;
    };
  }, [ensureLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentThemeRef.current === mapTheme) return;
    currentThemeRef.current = mapTheme;
    popupRef.current?.remove();
    map.once("style.load", () => {
      ensureLayers(map);
    });
    map.setStyle(STYLE_URLS[mapTheme], { diff: false });
  }, [mapTheme, ensureLayers]);

  useEffect(() => {
    popupRef.current?.remove();
  }, [unitSystem]);

  useEffect(() => {
    popupRef.current?.remove();
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    ensureLayers(map);
    (map.getSource("routes-source") as maplibregl.GeoJSONSource | undefined)?.setData(
      routesGeoJson,
    );
    (map.getSource("checkpoints-source") as maplibregl.GeoJSONSource | undefined)?.setData(
      checkpointsGeoJson,
    );
  }, [routesGeoJson, checkpointsGeoJson, ensureLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    fitMapToRoutes(map, routes);
  }, [routes]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    ensureLayers(map);
    const frame = precomputedHeatmapFrames[forecastHour] ?? EMPTY_COLLECTION;
    (map.getSource("heatmap-source") as maplibregl.GeoJSONSource | undefined)?.setData(frame);
  }, [precomputedHeatmapFrames, forecastHour, ensureLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    ensureLayers(map);
    if (map.getLayer("weather-heatmap")) {
      map.setLayoutProperty("weather-heatmap", "visibility", showHeatmap ? "visible" : "none");
    }
  }, [showHeatmap, ensureLayers]);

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
              Compare 3 truck routes, inspect checkpoints, and scrub the 0–48h corridor forecast.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
