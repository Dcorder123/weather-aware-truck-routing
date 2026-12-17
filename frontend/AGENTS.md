# Frontend Rules (`frontend/AGENTS.md`)

> Inherits root `AGENTS.md`. Governs React, TypeScript, Tailwind CSS, and MapLibre GL JS code.

## 1. Map & 0–48h Heatmap Performance (40% of Evaluation)
- **Use MapLibre GL JS (`maplibre-gl`)** with native WebGL `heatmap` and `line`/`circle` layers.
- **Zero Network Calls on Slider Scrub:** All 0–48h forecast frames must be preloaded in memory from the analysis response. Scrubbing the 0–48h slider updates a single GeoJSON source (`source.setData(...)` or `requestAnimationFrame`-throttled frame switch) with zero API calls.
- **Smooth Camera & Legend:** Fit map bounds cleanly to the 3 candidate routes and highlight the recommended route distinctly (color + line width) while dimming non-selected alternatives.

## 2. Type Safety & API Contracts
- TypeScript `strict: true` is mandatory. Never use `any` for API responses.
- Keep `src/types/routing.ts` synchronized with `backend/routing/serializers.py` and `risk_rules.py`.

## 3. UI Clarity
- Prioritize clarity: Origin, Destination, Departure Date/Time, Load Weight (lbs), and Sample Interval (`10` / `25` / `50` miles) must be immediately accessible.
- Always show explicit risk colors (`Low`, `Moderate`, `High`, `Severe`, `No Travel`), ETAs, and clear "Recommended" vs "No Travel" badges on route cards.
