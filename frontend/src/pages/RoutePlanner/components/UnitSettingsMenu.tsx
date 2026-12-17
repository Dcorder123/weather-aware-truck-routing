import { useEffect, useRef, useState } from "react";
import { Check, Settings } from "lucide-react";
import type { UnitSystem } from "../../../types/routing";

interface UnitSettingsMenuProps {
  unitSystem: UnitSystem;
  onChange: (next: UnitSystem) => void;
}

const OPTIONS: { value: UnitSystem; title: string; detail: string }[] = [
  {
    value: "imperial",
    title: "Imperial (US)",
    detail: "mi · mph · in/h · lb",
  },
  {
    value: "metric",
    title: "Métrico (SI)",
    detail: "km · km/h · mm/h · kg",
  },
];

export default function UnitSettingsMenu({
  unitSystem,
  onChange,
}: UnitSettingsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", handleKey);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="Measurement unit settings"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-[#0b3d4c]"
      >
        <Settings className="h-3.5 w-3.5 text-slate-600" />
        <span className="tabular-nums">{unitSystem === "metric" ? "SI (km/kg)" : "US (mi/lb)"}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Unit system"
          className="absolute right-0 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-lg z-30 space-y-1"
        >
          <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Measurement Units
          </p>
          {OPTIONS.map((opt) => {
            const active = unitSystem === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                  active
                    ? "bg-[#0b3d4c]/10 text-[#0b3d4c] font-semibold"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <div>
                  <div>{opt.title}</div>
                  <div className="text-[11px] font-normal text-slate-500">{opt.detail}</div>
                </div>
                {active && <Check className="h-4 w-4 text-[#0b3d4c]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
