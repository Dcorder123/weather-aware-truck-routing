"""Sample checkpoints at 10, 25, or 50 mile intervals with estimated arrival times."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

EARTH_RADIUS_MILES = 3958.7613
VALID_INTERVAL_MILES = frozenset({10, 25, 50})


@dataclass(frozen=True, slots=True)
class RouteCheckpoint:
    """A geographic checkpoint along a route with mile marker and ETA."""

    index: int
    lat: float
    lon: float
    mile_marker: float
    segment_miles: float
    eta: datetime


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in statute miles between two WGS84 points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return EARTH_RADIUS_MILES * c


def _interpolate_point(
    p1: tuple[float, float],
    p2: tuple[float, float],
    fraction: float,
) -> tuple[float, float]:
    lat = p1[0] + (p2[0] - p1[0]) * fraction
    lon = p1[1] + (p2[1] - p1[1]) * fraction
    return lat, lon


def sample_route_checkpoints(
    coordinates: list[tuple[float, float]],
    total_duration_seconds: float,
    departure_time: datetime,
    interval_miles: int = 25,
) -> list[RouteCheckpoint]:
    """Sample route checkpoints every `interval_miles` (10, 25, or 50 miles).

    Always includes the origin (mile 0.0) and destination (total miles).
    `coordinates` must be a list of `(lat, lon)` tuples with at least 2 points.
    """
    if interval_miles not in VALID_INTERVAL_MILES:
        raise ValueError(f"interval_miles must be one of {sorted(VALID_INTERVAL_MILES)}")
    if len(coordinates) < 2:
        raise ValueError("coordinates must contain at least 2 (lat, lon) points")
    if total_duration_seconds < 0:
        raise ValueError("total_duration_seconds cannot be negative")

    base_departure = (
        departure_time.replace(tzinfo=UTC)
        if departure_time.tzinfo is None
        else departure_time.astimezone(UTC)
    )

    cumulative_miles: list[float] = [0.0]
    for idx in range(1, len(coordinates)):
        seg = haversine_miles(*coordinates[idx - 1], *coordinates[idx])
        cumulative_miles.append(cumulative_miles[-1] + seg)

    total_miles = cumulative_miles[-1]
    if total_miles == 0.0:
        return [
            RouteCheckpoint(
                index=0,
                lat=coordinates[0][0],
                lon=coordinates[0][1],
                mile_marker=0.0,
                segment_miles=0.0,
                eta=base_departure,
            )
        ]

    target_miles: list[float] = [0.0]
    cursor = float(interval_miles)
    while cursor < total_miles - 1e-6:
        target_miles.append(cursor)
        cursor += float(interval_miles)
    target_miles.append(total_miles)

    checkpoints: list[RouteCheckpoint] = []
    seg_idx = 0
    prev_mile = 0.0

    for cp_idx, target in enumerate(target_miles):
        while seg_idx < len(cumulative_miles) - 2 and cumulative_miles[seg_idx + 1] < target:
            seg_idx += 1

        seg_start_mile = cumulative_miles[seg_idx]
        seg_end_mile = cumulative_miles[seg_idx + 1]
        seg_len = seg_end_mile - seg_start_mile
        fraction = 0.0 if seg_len <= 0 else max(0.0, min(1.0, (target - seg_start_mile) / seg_len))
        lat, lon = _interpolate_point(coordinates[seg_idx], coordinates[seg_idx + 1], fraction)

        eta_seconds = (target / total_miles) * total_duration_seconds
        eta = base_departure + timedelta(seconds=eta_seconds)
        segment_miles = target - prev_mile
        prev_mile = target

        checkpoints.append(
            RouteCheckpoint(
                index=cp_idx,
                lat=round(lat, 6),
                lon=round(lon, 6),
                mile_marker=round(target, 2),
                segment_miles=round(segment_miles, 2),
                eta=eta,
            )
        )

    return checkpoints
