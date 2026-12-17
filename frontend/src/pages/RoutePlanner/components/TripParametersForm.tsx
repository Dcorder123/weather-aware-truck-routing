import type { FormEvent } from "react";
import type { SampleIntervalMiles, UnitSystem } from "../../../types/routing";
import {
  displayWeightToLbs,
  formatIntervalLabel,
  getActiveLoadRuleHint,
  lbsToDisplayWeight,
} from "../../../utils/units";

interface TripParametersFormProps {
  origin: string;
  onChangeOrigin: (val: string) => void;
  destination: string;
  onChangeDestination: (val: string) => void;
  departureTime: string;
  onChangeDepartureTime: (val: string) => void;
  loadWeightLbs: number;
  onChangeLoadWeightLbs: (val: number) => void;
  onSelectLoadPreset: (val: number) => void;
  sampleInterval: SampleIntervalMiles;
  onChangeSampleInterval: (val: SampleIntervalMiles) => void;
  unitSystem: UnitSystem;
  loading: boolean;
  isStale: boolean;
  errorMessage: string | null;
  onSubmit: () => void;
}

const INTERVAL_OPTIONS: SampleIntervalMiles[] = [10, 25, 50];
const LOAD_PRESETS_LBS = [20000, 35000, 45000];

export default function TripParametersForm({
  origin,
  onChangeOrigin,
  destination,
  onChangeDestination,
  departureTime,
  onChangeDepartureTime,
  loadWeightLbs,
  onChangeLoadWeightLbs,
  onSelectLoadPreset,
  sampleInterval,
  onChangeSampleInterval,
  unitSystem,
  loading,
  isStale,
  errorMessage,
  onSubmit,
}: TripParametersFormProps) {
  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit();
  }

  const displayWeight = lbsToDisplayWeight(loadWeightLbs, unitSystem);
  const weightUnitLabel = unitSystem === "metric" ? "kg" : "lbs";

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-1 gap-2.5">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="origin">
            Origin
          </label>
          <input
            id="origin"
            value={origin}
            onChange={(e) => onChangeOrigin(e.target.value)}
            placeholder="e.g. Chicago, IL or Campina Grande, PB"
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="destination">
            Destination
          </label>
          <input
            id="destination"
            value={destination}
            onChange={(e) => onChangeDestination(e.target.value)}
            placeholder="e.g. Dallas, TX or Brasília, DF"
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="departure">
            Departure (Local)
          </label>
          <input
            id="departure"
            type="datetime-local"
            value={departureTime}
            onChange={(e) => onChangeDepartureTime(e.target.value)}
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 tabular-nums focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="load">
            Load Weight ({weightUnitLabel})
          </label>
          <input
            id="load"
            type="number"
            min={0}
            step={500}
            value={displayWeight}
            onChange={(e) =>
              onChangeLoadWeightLbs(displayWeightToLbs(Number(e.target.value), unitSystem))
            }
            required
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-600">Load presets</span>
          <div className="flex gap-1.5">
            {LOAD_PRESETS_LBS.map((wt) => {
              const active = Math.abs(loadWeightLbs - wt) < 25;
              const label =
                unitSystem === "metric"
                  ? `${Math.round((wt * 0.45359237) / 1000)} t`
                  : `${wt / 1000}k lb`;
              return (
                <button
                  key={wt}
                  type="button"
                  onClick={() => onSelectLoadPreset(wt)}
                  className={`rounded-md px-2 py-0.5 border font-medium tabular-nums transition ${
                    active
                      ? "border-[#0b3d4c] bg-[#0b3d4c]/10 text-[#0b3d4c]"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5">
          {getActiveLoadRuleHint(loadWeightLbs, unitSystem)}
        </p>
      </div>

      <div>
        <span className="block text-xs font-medium text-slate-700 mb-1">
          Checkpoint Sampling Interval
        </span>
        <div className="grid grid-cols-3 gap-2">
          {INTERVAL_OPTIONS.map((interval) => (
            <button
              key={interval}
              type="button"
              onClick={() => onChangeSampleInterval(interval)}
              className={`rounded-lg py-1.5 text-xs font-medium border tabular-nums transition ${
                sampleInterval === interval
                  ? "border-[#0b3d4c] bg-[#0b3d4c]/10 text-[#0b3d4c]"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
              }`}
            >
              {formatIntervalLabel(interval, unitSystem)}
            </button>
          ))}
        </div>
      </div>

      <button
        type="submit"
        disabled={loading}
        className={`w-full rounded-lg bg-[#0b3d4c] hover:bg-[#09303c] disabled:opacity-50 text-white font-semibold py-2.5 text-sm transition cursor-pointer ${
          isStale ? "ring-2 ring-amber-400 ring-offset-1" : ""
        }`}
      >
        {loading
          ? "Analyzing Routes & Weather..."
          : isStale
            ? "Update 3 Routes (inputs changed)"
            : "Analyze 3 Routes"}
      </button>

      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {errorMessage}
        </div>
      )}
    </form>
  );
}
