"""Shared HTTP client, caching, and error helpers for external API providers."""

from __future__ import annotations

import os
from typing import Any, Protocol


class ServiceError(Exception):
    """Domain/upstream error mapped cleanly to an HTTP status code."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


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
    """Production HTTP requester backed by httpx with explicit timeouts."""

    def __init__(self, timeout_seconds: float = 10.0, user_agent: str | None = None) -> None:
        self.timeout_seconds = timeout_seconds
        self.user_agent = user_agent or os.environ.get(
            "HTTP_USER_AGENT", "weather-aware-truck-routing/0.1 (portfolio)"
        )

    def _headers(self, extra: dict[str, str] | None) -> dict[str, str]:
        merged = {"User-Agent": self.user_agent, "Accept": "application/json"}
        if extra:
            merged.update(extra)
        return merged

    def get_json(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        import httpx

        try:
            with httpx.Client(
                timeout=self.timeout_seconds, headers=self._headers(headers)
            ) as client:
                response = client.get(url, params=params)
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
            with httpx.Client(
                timeout=self.timeout_seconds, headers=self._headers(headers)
            ) as client:
                response = client.post(url, json=json_body)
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
