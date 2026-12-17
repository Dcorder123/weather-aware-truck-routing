# AGENTS.md — Weather-Aware Truck Routing (Spotter Full Stack Challenge)

> Governing engineering rules for AI agents and contributors working in this repository.

## 1. Core Mission & Priority

**"Prioritize correctness and clarity over extra features."**

Every decision must serve the Spotter evaluation rubric:
- **40%** — Routes, Weather, Risk & Recommendation logic
- **40%** — UI, Map & Heatmap smoothness and performance (60 FPS 0–48h slider scrubbing)
- **15%** — Code quality (pure domain layer, strict types, modular boundaries, deterministic tests)
- **5%** — Documentation & 5–10 min Loom walkthrough readiness

---

## 2. Architecture Boundaries

```text
weather-aware-truck-routing/
├── backend/
│   ├── config/                # Django settings, URLs, WSGI/ASGI
│   └── routing/
│       ├── domain/            # PURE Python stdlib ONLY (zero Django/HTTP imports)
│       ├── services/          # External providers (Routing, Open-Meteo, Heatmap, Sampler)
│       ├── serializers.py     # DRF input/output contracts
│       ├── views.py           # Thin HTTP adapters
│       └── tests/             # Unit & integration tests (unittest + pytest)
└── frontend/
    └── src/
        ├── types/             # TypeScript contracts mirrored from backend
        ├── services/          # HTTP API client
        ├── components/        # MapLibre GL JS map, 0–48h slider, route cards, trip form
        └── App.tsx            # State orchestration
```

### Hard Rules
1. **Pure Domain Layer (`backend/routing/domain/`)**: Never import Django, DRF, `httpx`, `requests`, or Redis inside `domain/`. All risk rules, load overrides, and recommendation ranking live here as pure, deterministic Python functions.
2. **Thin Views**: Django views validate payloads via DRF serializers, call services/domain functions, and serialize responses. No business math inside views or serializers.
3. **API Caching & Resilience**: Cache geocoding, routing, and Open-Meteo calls in Redis (with `LocMemCache` fallback for local/test runs). Always set explicit HTTP timeouts (`<= 10s`).
4. **Zero Network Calls on Slider Scrub**: The 0–48h forecast frames along the trip corridor must be returned in the route analysis payload (or fetched once per query) and preloaded into MapLibre GL JS GeoJSON sources so dragging the 0–48h slider runs entirely on the GPU at 60 FPS.

---

## 3. Exact Risk, Load & Recommendation Specification

### Risk Levels (`IntEnum`)
`LOW (1) < MODERATE (2) < HIGH (3) < SEVERE (4) < NO_TRAVEL (5)`

### Checkpoint Weather Thresholds (Exclusive upper bounds unless noted)
| Condition | Low | Moderate | High | Severe | No Travel |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Wind (mph)** | `< 25` | `25 <= w < 35` | `35 <= w < 45` | `45 <= w < 55` | `>= 55` |
| **Rain (in/hr)** | `< 0.10` | `0.10 <= r <= 0.25` | `0.25 < r <= 0.50` | `0.50 < r <= 1.00` | `> 1.00` |
| **Snow (in/hr)** | `< 0.5` | `0.5 <= s <= 1.0` | `1.0 < s <= 2.0` | `2.0 < s <= 3.0` | `> 3.0` |

### Load Weight Rules (Strict `>` comparisons)
Applied on top of wind speed at every checkpoint:
- Wind `>= 55 mph` -> **`NO_TRAVEL`** for **any** load weight.
- Wind `45–54 mph` (`45 <= w < 55`) **and** `load_weight_lbs > 30_000` -> **`NO_TRAVEL`**.
- Wind `35–44 mph` (`35 <= w < 45`) **and** `load_weight_lbs > 40_000` -> **`SEVERE`**.

**Checkpoint Risk**: `max(wind_with_load_risk, rain_risk, snow_risk)`.

### Route Sampling & ETA
- Generate **3 route options** via the routing provider.
- Sample checkpoints every **`10`, `25`, or `50` miles** along the route geometry (plus origin at mile `0` and destination at total miles).
- Compute each checkpoint's ETA from `departure_time + (cumulative_distance / total_distance) * total_duration` (or leg-level durations when available) and query forecast weather matching that checkpoint ETA.

### Route Recommendation Tie-Breaker Order (Ascending — smallest wins)
1. **`no_travel_miles`** (safety gate: avoid routes with any No Travel miles first)
2. **`severe_miles`** (fewest Severe miles)
3. **`high_miles`** (fewest High miles)
4. **`average_risk_score`** (distance-weighted mean of checkpoint `RiskLevel` scores; arithmetic mean fallback if distance is 0)
5. **`travel_time_seconds`** (shortest travel time)

---

## 4. API Contracts

### `GET /api/health/`
Returns `200 OK`:
```json
{ "status": "ok", "service": "weather-aware-truck-routing" }
```

### `POST /api/routes/analyze/`
Request body:
```json
{
  "origin": "Chicago, IL",
  "destination": "Dallas, TX",
  "departure_time": "2026-12-17T12:00:00Z",
  "load_weight_lbs": 35000,
  "sample_interval_miles": 25
}
```
Validation:
- `origin`, `destination`: non-empty strings
- `departure_time`: ISO 8601 datetime (UTC-aware preferred)
- `load_weight_lbs`: float `>= 0`
- `sample_interval_miles`: integer in `{10, 25, 50}` (default `25`)

---

## 5. Testing, Quality & Git Conventions

- **Backend tests**: Run `python3 -m unittest discover -s backend/routing/tests -v` (zero external network calls) or `pytest` inside `backend/`.
- **Backend lint**: `ruff check .` in `backend/`.
- **Frontend check**: `npx tsc --noEmit && npm run build` in `frontend/`.
- **Commits**: Use Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- **Secrets**: Never commit `.env` or API keys; keep `.env.example` updated.
- Subdirectory rules: see `backend/AGENTS.md` and `frontend/AGENTS.md`.
