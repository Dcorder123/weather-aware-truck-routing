"""Corridor weather heatmap frame builder for the 0-48h forecast slider."""

from __future__ import annotations

from dataclasses import dataclass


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
