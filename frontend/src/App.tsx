import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CloudRain,
  Layers,
  Map as MapIcon,
  Pause,
  Play,
  Snowflake,
  Truck,
  Wind,
} from "lucide-react";
import RouteMap, { type MapTheme } from "./components/RouteMap";
import { analyzeRoutes } from "./services/api";
import type {
  RiskLevel,
  RouteAnalyzeResponse,
  RouteOptionSummary,
  SampleIntervalMiles,
  WeatherMode,
} from "./types/routing";

const INTERVAL_OPTIONS: SampleIntervalMiles[] = [10, 25, 50];
const LOAD_PRESETS = [20000, 35000, 45000];

const RISK_LEGEND: { label: RiskLevel; dot: string }[] = [
  { label: "Low", dot: "bg-green-600" },
  { label: "Moderate", dot: "bg-amber-600" },
  { label: "High", dot: "bg-orange-600" },
  { label: "Severe", dot: "bg-red-600" },
  { label: "No Travel", dot: "bg-rose-800" },
];

function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.round((seconds % 3600) / 60);
  return `${hrs}h ${mins}m`;
}

function activeLoadRuleHint(weightLbs: number): string {
  if (weightLbs > 40000) {
    return "Active load rule (>40k lb): 35–44 mph → Severe · 45+ mph → No Travel";
  }
  if (weightLbs > 30000) {
    return "Active load rule (>30k lb): 45–54 mph → No Travel";
  }
  return "Standard wind thresholds active (≤30k lb)";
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
      className={`w-full text-left rounded-xl border p-3.5 space-y-2.5 transition focus:outline-none focus:ring-2 focus:ring-[#0b3d4c] ${
        selected
          ? "border-[#0b3d4c] bg-[#0b3d4c]/[0.04] shadow-sm"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{route.name}</p>
          <p className="text-xs text-slate-600 tabular-nums mt-0.5">
            {route.total_miles.toFixed(0)} mi &bull; {formatDuration(route.travel_time_seconds)} &bull;
            Avg risk {route.average_risk_score.toFixed(2)}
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

      {route.recommendation_reason && (
        <p className="text-[11px] leading-snug text-[#0b3d4c] font-medium">
          {route.recommendation_reason}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700 tabular-nums">
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
          <Wind className="h-3 w-3 text-slate-500" />
          Peak {route.peak_wind_mph.toFixed(0)} mph
        </span>
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
          <CloudRain className="h-3 w-3 text-slate-500" />
          {route.peak_rain_in_hr.toFixed(2)} in/h
        </span>
        {route.peak_snow_in_hr > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5">
            <Snowflake className="h-3 w-3 text-slate-500" />
            {route.peak_snow_in_hr.toFixed(2)} in/h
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

      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 tabular-nums">
        <span>No Travel: {route.no_travel_miles.toFixed(0)} mi</span>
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
  const [weatherMode, setWeatherMode] = useState<WeatherMode>("live");
  const [mapTheme, setMapTheme] = useState<MapTheme>("positron");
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

  async function runAnalysis(modeOverride?: WeatherMode) {
    const activeMode = modeOverride ?? weatherMode;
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
        weather_mode: activeMode,
      });
      setAnalysis(result);
      setSelectedRouteId(result.routes[0]?.route_id ?? null);
      setForecastHour(0);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? `${err.message} Verify city/state names or choose a departure within +5 days.`
          : "Unable to analyze routes. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runAnalysis();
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
    <div className="min-h-screen lg:h-screen bg-[#f6f7f9] text-slate-900 flex flex-col">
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

          {analysis && (
            <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
              <span>{analysis.origin_label}</span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
              <span>{analysis.destination_label}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setWeatherMode("live")}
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
              onClick={() => setWeatherMode("storm_demo")}
              title="Simulates a 46 mph storm front on Route 1 so you can test load-weight overrides anytime"
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                weatherMode === "storm_demo"
                  ? "bg-[#0b3d4c] text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Storm Demo
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs text-slate-600">
            {RISK_LEGEND.map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
                {item.label}
              </span>
            ))}
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <aside className="w-full lg:w-[400px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white overflow-y-auto p-4 space-y-4">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="origin">
                  Origin
                </label>
                <input
                  id="origin"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="e.g. Chicago, IL or Campina Grande, PB"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
                />
              </div>

              <div>
                <label
                  className="block text-xs font-medium text-slate-700 mb-1"
                  htmlFor="destination"
                >
                  Destination
                </label>
                <input
                  id="destination"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="e.g. Dallas, TX or Brasília, DF"
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  className="block text-xs font-medium text-slate-700 mb-1"
                  htmlFor="departure"
                >
                  Departure (Local)
                </label>
                <input
                  id="departure"
                  type="datetime-local"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 tabular-nums focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="load">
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
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 tabular-nums focus:border-[#0b3d4c] focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]/20"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">Load presets</span>
                <div className="flex gap-1.5">
                  {LOAD_PRESETS.map((wt) => (
                    <button
                      key={wt}
                      type="button"
                      onClick={() => setLoadWeightLbs(wt)}
                      className={`rounded-md px-2 py-0.5 border font-medium tabular-nums transition ${
                        loadWeightLbs === wt
                          ? "border-[#0b3d4c] bg-[#0b3d4c]/10 text-[#0b3d4c]"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {wt / 1000}k lb
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5">
                {activeLoadRuleHint(loadWeightLbs)}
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
                    onClick={() => setSampleInterval(interval)}
                    className={`rounded-lg py-1.5 text-xs font-medium border tabular-nums transition ${
                      sampleInterval === interval
                        ? "border-[#0b3d4c] bg-[#0b3d4c]/10 text-[#0b3d4c]"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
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
              className="w-full rounded-lg bg-[#0b3d4c] hover:bg-[#09303c] disabled:opacity-50 text-white font-semibold py-2.5 text-sm transition cursor-pointer"
            >
              {loading ? "Analyzing Routes & Weather..." : "Analyze 3 Routes"}
            </button>

            {errorMessage && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {errorMessage}
              </div>
            )}
          </form>

          <div className="border-t border-slate-200 pt-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Route Comparison ({analysis?.routes.length ?? 0}/3)
              </h2>
              {analysis?.weather_mode === "storm_demo" && (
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
            ) : analysis?.routes.length ? (
              <div className="space-y-2.5">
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
              <p className="text-xs text-slate-500">
                Ranked automatically by No Travel miles &rarr; Severe miles &rarr; High miles &rarr;
                Avg risk &rarr; Travel time.
              </p>
            )}
          </div>
        </aside>

        <section className="relative flex-1 min-h-[480px] flex flex-col">
          <div className="relative flex-1">
            <RouteMap
              routes={analysis?.routes ?? []}
              selectedRouteId={selectedRouteId}
              heatmapFrames={analysis?.heatmap_frames ?? []}
              forecastHour={forecastHour}
              showHeatmap={showHeatmap}
              mapTheme={mapTheme}
              onSelectRoute={setSelectedRouteId}
            />

            <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowHeatmap((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-sm transition ${
                  showHeatmap
                    ? "border-[#0b3d4c] bg-[#0b3d4c] text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Heatmap: {showHeatmap ? "On" : "Off"}
              </button>

              <button
                type="button"
                onClick={() => setMapTheme((t) => (t === "positron" ? "liberty" : "positron"))}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition"
              >
                <MapIcon className="h-3.5 w-3.5 text-slate-500" />
                Map: {mapTheme === "positron" ? "Clean" : "Roads"}
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={!analysis?.heatmap_frames.length}
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {isPlaying ? "Pause" : "Play"}
                </button>
                <span className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#0b3d4c]" />
                  Corridor Forecast Slider (0–48h)
                </span>
              </div>
              <span className="font-mono font-medium text-[#0b3d4c] tabular-nums">
                +{forecastHour}h{frameTimeLabel ? ` · ${frameTimeLabel}` : ""}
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
              className="w-full accent-[#0b3d4c] cursor-pointer"
            />
          </div>
        </section>
      </main>
    </div>
  );
}
