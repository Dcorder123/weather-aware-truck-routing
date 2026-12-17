# Weather-Aware Truck Routing

A **React + Django** web application that helps truck drivers and dispatchers choose the safest, most efficient route based on **real-time/forecast weather**, **cargo load weight**, and **travel time** — built for the **Spotter Full Stack Developer Challenge**.

---

## Overview & Key Capabilities

- **3 Route Options**: Compares up to 3 alternative driving routes between any origin and destination.
- **ETA-Matched Weather Sampling**: Samples checkpoints every **10 / 25 / 50 miles** along each route and evaluates forecast weather at the truck's **estimated arrival time (ETA)** at each checkpoint.
- **Load-Aware Risk Engine**: Applies wind, rain, snow, and cargo weight threshold rules to classify every checkpoint (`Low`, `Moderate`, `High`, `Severe`, `No Travel`).
- **Deterministic Route Recommendation**: Ranks all routes by safety first (`No Travel` miles -> `Severe` miles -> `High` miles -> lowest distance-weighted average risk -> shortest travel time).
- **Interactive Map & 0–48h Corridor Heatmap**: Renders routes, checkpoints, risk levels, ETAs, route summaries, and a GPU-accelerated **0–48 hour forecast heatmap** along the trip corridor using **MapLibre GL JS**.

---

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript + MapLibre GL JS"] -->|"POST /api/routes/analyze/"| API["Django REST Framework API"]
    API --> Cache[("Redis Cache")]
    API --> Router["Routing & Geocoding Provider (ORS / OSRM)"]
    API --> Sampler["Checkpoint Sampler (10 / 25 / 50 mi + ETA)"]
    Sampler --> Weather["Weather Provider (Open-Meteo 0-48h)"]
    Weather --> Domain["Pure Python Risk & Load Engine"]
    Domain --> API
    API -->|"Routes + Checkpoints + 0-48h Corridor Frames"| UI
```

### Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Backend** | Python 3.12, Django 5.1, Django REST Framework | Clean validation, modular service layer, pure-Python testable domain engine |
| **Caching** | Redis 7 (`django-redis`, `LocMemCache` fallback) | Caches geocoding, route geometries, and Open-Meteo forecasts |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS | Fast, strict-typed UI with minimal bundle overhead |
| **Mapping & Heatmap** | MapLibre GL JS (`maplibre-gl`) | Native WebGL `heatmap` layer for 60 FPS scrubbing across the 0–48h slider with zero mandatory map key |
| **External APIs** | OpenRouteService / OSRM + Open-Meteo | Alternative route geometry + free hourly 0–48h wind/rain/snow forecasts |
| **CI / Infra** | Docker Compose, GitHub Actions, Ruff, Pytest | Reproducible local stack and automated verification |

---

## Risk, Load & Recommendation Rules

### 1. Checkpoint Weather Thresholds

| Condition | Low (1) | Moderate (2) | High (3) | Severe (4) | No Travel (5) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Wind** | `< 25 mph` | `25–34 mph` | `35–44 mph` | `45–54 mph` | `>= 55 mph` |
| **Rain** | `< 0.10 in/hr` | `0.10–0.25 in/hr` | `0.25–0.50 in/hr` | `0.50–1.00 in/hr` | `> 1.00 in/hr` |
| **Snow** | `< 0.5 in/hr` | `0.5–1.0 in/hr` | `1.0–2.0 in/hr` | `2.0–3.0 in/hr` | `> 3.0 in/hr` |

### 2. Load Weight Overrides

- **Wind `>= 55 mph`** -> **`No Travel`** for any load weight
- **Wind `45–54 mph` + Load `> 30,000 lb`** -> **`No Travel`**
- **Wind `35–44 mph` + Load `> 40,000 lb`** -> **`Severe`**

Each checkpoint's final risk level is `max(wind_with_load_risk, rain_risk, snow_risk)`.

### 3. Route Recommendation Priority

Routes are ranked in ascending order by:
1. **Fewest `No Travel` miles** *(safety gate)*
2. **Fewest `Severe` miles**
3. **Fewest `High` miles**
4. **Lowest distance-weighted average risk score**
5. **Shortest travel time**

---

## Project Structure

```text
weather-aware-truck-routing/
├── AGENTS.md                       # Root rules for AI agents & contributors
├── README.md                       # Project documentation
├── Makefile                        # Dev/test shortcuts
├── docker-compose.yml              # Redis + Django backend + Vite frontend
├── .env.example                    # Environment configuration template
├── .github/workflows/ci.yml        # Automated lint, type-check, build & unit tests
├── backend/
│   ├── AGENTS.md                   # Backend architecture & domain rules
│   ├── Dockerfile
│   ├── manage.py
│   ├── pyproject.toml              # Ruff & Pytest configuration
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   ├── config/                     # Django settings, urls, wsgi/asgi
│   └── routing/
│       ├── domain/
│       │   └── risk_rules.py       # Pure Python risk, load & ranking engine
│       ├── services/
│       │   ├── checkpoint_sampler.py # 10/25/50-mile haversine sampler + ETA
│       │   ├── routing_provider.py # Routing & geocoding provider interface
│       │   ├── weather_provider.py # Open-Meteo 0–48h forecast provider interface
│       │   └── corridor_heatmap.py # Corridor grid & 0–48h GeoJSON frame builder
│       ├── serializers.py          # DRF request/response contracts
│       ├── views.py                # /api/health/ and /api/routes/analyze/
│       └── tests/
│           ├── test_risk_rules.py
│           └── test_checkpoint_sampler.py
└── frontend/
    ├── AGENTS.md                   # Frontend & WebGL map performance rules
    ├── Dockerfile
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx                 # Base trip form, map viewport, route cards & 0–48h slider
        ├── services/api.ts         # Backend API client
        └── types/routing.ts        # Shared TypeScript domain contracts
```

---

## Getting Started

### Prerequisites

- Python `3.12+`
- Node.js `22+` and `npm`
- Docker & Docker Compose *(optional, recommended for Redis + full stack)*

### 1. Configure Environment

```bash
cp .env.example .env
```

Key environment variables (see `.env.example` for full list):
- `DJANGO_SECRET_KEY`: Django secret key (defaults to a dev-only key locally)
- `REDIS_URL`: e.g. `redis://localhost:6379/0` (falls back to `LocMemCache` when unset)
- `ROUTING_PROVIDER`: `ors` or `osrm`
- `ORS_API_KEY`: OpenRouteService API key (required when using ORS)
- `VITE_API_BASE_URL`: Backend URL for the frontend (defaults to `/api` via Vite proxy)

### 2. Run with Docker Compose

```bash
docker compose up --build
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8000/api/health/`

### 3. Run Locally (Without Docker)

**Backend:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
python manage.py runserver 8000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

---

## API Endpoints

### `GET /api/health/`

```json
{
  "status": "ok",
  "service": "weather-aware-truck-routing"
}
```

### `POST /api/routes/analyze/`

**Request:**
```json
{
  "origin": "Chicago, IL",
  "destination": "Dallas, TX",
  "departure_time": "2026-12-17T12:00:00Z",
  "load_weight_lbs": 35000,
  "sample_interval_miles": 25
}
```

> **Note (Current Milestone):** The base scaffold, DRF validation contract, pure-Python risk/load/recommendation engine, and 10/25/50-mile checkpoint ETA sampler are implemented and unit-tested. `POST /api/routes/analyze/` validates the payload and returns `501 Not Implemented` until the live routing and Open-Meteo adapters are wired in the next milestone.

---

## Testing & Linting

```bash
# Pure-Python domain & sampler tests (runs offline with stdlib unittest or pytest)
python3 -m unittest discover -s backend/routing/tests -v

# With pytest & ruff (inside backend/.venv)
cd backend && ruff check . && pytest

# Frontend type-check & production build
cd frontend && npx tsc --noEmit && npm run build
```

---

## Deliverables Checklist

- [x] Project scaffold (`React + TypeScript + Vite` + `Django + DRF`)
- [x] Core Risk, Load Weight & Recommendation domain engine + unit tests
- [x] 10 / 25 / 50 mile checkpoint & ETA sampler + unit tests
- [ ] Live Routing + Geocoding integration (3 route options)
- [ ] Live Open-Meteo 0–48h checkpoint + corridor heatmap integration
- [ ] Interactive MapLibre GL JS map + 60 FPS 0–48h forecast slider UI
- [ ] Public cloud deployment (Frontend + Backend + Redis)
- [ ] 5–10 min Loom walkthrough video
