"""Weather forecast provider backed by Open-Meteo 0-48h hourly API."""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Protocol

from routing.domain import WeatherSample

from .http_utils import HttpRequester, HttpxRequester, cache_get, cache_set

BATCH_SIZE = 40
CM_TO_INCH = 1.0 / 2.54


@dataclass(frozen=True, slots=True)
class HourlyForecastPoint:
    """Forecast weather at a coordinate for a specific UTC hour offset."""

    lat: float
    lon: float
    timestamp: datetime
    sample: WeatherSample


class WeatherProvider(Protocol):
    """Contract for batch checkpoint & 0-48h corridor forecast retrieval."""

    def fetch_hourly_forecasts(
        self,
        points: list[tuple[float, float]],
        hours: int = 48,
    ) -> dict[tuple[float, float], list[HourlyForecastPoint]]:
        """Fetch hourly wind (mph), rain (in/hr), and snow (in/hr) per coordinate."""
        ...


def _round_coord(point: tuple[float, float]) -> tuple[float, float]:
    return (round(point[0], 2), round(point[1], 2))


def _parse_iso_utc(raw: str) -> datetime:
    dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def find_forecast_for_eta(
    series: list[HourlyForecastPoint],
    eta: datetime,
) -> WeatherSample:
    """Select the hourly forecast sample closest to `eta`."""
    if not series:
        return WeatherSample(wind_mph=0.0, rain_in_hr=0.0, snow_in_hr=0.0)

    target = eta.replace(tzinfo=UTC) if eta.tzinfo is None else eta.astimezone(UTC)
    best = min(series, key=lambda item: abs((item.timestamp - target).total_seconds()))
    return best.sample


class OpenMeteoWeatherProvider:
    """Zero-key Open-Meteo hourly forecast client with batching & Redis cache."""

    def __init__(
        self,
        requester: HttpRequester | None = None,
        base_url: str | None = None,
    ) -> None:
        self.requester = requester or HttpxRequester()
        self.base_url = (
            base_url or os.environ.get("OPEN_METEO_BASE_URL", "")
            or "https://api.open-meteo.com"
        ).rstrip("/")

    def fetch_hourly_forecasts(
        self,
        points: list[tuple[float, float]],
        hours: int = 48,
    ) -> dict[tuple[float, float], list[HourlyForecastPoint]]:
        """Batch-fetch hourly forecasts for all coordinates and map back to inputs."""
        if not points:
            return {}

        rounded_unique: list[tuple[float, float]] = []
        seen: set[tuple[float, float]] = set()
        for pt in points:
            key = _round_coord(pt)
            if key not in seen:
                seen.add(key)
                rounded_unique.append(key)

        by_rounded: dict[tuple[float, float], list[HourlyForecastPoint]] = {}
        missing: list[tuple[float, float]] = []

        for key in rounded_unique:
            cache_key = f"meteo:{key[0]:.2f},{key[1]:.2f}"
            cached = cache_get(cache_key)
            if isinstance(cached, list) and cached:
                by_rounded[key] = [
                    HourlyForecastPoint(
                        lat=key[0],
                        lon=key[1],
                        timestamp=_parse_iso_utc(item["t"]),
                        sample=WeatherSample(
                            wind_mph=float(item["w"]),
                            rain_in_hr=float(item["r"]),
                            snow_in_hr=float(item["s"]),
                        ),
                    )
                    for item in cached
                ]
            else:
                missing.append(key)

        forecast_days = max(3, min(7, (hours // 24) + 2))
        for start in range(0, len(missing), BATCH_SIZE):
            chunk = missing[start : start + BATCH_SIZE]
            payload = self.requester.get_json(
                f"{self.base_url}/v1/forecast",
                params={
                    "latitude": ",".join(f"{lat:.2f}" for lat, _ in chunk),
                    "longitude": ",".join(f"{lon:.2f}" for _, lon in chunk),
                    "hourly": "wind_speed_10m,rain,snowfall",
                    "wind_speed_unit": "mph",
                    "precipitation_unit": "inch",
                    "forecast_days": forecast_days,
                    "timezone": "GMT",
                },
            )
            items: list[dict[str, Any]]
            if isinstance(payload, list):
                items = payload
            elif isinstance(payload, dict):
                items = [payload]
            else:
                items = []

            for key, entry in zip(chunk, items, strict=False):
                parsed = self._parse_entry(key, entry)
                by_rounded[key] = parsed
                cache_set(
                    f"meteo:{key[0]:.2f},{key[1]:.2f}",
                    [
                        {
                            "t": p.timestamp.isoformat(),
                            "w": p.sample.wind_mph,
                            "r": p.sample.rain_in_hr,
                            "s": p.sample.snow_in_hr,
                        }
                        for p in parsed
                    ],
                    ttl_seconds=1_800,
                )

        return {pt: by_rounded.get(_round_coord(pt), []) for pt in points}

    @staticmethod
    def _parse_entry(
        coord: tuple[float, float],
        entry: dict[str, Any],
    ) -> list[HourlyForecastPoint]:
        hourly = entry.get("hourly") or {}
        units = entry.get("hourly_units") or {}
        snow_scale = CM_TO_INCH if str(units.get("snowfall", "")).lower() == "cm" else 1.0

        times = hourly.get("time") or []
        winds = hourly.get("wind_speed_10m") or []
        rains = hourly.get("rain") or []
        snows = hourly.get("snowfall") or []

        series: list[HourlyForecastPoint] = []
        for idx, raw_time in enumerate(times):
            wind_val = float(winds[idx]) if idx < len(winds) and winds[idx] is not None else 0.0
            rain_val = float(rains[idx]) if idx < len(rains) and rains[idx] is not None else 0.0
            snow_raw = float(snows[idx]) if idx < len(snows) and snows[idx] is not None else 0.0
            series.append(
                HourlyForecastPoint(
                    lat=coord[0],
                    lon=coord[1],
                    timestamp=_parse_iso_utc(str(raw_time)),
                    sample=WeatherSample(
                        wind_mph=max(0.0, wind_val),
                        rain_in_hr=max(0.0, rain_val),
                        snow_in_hr=max(0.0, snow_raw * snow_scale),
                    ),
                )
            )
        return series
