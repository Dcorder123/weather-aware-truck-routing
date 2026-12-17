import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Layers,
  Navigation,
  Pause,
  Play,
  Truck,
} from "lucide-react";
import RouteMap from "./components/RouteMap";
import { analyzeRoutes } from "./services/api";
import type {
  RiskLevel,
  RouteAnalyzeResponse,
  RouteOptionSummary,
  SampleIntervalMiles,
} from "./types/routing";

const INTERVAL_OPTIONS: SampleIntervalMiles[] = [10, 25, 50];
const LOAD_PRESETS = [20000, 35000, 45000];
const RISK_LEGEND: { label: RiskLevel; dot: string }[] = [
  { label: "Low", dot: "bg-green-500" },
  { label: "Moderate", dot: "bg-yellow-500" },
  { label: "High", dot: "bg-orange-500" },
  { label: "Severe", dot: "bg-red-500" },
  { label: "No Travel", dot: "bg-fuchsia-500" },
];

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

function RouteCard({
  route,
  selected,
  onSelect,
}: {
  route: RouteOptionSummary;
  selected: boolean;
  onSelect: () => void;
}) {
  const total = Math.max(route.total_miles, 1);
  const pct = (miles: number) => `${(miles / total) * 100}%`;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full text-left rounded-xl border p-3 space-y-2 transition ${
        selected
          ? "border-sky-400 bg-sky-500/10"
          : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-100">{route.name}</p>
          <p className="text-xs text-slate-400">
            {route.total_miles.toFixed(0)} mi &bull; {formatDuration(route.travel_time_seconds)} &bull;
            Avg risk {route.average_risk_score.toFixed(2)}
          </p>
        </div>
        {route.has_no_travel ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/20 px-2 py-0.5 text-[11px] font-medium text-fuchsia-300 border border-fuchsia-500/40">
            <AlertTriangle className="h-3 w-3" /> No Travel
          </span>
        ) : route.recommended ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 px-2 py-0.5 text-[11px] font-medium text-sky-300 border border-sky-500/40">
            <CheckCircle2 className="h-3 w-3" /> Recommended
          </span>
        ) : (
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
            {route.max_risk}
          </span>
        )}
      </div>

      {route.recommendation_reason && (
        <p className="text-[11px] text-sky-200/90">{route.recommendation_reason}</p>
      )}

      <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden flex">
        <div style={{ width: pct(route.low_miles) }} className="bg-green-500" />
        <div style={{ width: pct(route.moderate_miles) }} className="bg-yellow-500" />
        <div style={{ width: pct(route.high_miles) }} className="bg-orange-500" />
        <div style={{ width: pct(route.severe_miles) }} className="bg-red-500" />
        <div style={{ width: pct(route.no_travel_miles) }} className="bg-fuchsia-500" />
      </div>

      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400">
        <span>Severe: {route.severe_miles.toFixed(0)} mi</span>
        <span>High: {route.high_miles.toFixed(0)} mi</span>
        <span>Mod: {route.moderate_miles.toFixed(0)} mi</span>
      </div>
    </button>
  );
}

export default function App() {
  const [origin, setOrigin] = useState("Chicago, IL");
  const [destination, setDestination] = useState("Dallas, TX");
  const [departureTime, setDepartureTime] = useState(() => {
    const local = new Date(Date.now() + 30 * 60_000);
    local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
    return local.toISOString().slice(0, 16);
  });
  const [loadWeightLbs, setLoadWeightLbs] = useState(35000);
  const [sampleInterval, setSampleInterval] = useState<SampleIntervalMiles>(25);
  const [forecastHour, setForecastHour] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<RouteAnalyzeResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isPlaying || !analysis?.heatmap_frames.length) return;
    const timer = window.setInterval(() => {
      setForecastHour((prev) => (prev >= 48 ? 0 : prev + 1));
    }, 250);
    return () => window.clearInterval(timer);
  }, [isPlaying, analysis]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setIsPlaying(false);
    try {
      const result = await analyzeRoutes({
        origin,
        destination,
        departure_time: new Date(departureTime).toISOString(),
        load_weight_lbs: loadWeightLbs,
        sample_interval_miles: sampleInterval,
      });
      setAnalysis(result);
      setSelectedRouteId(result.routes[0]?.route_id ?? null);
      setForecastHour(0);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  const activeFrame = analysis?.heatmap_frames[forecastHour];
  const frameTimeLabel = activeFrame
    ? new Date(activeFrame.timestamp_iso).toLocaleString(undefined, {
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-sky-500/15 p-2 text-sky-400 border border-sky-500/30">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight">
              Spotter — Weather-Aware Truck Routing
            </h1>
            <p className="text-xs text-slate-400">
              3 route options &bull; ETA weather checkpoints &bull; load-weight rules &bull; 0–48h heatmap
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-300">
          {RISK_LEGEND.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5">
              <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
              {item.label}
            </span>
          ))}
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        <section className="lg:col-span-4 space-y-4">
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold text-slate-200 flex items-center gap-1.5">
              <Navigation className="h-4 w-4 text-sky-400" /> Trip Parameters
            </h2>

            <div>
              <label className="block text-xs text-slate-400 mb-1" htmlFor="origin">
                Origin
              </label>
              <input
                id="origin"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1" htmlFor="destination">
                Destination
              </label>
              <input
                id="destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1" htmlFor="departure">
                  Departure (Local)
                </label>
                <input
                  id="departure"
                  type="datetime-local"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1" htmlFor="load">
                  Load Weight (lbs)
                </label>
                <input
                  id="load"
                  type="number"
                  min={0}
                  step={500}
                  value={loadWeightLbs}
                  onChange={(e) => setLoadWeightLbs(Number(e.target.value))}
                  required
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">Load presets:</span>
              <div className="flex gap-1.5">
                {LOAD_PRESETS.map((wt) => (
                  <button
                    key={wt}
                    type="button"
                    onClick={() => setLoadWeightLbs(wt)}
                    className={`rounded-md px-2 py-0.5 border ${
                      loadWeightLbs === wt
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-slate-700 bg-slate-950 text-slate-400"
                    }`}
                  >
                    {wt / 1000}k lb
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs text-slate-400 mb-1">
                Checkpoint Interval (miles)
              </span>
              <div className="grid grid-cols-3 gap-2">
                {INTERVAL_OPTIONS.map((interval) => (
                  <button
                    key={interval}
                    type="button"
                    onClick={() => setSampleInterval(interval)}
                    className={`rounded-lg py-1.5 text-xs font-medium border transition ${
                      sampleInterval === interval
                        ? "border-sky-400 bg-sky-500/20 text-sky-200"
                        : "border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600"
                    }`}
                  >
                    Every {interval} mi
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold py-2 text-sm transition"
            >
              {loading ? "Analyzing 3 Routes..." : "Analyze Routes & Weather"}
            </button>

            {errorMessage && (
              <p className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {errorMessage}
              </p>
            )}
          </form>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-200">
              Route Summaries ({analysis?.routes.length ?? 0}/3)
            </h2>
            {analysis?.routes.length ? (
              <div className="space-y-2">
                {analysis.routes.map((route) => (
                  <RouteCard
                    key={route.route_id}
                    route={route}
                    selected={route.route_id === selectedRouteId}
                    onSelect={() => setSelectedRouteId(route.route_id)}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Ranked by: No Travel &rarr; Severe &rarr; High &rarr; Avg risk &rarr; Travel time.
              </p>
            )}
          </div>
        </section>

        <section className="lg:col-span-8 flex flex-col gap-3">
          <div className="relative flex-1 min-h-[460px]">
            <RouteMap
              routes={analysis?.routes ?? []}
              selectedRouteId={selectedRouteId}
              heatmapFrames={analysis?.heatmap_frames ?? []}
              forecastHour={forecastHour}
              showHeatmap={showHeatmap}
              onSelectRoute={setSelectedRouteId}
            />
            <button
              type="button"
              onClick={() => setShowHeatmap((v) => !v)}
              className={`absolute top-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium backdrop-blur transition ${
                showHeatmap
                  ? "border-sky-400/60 bg-slate-950/85 text-sky-200"
                  : "border-slate-700 bg-slate-950/80 text-slate-400"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Heatmap: {showHeatmap ? "On" : "Off"}
            </button>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!analysis?.heatmap_frames.length}
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-slate-200 disabled:opacity-40"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isPlaying ? "Pause" : "Play"}
                </button>
                <span className="font-medium text-slate-200 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-sky-400" />
                  Corridor Weather Forecast (0–48h)
                </span>
              </div>
              <span className="font-mono text-sky-300">
                +{forecastHour}h{frameTimeLabel ? ` • ${frameTimeLabel}` : ""}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={48}
              value={forecastHour}
              onChange={(e) => {
                setIsPlaying(false);
                setForecastHour(Number(e.target.value));
              }}
              className="w-full accent-sky-400"
            />
          </div>
        </section>
      </main>
    </div>
  );
}
