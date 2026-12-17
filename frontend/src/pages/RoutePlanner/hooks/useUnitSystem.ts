import { useEffect, useState } from "react";
import type { UnitSystem } from "../../../types/routing";

const STORAGE_KEY = "spotter_unit_system";

function readInitialUnitSystem(): UnitSystem {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === "metric" ? "metric" : "imperial";
  } catch {
    return "imperial";
  }
}

export function useUnitSystem() {
  const [unitSystem, setUnitSystem] = useState<UnitSystem>(readInitialUnitSystem);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, unitSystem);
    } catch {
      // Ignore storage quota / privacy mode errors.
    }
  }, [unitSystem]);

  return { unitSystem, setUnitSystem };
}
