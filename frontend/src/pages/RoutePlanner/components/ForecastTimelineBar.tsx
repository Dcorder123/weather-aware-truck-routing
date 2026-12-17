import { Clock, Pause, Play } from "lucide-react";

interface ForecastTimelineBarProps {
  forecastHour: number;
  isPlaying: boolean;
  hasFrames: boolean;
  timestampIso?: string;
  onTogglePlay: () => void;
  onChangeHour: (hour: number) => void;
}

export default function ForecastTimelineBar({
  forecastHour,
  isPlaying,
  hasFrames,
  timestampIso,
  onTogglePlay,
  onChangeHour,
}: ForecastTimelineBarProps) {
  const frameTimeLabel = timestampIso
    ? new Date(timestampIso).toLocaleString(undefined, {
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="border-t border-slate-200 bg-white px-4 py-3 space-y-2">
      <div className="flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={!hasFrames}
            onClick={onTogglePlay}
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
        onChange={(e) => onChangeHour(Number(e.target.value))}
        className="w-full accent-[#0b3d4c] cursor-pointer"
      />
    </div>
  );
}
