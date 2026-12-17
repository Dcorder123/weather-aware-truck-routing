"""Weather forecast provider interfaces (to be wired to Open-Meteo 0-48h API)."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Protocol

from routing.domain import WeatherSample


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
