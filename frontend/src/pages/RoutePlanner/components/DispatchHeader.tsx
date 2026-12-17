import { ArrowRight, Truck } from "lucide-react";
import type { RiskLevel, UnitSystem, WeatherMode } from "../../../types/routing";
import UnitSettingsMenu from "./UnitSettingsMenu";

interface DispatchHeaderProps {
  originLabel?: string;
  destinationLabel?: string;
  weatherMode: WeatherMode;
  onChangeWeatherMode: (mode: WeatherMode) => void;
  unitSystem: UnitSystem;
  onChangeUnitSystem: (system: UnitSystem) => void;
}

const RISK_LEGEND: { label: RiskLevel; dot: string }[] = [
  { label: "Low", dot: "bg-green-600" },
  { label: "Moderate", dot: "bg-amber-600" },
  { label: "High", dot: "bg-orange-600" },
  { label: "Severe", dot: "bg-red-600" },
  { label: "No Travel", dot: "bg-rose-800" },
];

export default function DispatchHeader({
  originLabel,
  destinationLabel,
  weatherMode,
  onChangeWeatherMode,
  unitSystem,
  onChangeUnitSystem,
}: DispatchHeaderProps) {
  return (
    <header className="h-auto lg:h-14 shrink-0 border-b border-slate-200 bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0b3d4c] text-white">
          <Truck className="h-4 w-4" />
        </div>
        <div>
          <h1 className="text-sm font-bold tracking-tight text-slate-900">
            Spotter Weather Dispatch
          </h1>
          <p className="text-xs text-slate-500">
            Route safety, load-weight limits &amp; 48h corridor weather
          </p>
        </div>

        {originLabel && destinationLabel && (
          <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
            <span>{originLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            <span>{destinationLabel}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => onChangeWeatherMode("live")}
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              weatherMode === "live"
                ? "bg-white text-[#0b3d4c] shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Live Weather
          </button>
          <button
            type="button"
            onClick={() => onChangeWeatherMode("storm_demo")}
            title="Simulates a storm front on Route 1 so you can test load-weight overrides anytime"
            className={`rounded-md px-2.5 py-1 font-medium transition ${
              weatherMode === "storm_demo"
                ? "bg-[#0b3d4c] text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Storm Demo
          </button>
        </div>

        <div className="hidden md:flex items-center gap-3 text-xs text-slate-600">
          {RISK_LEGEND.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
              {item.label}
            </span>
          ))}
        </div>

        <UnitSettingsMenu unitSystem={unitSystem} onChange={onChangeUnitSystem} />
      </div>
    </header>
  );
}
