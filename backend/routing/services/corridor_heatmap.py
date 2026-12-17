"""Corridor weather heatmap frame builder for the 0-48h forecast slider."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from routing.domain import assess_checkpoint

from .routing_provider import CandidateRoute
from .weather_provider import HourlyForecastPoint, find_forecast_for_eta


@dataclass(frozen=True, slots=True)
class CorridorHeatmapPoint:
    """Single spatial intensity sample for WebGL heatmap rendering."""

    lat: float
    lon: float
    risk_score: int
    wind_mph: float
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True, slots=True)
class CorridorHeatmapFrame:
    """One hourly snapshot (hour_offset in 0..48) along the trip corridor."""

    hour_offset: int
    timestamp_iso: str
    points: list[CorridorHeatmapPoint]


def build_corridor_grid(
    routes: list[CandidateRoute],
    max_points: int = 30,
) -> list[tuple[float, float]]:
    """Sample a compact spatial grid along and slightly beside all candidate routes."""
    if not routes or max_points <= 0:
        return []

    seen: set[tuple[float, float]] = set()
    grid: list[tuple[float, float]] = []

    def _add(lat: float, lon: float) -> None:
        if len(grid) >= max_points:
            return
        bucket = (round(lat * 4.0) / 4.0, round(lon * 4.0) / 4.0)
        if bucket not in seen:
            seen.add(bucket)
            grid.append((round(lat, 3), round(lon, 3)))

    per_route_samples = max(4, max_points // max(1, len(routes) * 2))
    for route in routes:
        coords = route.coordinates
        if not coords:
            continue
        step = max(1, len(coords) // per_route_samples)
        for idx in range(0, len(coords), step):
            lat, lon = coords[idx]
            _add(lat, lon)
            _add(lat + 0.25, lon - 0.25)
            _add(lat - 0.25, lon + 0.25)
        _add(*coords[-1])

    return grid[:max_points]


def build_heatmap_frames(
    grid_points: list[tuple[float, float]],
    forecasts: dict[tuple[float, float], list[HourlyForecastPoint]],
    departure_time: datetime,
    load_weight_lbs: float,
    hours: int = 48,
) -> list[CorridorHeatmapFrame]:
    """Build 0..48h corridor heatmap snapshots evaluated against load rules."""
    base_time = (
        departure_time.replace(tzinfo=UTC)
        if departure_time.tzinfo is None
        else departure_time.astimezone(UTC)
    )

    frames: list[CorridorHeatmapFrame] = []
    for offset in range(hours + 1):
        frame_time = base_time + timedelta(hours=offset)
        frame_points: list[CorridorHeatmapPoint] = []
        for pt in grid_points:
            sample = find_forecast_for_eta(forecasts.get(pt, []), frame_time)
            assessed = assess_checkpoint(sample, load_weight_lbs=load_weight_lbs)
            frame_points.append(
                CorridorHeatmapPoint(
                    lat=pt[0],
                    lon=pt[1],
                    risk_score=assessed.overall_risk.value,
                    wind_mph=round(sample.wind_mph, 1),
                    rain_in_hr=round(sample.rain_in_hr, 2),
                    snow_in_hr=round(sample.snow_in_hr, 2),
                )
            )
        frames.append(
            CorridorHeatmapFrame(
                hour_offset=offset,
                timestamp_iso=frame_time.isoformat(),
                points=frame_points,
            )
        )
    return frames
