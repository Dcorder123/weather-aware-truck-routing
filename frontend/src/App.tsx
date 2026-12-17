import { useState, type FormEvent } from "react";
import { analyzeRoutes } from "./services/api";
import type {
  RouteAnalyzeResponse,
  SampleIntervalMiles,
} from "./types/routing";

const INTERVAL_OPTIONS: SampleIntervalMiles[] = [10, 25, 50];

export default function App() {
  const [origin, setOrigin] = useState("Chicago, IL");
  const [destination, setDestination] = useState("Dallas, TX");
  const [departureTime, setDepartureTime] = useState(() =>
    new Date().toISOString().slice(0, 16),
  );
  const [loadWeightLbs, setLoadWeightLbs] = useState(35000);
  const [sampleInterval, setSampleInterval] = useState<SampleIntervalMiles>(25);
  const [forecastHour, setForecastHour] = useState(0);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<RouteAnalyzeResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setStatusMessage(null);
    try {
      const result = await analyzeRoutes({
        origin,
        destination,
        departure_time: new Date(departureTime).toISOString(),
        load_weight_lbs: loadWeightLbs,
        sample_interval_miles: sampleInterval,
      });
      setAnalysis(result);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Spotter — Weather-Aware Truck Routing
          </h1>
          <p className="text-xs text-slate-400">
            3-route weather risk analysis, load-weight rules &amp; 0–48h corridor heatmap
          </p>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300 border border-emerald-500/30">
          Base Scaffold Ready
        </span>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4">
        <section className="lg:col-span-4 space-y-4">
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
          >
            <h2 className="text-sm font-semibold text-slate-200">Trip Parameters</h2>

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
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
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

            {statusMessage && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {statusMessage}
              </p>
            )}
          </form>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <h2 className="text-sm font-semibold text-slate-200">
              Route Summaries ({analysis?.routes.length ?? 0}/3)
            </h2>
            <p className="text-xs text-slate-400">
              Ranked by: No Travel miles &rarr; Severe miles &rarr; High miles &rarr; Avg risk &rarr; Travel time.
            </p>
          </div>
        </section>

        <section className="lg:col-span-8 flex flex-col gap-4">
          <div className="flex-1 min-h-[420px] rounded-xl border border-slate-800 bg-slate-900/50 flex items-center justify-center p-6 text-center">
            <div className="max-w-md space-y-2">
              <p className="text-sm font-medium text-slate-200">
                MapLibre GL JS Viewport Placeholder
              </p>
              <p className="text-xs text-slate-400">
                Next milestone: render the 3 candidate routes, risk-colored checkpoints with ETAs,
                and the GPU-accelerated corridor weather heatmap.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                Corridor Weather Forecast Slider (0–48h)
              </span>
              <span className="font-mono text-sky-300">+{forecastHour}h</span>
            </div>
            <input
              type="range"
              min={0}
              max={48}
              value={forecastHour}
              onChange={(e) => setForecastHour(Number(e.target.value))}
              className="w-full accent-sky-400"
            />
          </div>
        </section>
      </main>
    </div>
  );
}
