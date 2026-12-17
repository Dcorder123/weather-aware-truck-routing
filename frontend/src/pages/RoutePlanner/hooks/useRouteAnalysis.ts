import { useEffect, useState } from "react";
import { analyzeRoutes } from "../../../services/api";
import type {
  RouteAnalyzeResponse,
  SampleIntervalMiles,
  WeatherMode,
} from "../../../types/routing";
import type { MapTheme } from "../components/RouteMap";

function defaultLocalDeparture(): string {
  const local = new Date(Date.now() + 30 * 60_000);
  local.setMinutes(local.getMinutes() - local.getTimezoneOffset());
  return local.toISOString().slice(0, 16);
}

interface AnalysisOverrides {
  weatherMode?: WeatherMode;
  loadWeightLbs?: number;
  sampleInterval?: SampleIntervalMiles;
}

export function useRouteAnalysis() {
  const [origin, setOrigin] = useState("Chicago, IL");
  const [destination, setDestination] = useState("Dallas, TX");
  const [departureTime, setDepartureTime] = useState(defaultLocalDeparture);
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
  const [lastQueryKey, setLastQueryKey] = useState<string | null>(null);

  const currentQueryKey = `${origin.trim()}|${destination.trim()}|${departureTime}|${loadWeightLbs}|${sampleInterval}|${weatherMode}`;
  const isStale = Boolean(analysis && lastQueryKey && lastQueryKey !== currentQueryKey);

  useEffect(() => {
    if (!isPlaying || !analysis?.heatmap_frames.length) return;
    const timer = window.setInterval(() => {
      setForecastHour((prev) => (prev >= 48 ? 0 : prev + 1));
    }, 250);
    return () => window.clearInterval(timer);
  }, [isPlaying, analysis]);

  async function runAnalysis(overrides?: AnalysisOverrides) {
    const nextWeatherMode = overrides?.weatherMode ?? weatherMode;
    const nextLoadWeight = overrides?.loadWeightLbs ?? loadWeightLbs;
    const nextInterval = overrides?.sampleInterval ?? sampleInterval;
    const queryKey = `${origin.trim()}|${destination.trim()}|${departureTime}|${nextLoadWeight}|${nextInterval}|${nextWeatherMode}`;

    setLoading(true);
    setErrorMessage(null);
    setIsPlaying(false);
    try {
      const result = await analyzeRoutes({
        origin,
        destination,
        departure_time: new Date(departureTime).toISOString(),
        load_weight_lbs: nextLoadWeight,
        sample_interval_miles: nextInterval,
        weather_mode: nextWeatherMode,
      });
      setAnalysis(result);
      setLastQueryKey(queryKey);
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

  function changeWeatherMode(nextMode: WeatherMode) {
    setWeatherMode(nextMode);
    if (analysis) {
      void runAnalysis({ weatherMode: nextMode });
    }
  }

  function selectLoadPreset(lbs: number) {
    setLoadWeightLbs(lbs);
    if (analysis) {
      void runAnalysis({ loadWeightLbs: lbs });
    }
  }

  function selectInterval(interval: SampleIntervalMiles) {
    setSampleInterval(interval);
    if (analysis) {
      void runAnalysis({ sampleInterval: interval });
    }
  }

  return {
    origin,
    setOrigin,
    destination,
    setDestination,
    departureTime,
    setDepartureTime,
    loadWeightLbs,
    setLoadWeightLbs,
    selectLoadPreset,
    sampleInterval,
    selectInterval,
    weatherMode,
    changeWeatherMode,
    mapTheme,
    setMapTheme,
    forecastHour,
    setForecastHour,
    isPlaying,
    setIsPlaying,
    showHeatmap,
    setShowHeatmap,
    loading,
    isStale,
    errorMessage,
    analysis,
    selectedRouteId,
    setSelectedRouteId,
    runAnalysis,
  };
}
