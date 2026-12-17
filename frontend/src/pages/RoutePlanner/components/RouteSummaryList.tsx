import { ArrowRight } from "lucide-react";
import type { RouteOptionSummary, UnitSystem, WeatherMode } from "../../../types/routing";
import RouteCard from "./RouteCard";

interface RouteSummaryListProps {
  routes: RouteOptionSummary[];
  selectedRouteId: string | null;
  originLabel?: string;
  destinationLabel?: string;
  weatherMode?: WeatherMode;
  unitSystem: UnitSystem;
  loading: boolean;
  isStale: boolean;
  onSelectRoute: (routeId: string) => void;
}

export default function RouteSummaryList({
  routes,
  selectedRouteId,
  originLabel,
  destinationLabel,
  weatherMode,
  unitSystem,
  loading,
  isStale,
  onSelectRoute,
}: RouteSummaryListProps) {
  return (
    <div className="border-t border-slate-200 pt-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Route Comparison ({routes.length}/3)
        </h2>
        <div className="flex items-center gap-1.5">
          {isStale && (
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              Outdated
            </span>
          )}
          {weatherMode === "storm_demo" && (
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              Storm Demo Active
            </span>
          )}
        </div>
      </div>

      {originLabel && destinationLabel && (
        <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700">
          <span className="truncate">{originLabel}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span className="truncate">{destinationLabel}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5" aria-busy="true">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-28 rounded-xl border border-slate-200 bg-slate-100 animate-pulse"
            />
          ))}
        </div>
      ) : routes.length ? (
        <div className={`space-y-2.5 transition ${isStale ? "opacity-65" : ""}`}>
          {routes.map((route) => (
            <RouteCard
              key={route.route_id}
              route={route}
              selected={route.route_id === selectedRouteId}
              unitSystem={unitSystem}
              onSelect={() => onSelectRoute(route.route_id)}
            />
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          Ranked automatically by No Travel &rarr; Severe &rarr; High &rarr; Avg risk &rarr; Travel
          time.
        </p>
      )}
    </div>
  );
}
