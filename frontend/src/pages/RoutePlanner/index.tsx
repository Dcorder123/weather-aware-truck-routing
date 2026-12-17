import { Layers, Map as MapIcon } from "lucide-react";
import DispatchHeader from "./components/DispatchHeader";
import ForecastTimelineBar from "./components/ForecastTimelineBar";
import RouteMap from "./components/RouteMap";
import RouteSummaryList from "./components/RouteSummaryList";
import TripParametersForm from "./components/TripParametersForm";
import { useRouteAnalysis } from "./hooks/useRouteAnalysis";
import { useUnitSystem } from "./hooks/useUnitSystem";

export default function RoutePlannerPage() {
  const { unitSystem, setUnitSystem } = useUnitSystem();
  const planner = useRouteAnalysis();
  const activeFrame = planner.analysis?.heatmap_frames[planner.forecastHour];

  return (
    <div className="min-h-screen lg:h-screen bg-[#f6f7f9] text-slate-900 flex flex-col">
      <DispatchHeader
        weatherMode={planner.weatherMode}
        onChangeWeatherMode={planner.changeWeatherMode}
        unitSystem={unitSystem}
        onChangeUnitSystem={setUnitSystem}
      />

      <main className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        <aside className="w-full lg:w-[400px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white overflow-y-auto p-4 space-y-4">
          <TripParametersForm
            origin={planner.origin}
            onChangeOrigin={planner.setOrigin}
            destination={planner.destination}
            onChangeDestination={planner.setDestination}
            departureTime={planner.departureTime}
            onChangeDepartureTime={planner.setDepartureTime}
            loadWeightLbs={planner.loadWeightLbs}
            onChangeLoadWeightLbs={planner.setLoadWeightLbs}
            onSelectLoadPreset={planner.selectLoadPreset}
            sampleInterval={planner.sampleInterval}
            onChangeSampleInterval={planner.selectInterval}
            unitSystem={unitSystem}
            loading={planner.loading}
            isStale={planner.isStale}
            errorMessage={planner.errorMessage}
            onSubmit={() => void planner.runAnalysis()}
          />

          <RouteSummaryList
            routes={planner.analysis?.routes ?? []}
            selectedRouteId={planner.selectedRouteId}
            originLabel={planner.analysis?.origin_label}
            destinationLabel={planner.analysis?.destination_label}
            weatherMode={planner.analysis?.weather_mode}
            unitSystem={unitSystem}
            loading={planner.loading}
            isStale={planner.isStale}
            onSelectRoute={planner.setSelectedRouteId}
          />
        </aside>

        <section className="relative flex-1 min-h-[480px] flex flex-col">
          <div className="relative flex-1">
            <RouteMap
              routes={planner.analysis?.routes ?? []}
              selectedRouteId={planner.selectedRouteId}
              heatmapFrames={planner.analysis?.heatmap_frames ?? []}
              forecastHour={planner.forecastHour}
              showHeatmap={planner.showHeatmap}
              mapTheme={planner.mapTheme}
              unitSystem={unitSystem}
              onSelectRoute={planner.setSelectedRouteId}
            />

            <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
              <button
                type="button"
                onClick={() => planner.setShowHeatmap((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium shadow-sm transition ${
                  planner.showHeatmap
                    ? "border-[#0b3d4c] bg-[#0b3d4c] text-white"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Heatmap: {planner.showHeatmap ? "On" : "Off"}
              </button>

              <button
                type="button"
                onClick={() =>
                  planner.setMapTheme((t) => (t === "positron" ? "liberty" : "positron"))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition"
              >
                <MapIcon className="h-3.5 w-3.5 text-slate-500" />
                Map: {planner.mapTheme === "positron" ? "Clean" : "Roads"}
              </button>
            </div>
          </div>

          <ForecastTimelineBar
            forecastHour={planner.forecastHour}
            isPlaying={planner.isPlaying}
            hasFrames={Boolean(planner.analysis?.heatmap_frames.length)}
            timestampIso={activeFrame?.timestamp_iso}
            onTogglePlay={() => planner.setIsPlaying((p) => !p)}
            onChangeHour={(hour) => {
              planner.setIsPlaying(false);
              planner.setForecastHour(hour);
            }}
          />
        </section>
      </main>
    </div>
  );
}
