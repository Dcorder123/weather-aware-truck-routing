import { describe, expect, it } from "vitest";
import type { HeatmapFrame, RouteOptionSummary } from "../../../types/routing";
import {
  buildCheckpointsGeoJson,
  buildHeatmapFramesGeoJson,
  buildRoutesGeoJson,
} from "./mapGeoJson";

function makeRoute(routeId: string, windMph: number): RouteOptionSummary {
  return {
    route_id: routeId,
    name: `Route ${routeId}`,
    total_miles: 100,
    travel_time_seconds: 3600,
    low_miles: 100,
    moderate_miles: 0,
    high_miles: 0,
    severe_miles: 0,
    no_travel_miles: 0,
    average_risk_score: 1,
    max_risk: "Low",
    has_no_travel: false,
    recommended: routeId === "route-1",
    recommendation_reason: "",
    peak_wind_mph: windMph,
    peak_rain_in_hr: 0,
    peak_snow_in_hr: 0,
    load_escalated_count: 0,
    geometry: [
      [-87.6, 41.8],
      [-96.8, 32.7],
    ],
    checkpoints: [
      {
        index: 0,
        lat: 41.8,
        lon: -87.6,
        mile_marker: 0,
        segment_miles: 0,
        eta: "2026-12-17T12:00:00Z",
        wind_mph: windMph,
        rain_in_hr: 0,
        snow_in_hr: 0,
        overall_risk: "Low",
        load_escalated: false,
      },
    ],
  };
}

describe("mapGeoJson builders", () => {
  it("draws the selected route last so it renders on top", () => {
    const routes = [makeRoute("route-1", 10), makeRoute("route-2", 20), makeRoute("route-3", 15)];
    const fc = buildRoutesGeoJson(routes, "route-2") as unknown as {
      features: Array<{ properties: { route_id: string; selected: boolean } }>;
    };

    expect(fc.features.map((f) => f.properties.route_id)).toEqual([
      "route-1",
      "route-3",
      "route-2",
    ]);
    expect(fc.features[2].properties.selected).toBe(true);
    expect(fc.features[0].properties.selected).toBe(false);
  });

  it("switches checkpoint features to the selected route", () => {
    const routes = [makeRoute("route-1", 10), makeRoute("route-2", 33)];
    const fc = buildCheckpointsGeoJson(routes, "route-2") as unknown as {
      features: Array<{ properties: { wind_mph: number } }>;
    };

    expect(fc.features).toHaveLength(1);
    expect(fc.features[0].properties.wind_mph).toBe(33);
  });

  it("precomputes all heatmap frames without dropping points", () => {
    const frames: HeatmapFrame[] = [
      {
        hour_offset: 0,
        timestamp_iso: "2026-12-17T12:00:00Z",
        points: [{ lat: 41.8, lon: -87.6, risk_score: 4, wind_mph: 46, rain_in_hr: 0.3, snow_in_hr: 0 }],
      },
    ];
    const result = buildHeatmapFramesGeoJson(frames) as unknown as Array<{ features: unknown[] }>;
    expect(result).toHaveLength(1);
    expect(result[0].features).toHaveLength(1);
  });
});
