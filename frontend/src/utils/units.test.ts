import { describe, expect, it } from "vitest";
import type { RouteOptionSummary } from "../types/routing";
import {
  displayWeightToLbs,
  formatDistance,
  formatDuration,
  formatIntervalLabel,
  formatPrecip,
  formatRouteReason,
  formatWeight,
  formatWind,
  getActiveLoadRuleHint,
  lbsToDisplayWeight,
} from "./units";

const SAMPLE_ROUTE: RouteOptionSummary = {
  route_id: "route-1",
  name: "Primary Truck Route",
  total_miles: 100,
  travel_time_seconds: 5400,
  low_miles: 75,
  moderate_miles: 15,
  high_miles: 10,
  severe_miles: 0,
  no_travel_miles: 0,
  average_risk_score: 1.35,
  max_risk: "High",
  has_no_travel: false,
  recommended: true,
  recommendation_reason: "Recommended",
  peak_wind_mph: 38,
  peak_rain_in_hr: 0.2,
  peak_snow_in_hr: 0,
  load_escalated_count: 0,
  geometry: [
    [-87.6, 41.8],
    [-96.8, 32.7],
  ],
  checkpoints: [],
};

describe("units utility", () => {
  it("formats distance, wind, precipitation, and weight for imperial and metric", () => {
    expect(formatDistance(100, "imperial")).toBe("100 mi");
    expect(formatDistance(100, "metric")).toBe("161 km");

    expect(formatWind(50, "imperial")).toBe("50 mph");
    expect(formatWind(50, "metric")).toBe("80 km/h");

    expect(formatPrecip(1, "imperial")).toBe("1.00 in/h");
    expect(formatPrecip(1, "metric")).toBe("25.4 mm/h");

    expect(formatWeight(35000, "imperial")).toBe("35,000 lb");
    expect(formatWeight(35000, "metric")).toBe("15,876 kg");
  });

  it("round-trips load weight between lbs and kg", () => {
    const kg = lbsToDisplayWeight(40000, "metric");
    expect(kg).toBe(18144);
    expect(displayWeightToLbs(kg, "metric")).toBe(40001);
    expect(displayWeightToLbs(-10, "metric")).toBe(0);
    expect(lbsToDisplayWeight(35000, "imperial")).toBe(35000);
  });

  it("formats sampling intervals, durations, load-rule hints, and route reasons", () => {
    expect(formatIntervalLabel(25, "imperial")).toBe("Every 25 mi");
    expect(formatIntervalLabel(25, "metric")).toBe("Every 40 km");
    expect(formatDuration(5400)).toBe("1h 30m");

    expect(getActiveLoadRuleHint(20000, "imperial")).toContain("≤30k lb");
    expect(getActiveLoadRuleHint(35000, "imperial")).toContain(">30k lb");
    expect(getActiveLoadRuleHint(45000, "metric")).toContain("18,144 kg");

    expect(formatRouteReason(SAMPLE_ROUTE, "metric")).toContain("16.1 km High");
    expect(formatRouteReason({ ...SAMPLE_ROUTE, has_no_travel: true, no_travel_miles: 10 }, "metric")).toContain("16.1 km");
  });
});
