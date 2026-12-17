# Backend Rules (`backend/AGENTS.md`)

> Inherits root `AGENTS.md`. Governs all Django, DRF, domain, and service modules.

## 1. Domain Purity (`routing/domain/`)
- Zero imports from `django`, `rest_framework`, `httpx`, `redis`, or `os.environ`.
- Every function in `routing/domain/` must be deterministic, typed, and unit-testable with stdlib `unittest` or `pytest`.
- Never use floating-point gaps in threshold comparisons. Follow the exact boundary rules in root `AGENTS.md`.

## 2. Services & External APIs (`routing/services/`)
- Always set explicit HTTP timeouts (`HTTP_TIMEOUT_SECONDS`, default `10s`).
- Batch weather coordinate requests to Open-Meteo instead of firing N sequential HTTP calls per checkpoint.
- Cache geocoding, routing, and forecast payloads in Django cache (Redis in Docker/prod, `LocMemCache` locally).
- Raise typed domain/service exceptions so views return clean JSON error payloads (`400`, `502`, `503`).

## 3. Views & Serializers
- Views must stay thin: validate with DRF serializers -> invoke service/domain -> serialize response.
- Keep `GET /api/health/` fast and dependency-free so platform healthchecks pass immediately.

## 4. Verification
- Run `python3 -m unittest discover -s backend/routing/tests -v` after any domain or sampler change.
- Run `ruff check .` and `pytest` before committing.
