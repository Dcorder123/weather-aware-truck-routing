import { AlertTriangle, CheckCircle2, CloudRain, Eye, Snowflake, Wind } from "lucide-react";
import type { RouteOptionSummary, UnitSystem } from "../../../types/routing";
import {
  formatDistance,
  formatDuration,
  formatPrecip,
  formatRouteReason,
  formatWind,
} from "../../../utils/units";

interface RouteCardProps {
  route: RouteOptionSummary;
  selected: boolean;
  unitSystem: UnitSystem;
  onSelect: () => void;
}

export default function RouteCard({
  route,
  selected,
  unitSystem,
  onSelect,
}: RouteCardProps) {
  const total = Math.max(route.total_miles, 1);
  const pct = (miles: number) => `${(miles / total) * 100}%`;
  const reason = formatRouteReason(route, unitSystem);

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`w-full text-left rounded-xl border p-3.5 space-y-2.5 transition cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0b3d4c] ${
        selected
          ? "border-[#0b3d4c] bg-[#0b3d4c]/[0.05] shadow-sm"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{route.name}</p>
          <p className="text-xs text-slate-600 tabular-nums mt-0.5">
            {formatDistance(route.total_miles, unitSystem)} &bull;{" "}
            {formatDuration(route.travel_time_seconds)} &bull; Avg risk{" "}
            {route.average_risk_score.toFixed(2)}
          </p>
        </div>

        {route.has_no_travel ? (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 border border-rose-200">
            <AlertTriangle className="h-3 w-3" /> No Travel
          </span>
        ) : route.recommended ? (
          <span className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#0b3d4c]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0b3d4c] border border-[#0b3d4c]/25">
            <CheckCircle2 className="h-3 w-3" /> Recommended
          </span>
        ) : (
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
            {route.max_risk}
          </span>
        )}
      </div>

      {reason && <p className="text-[11px] leading-snug text-[#0b3d4c] font-medium">{reason}</p>}

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700 tabular-nums">
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
          <Wind className="h-3 w-3 text-slate-500" />
          Peak {formatWind(route.peak_wind_mph, unitSystem)}
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
          <CloudRain className="h-3 w-3 text-slate-500" />
          {formatPrecip(route.peak_rain_in_hr, unitSystem)}
        </span>
        {route.peak_snow_in_hr > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
            <Snowflake className="h-3 w-3 text-slate-500" />
            {formatPrecip(route.peak_snow_in_hr, unitSystem)}
          </span>
        )}
        {route.load_escalated_count > 0 && (
          <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800 border border-amber-200">
            {route.load_escalated_count} load-escalated
          </span>
        )}
      </div>

      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
        <div style={{ width: pct(route.low_miles) }} className="bg-green-600" />
        <div style={{ width: pct(route.moderate_miles) }} className="bg-amber-500" />
        <div style={{ width: pct(route.high_miles) }} className="bg-orange-500" />
        <div style={{ width: pct(route.severe_miles) }} className="bg-red-600" />
        <div style={{ width: pct(route.no_travel_miles) }} className="bg-rose-800" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
        <span>
          No Travel: {formatDistance(route.no_travel_miles, unitSystem)} &bull; Severe:{" "}
          {formatDistance(route.severe_miles, unitSystem)} &bull; High:{" "}
          {formatDistance(route.high_miles, unitSystem)}
        </span>
        {selected && (
          <span className="inline-flex items-center gap-1 font-semibold text-[#0b3d4c]">
            <Eye className="h-3 w-3" />
            Viewing on map ({route.checkpoints.length} pts)
          </span>
        )}
      </div>
    </button>
  );
}
