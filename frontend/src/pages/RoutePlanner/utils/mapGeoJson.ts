import type maplibregl from "maplibre-gl";
import type { HeatmapFrame, RiskLevel, RouteOptionSummary } from "../../../types/routing";

export type GeoJsonData = Parameters<maplibregl.GeoJSONSource["setData"]>[0];

export const RISK_COLORS: Record<RiskLevel, string> = {
  Low: "#16a34a",
  Moderate: "#d97706",
  High: "#ea580c",
  Severe: "#dc2626",
  "No Travel": "#9f1239",
};

export const EMPTY_COLLECTION: GeoJsonData = {
  type: "FeatureCollection",
  features: [],
};

export function buildRoutesGeoJson(
  routes: RouteOptionSummary[],
  selectedRouteId: string | null,
): GeoJsonData {
  // Sort selected route last so MapLibre always renders it on top of overlapping alternatives.
  const ordered = [...routes].sort((a, b) => {
    const aSel = a.route_id === selectedRouteId ? 1 : 0;
    const bSel = b.route_id === selectedRouteId ? 1 : 0;
    return aSel - bSel;
  });

  return {
    type: "FeatureCollection",
    features: ordered.map((route) => ({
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
}

export function buildCheckpointsGeoJson(
  routes: RouteOptionSummary[],
  selectedRouteId: string | null,
): GeoJsonData {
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
}

export function buildHeatmapFramesGeoJson(
  heatmapFrames: HeatmapFrame[],
): GeoJsonData[] {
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
}
