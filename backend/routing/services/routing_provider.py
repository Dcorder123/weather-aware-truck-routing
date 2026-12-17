"""Routing and geocoding provider interfaces (to be wired to ORS / OSRM)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True, slots=True)
class CandidateRoute:
    """Normalized driving route returned by a routing engine."""

    route_id: str
    name: str
    distance_miles: float
    duration_seconds: float
    coordinates: list[tuple[float, float]]  # (lat, lon)


class RoutingProvider(Protocol):
    """Contract for geocoding + multi-alternative route fetching."""

    def fetch_routes(
        self,
        origin: str,
        destination: str,
        alternatives: int = 3,
    ) -> list[CandidateRoute]:
        """Geocode origin/destination and return up to `alternatives` routes."""
        ...
