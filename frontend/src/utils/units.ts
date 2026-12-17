import type {
  RouteOptionSummary,
  SampleIntervalMiles,
  UnitSystem,
} from "../types/routing";

export const MI_TO_KM = 1.609344;
export const IN_TO_MM = 25.4;
export const LB_TO_KG = 0.45359237;

export function formatDistance(
  miles: number,
  system: UnitSystem,
  decimals = 0,
): string {
  if (system === "metric") {
    return `${(miles * MI_TO_KM).toFixed(decimals)} km`;
  }
  return `${miles.toFixed(decimals)} mi`;
}

export function formatWind(mph: number, system: UnitSystem): string {
  if (system === "metric") {
    return `${Math.round(mph * MI_TO_KM)} km/h`;
  }
  return `${mph.toFixed(0)} mph`;
}

export function formatPrecip(inHr: number, system: UnitSystem): string {
  if (system === "metric") {
    return `${(inHr * IN_TO_MM).toFixed(1)} mm/h`;
  }
  return `${inHr.toFixed(2)} in/h`;
}

export function formatWeight(lbs: number, system: UnitSystem): string {
  if (system === "metric") {
    return `${Math.round(lbs * LB_TO_KG).toLocaleString("en-US")} kg`;
  }
  return `${Math.round(lbs).toLocaleString("en-US")} lb`;
}

export function lbsToDisplayWeight(lbs: number, system: UnitSystem): number {
  if (system === "metric") {
    return Math.round(lbs * LB_TO_KG);
  }
  return Math.round(lbs);
}

export function displayWeightToLbs(value: number, system: UnitSystem): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  if (system === "metric") {
    return Math.round(value / LB_TO_KG);
  }
  return Math.round(value);
}

export function formatIntervalLabel(
  intervalMiles: SampleIntervalMiles,
  system: UnitSystem,
): string {
  if (system === "metric") {
    return `Every ${Math.round(intervalMiles * MI_TO_KM)} km`;
  }
  return `Every ${intervalMiles} mi`;
}

export function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

export function getActiveLoadRuleHint(
  weightLbs: number,
  system: UnitSystem,
): string {
  if (system === "metric") {
    if (weightLbs > 40000) {
      return "Active load rule (>18,144 kg): 56–71 km/h → Severe · 72+ km/h → No Travel";
    }
    if (weightLbs > 30000) {
      return "Active load rule (>13,608 kg): 72–87 km/h → No Travel";
    }
    return "Standard wind thresholds active (≤13,608 kg)";
  }

  if (weightLbs > 40000) {
    return "Active load rule (>40k lb): 35–44 mph → Severe · 45+ mph → No Travel";
  }
  if (weightLbs > 30000) {
    return "Active load rule (>30k lb): 45–54 mph → No Travel";
  }
  return "Standard wind thresholds active (≤30k lb)";
}

export function formatRouteReason(
  route: RouteOptionSummary,
  system: UnitSystem,
): string {
  if (!route.recommended) return "";
  if (route.has_no_travel) {
    return `Best available option, but contains No Travel (${formatDistance(route.no_travel_miles, system, 1)}). Delay departure or inspect conditions.`;
  }
  return `Recommended: ${formatDistance(route.severe_miles, system, 1)} Severe, ${formatDistance(route.high_miles, system, 1)} High, avg risk ${route.average_risk_score.toFixed(2)}, ETA ${(route.travel_time_seconds / 3600).toFixed(1)}h.`;
}
