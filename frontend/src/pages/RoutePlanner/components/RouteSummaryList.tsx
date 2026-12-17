import type { RouteOptionSummary, UnitSystem, WeatherMode } from "../../../types/routing";
import RouteCard from "./RouteCard";

interface RouteSummaryListProps {
  routes: RouteOptionSummary[];
  selectedRouteId: string | null;
  weatherMode?: WeatherMode;
  unitSystem: UnitSystem;
  loading: boolean;
  onSelectRoute: (routeId: string) => void;
}

export default function RouteSummaryList({
  routes,
  selectedRouteId,
  weatherMode,
  unitSystem,
  loading,
  onSelectRoute,
}: RouteSummaryListProps) {
  return (
    <div className="border-t border-slate-200 pt-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Route Comparison ({routes.length}/3)
        </h2>
        {weatherMode === "storm_demo" && (
          <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-800">
            Storm Demo Active
          </span>
        )}
      </div>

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
        <div className="space-y-2.5">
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
