"""Shared HTTP client, caching, UTC helpers, and error types."""

from __future__ import annotations

import os
from datetime import UTC, datetime
from typing import Any, Protocol


class ServiceError(Exception):
    """Domain/upstream error mapped cleanly to an HTTP status code."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def ensure_utc(dt: datetime) -> datetime:
    """Normalize a naive or aware datetime into UTC."""
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


class HttpRequester(Protocol):
    """Minimal HTTP JSON client protocol for dependency injection in tests."""

    def get_json(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        """Send an HTTP GET request and decode JSON."""
        ...

    def post_json(
        self,
        url: str,
        json_body: dict[str, Any],
        headers: dict[str, str] | None = None,
    ) -> Any:
        """Send an HTTP POST JSON request and decode JSON."""
        ...


class HttpxRequester:
    """Production HTTP requester backed by a reusable httpx.Client."""

    def __init__(self, timeout_seconds: float | None = None, user_agent: str | None = None) -> None:
        self.timeout_seconds = (
            timeout_seconds
            if timeout_seconds is not None
            else float(os.environ.get("HTTP_TIMEOUT_SECONDS", "6"))
        )
        self.user_agent = user_agent or os.environ.get(
            "HTTP_USER_AGENT", "weather-aware-truck-routing/0.1 (portfolio)"
        )
        self._client: Any = None

    def _get_client(self) -> Any:
        import httpx

        if self._client is None:
            self._client = httpx.Client(
                timeout=self.timeout_seconds,
                headers={"User-Agent": self.user_agent, "Accept": "application/json"},
            )
        return self._client

    def get_json(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        import httpx

        try:
            response = self._get_client().get(url, params=params, headers=headers)
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as exc:
            raise ServiceError(f"Upstream GET failed for {url}: {exc}", status_code=502) from exc

    def post_json(
        self,
        url: str,
        json_body: dict[str, Any],
        headers: dict[str, str] | None = None,
    ) -> Any:
        import httpx

        try:
            response = self._get_client().post(url, json=json_body, headers=headers)
            response.raise_for_status()
            return response.json()
        except httpx.HTTPError as exc:
            raise ServiceError(f"Upstream POST failed for {url}: {exc}", status_code=502) from exc


def cache_get(key: str) -> Any:
    """Read from Django cache when configured, or return None in standalone tests."""
    try:
        from django.conf import settings

        if not settings.configured:
            return None
        from django.core.cache import cache

        return cache.get(key)
    except Exception:
        return None


def cache_set(key: str, value: Any, ttl_seconds: int) -> None:
    """Write to Django cache when configured; ignore safely otherwise."""
    try:
        from django.conf import settings

        if not settings.configured:
            return
        from django.core.cache import cache

        cache.set(key, value, ttl_seconds)
    except Exception:
        return


def cache_clear() -> None:
    """Clear Django cache when configured (for test isolation)."""
    try:
        from django.conf import settings

        if not settings.configured:
            return
        from django.core.cache import cache

        cache.clear()
    except Exception:
        return
