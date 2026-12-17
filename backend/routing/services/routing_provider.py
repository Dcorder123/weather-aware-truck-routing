"""Routing and geocoding providers (Option 1: Nominatim + Valhalla Truck / OSRM)."""

from __future__ import annotations

import contextlib
import hashlib
import math
import os
import re
from dataclasses import dataclass
from typing import Any, Protocol

from .checkpoint_sampler import haversine_miles
from .http_utils import HttpRequester, HttpxRequester, ServiceError, cache_get, cache_set

# shortcut: public Nominatim/Valhalla/OSRM endpoints; swap base URLs via env for production SLA
LAT_LON_RE = re.compile(r"^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$")
METERS_PER_MILE = 1609.344


@dataclass(frozen=True, slots=True)
class CandidateRoute:
    """Normalized driving route returned by a routing engine."""

    route_id: str
    name: str
    distance_miles: float
    duration_seconds: float
    coordinates: list[tuple[float, float]]  # (lat, lon)
    origin_label: str = ""
    destination_label: str = ""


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


def decode_polyline6(encoded: str) -> list[tuple[float, float]]:
    """Decode a Valhalla polyline6 string into `(lat, lon)` coordinate tuples."""
    coords: list[tuple[float, float]] = []
    index = 0
    lat = 0
    lon = 0
    length = len(encoded)

    while index < length:
        for is_lon in (False, True):
            shift = 0
            result = 0
            while index < length:
                byte = ord(encoded[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if is_lon:
                lon += delta
            else:
                lat += delta
        coords.append((round(lat / 1e6, 6), round(lon / 1e6, 6)))
    return coords


def _route_signature(route: CandidateRoute) -> tuple[int, int]:
    """Coarse distance/duration bucket to deduplicate near-identical routes."""
    return (round(route.distance_miles), round(route.duration_seconds / 60))


def _perpendicular_waypoints(
    origin: tuple[float, float],
    destination: tuple[float, float],
) -> list[tuple[float, float]]:
    """Generate left/right perpendicular corridor midpoints (~8% chord offset)."""
    mid_lat = (origin[0] + destination[0]) / 2.0
    mid_lon = (origin[1] + destination[1]) / 2.0
    d_lat = destination[0] - origin[0]
    d_lon = destination[1] - origin[1]
    scale = 0.08
    return [
        (round(mid_lat - d_lon * scale, 5), round(mid_lon + d_lat * scale, 5)),
        (round(mid_lat + d_lon * scale, 5), round(mid_lon - d_lat * scale, 5)),
    ]


def _short_place_label(item: dict[str, Any], fallback: str) -> str:
    display = str(item.get("display_name") or "").strip()
    if not display:
        return fallback
    parts = [p.strip() for p in display.split(",") if p.strip()]
    return ", ".join(parts[:2]) if parts else fallback


def _pick_best_nominatim(results: list[Any], fallback_query: str) -> tuple[float, float, str]:
    """Prefer city/municipality/non-country matches so e.g. 'brasilia' doesn't hit 'Brasil'."""
    preferred_types = {"city", "town", "municipality", "village", "suburb", "state_district"}
    best = results[0]
    for item in results:
        if not isinstance(item, dict):
            continue
        addr_type = str(item.get("addresstype") or "").lower()
        place_type = str(item.get("type") or "").lower()
        if addr_type in preferred_types or place_type in preferred_types:
            best = item
            break
    else:
        for item in results:
            if not isinstance(item, dict):
                continue
            addr_type = str(item.get("addresstype") or "").lower()
            place_type = str(item.get("type") or "").lower()
            if addr_type != "country" and place_type != "country":
                best = item
                break

    return (
        float(best["lat"]),
        float(best["lon"]),
        _short_place_label(best, fallback_query),
    )


class FreeRoutingProvider:
    """Zero-key Nominatim geocoding + Valhalla truck routing with OSRM fallback."""

    def __init__(
        self,
        requester: HttpRequester | None = None,
        nominatim_url: str | None = None,
        valhalla_url: str | None = None,
        osrm_url: str | None = None,
    ) -> None:
        self.requester = requester or HttpxRequester()
        self.nominatim_url = (
            nominatim_url or os.environ.get("NOMINATIM_BASE_URL", "")
            or "https://nominatim.openstreetmap.org"
        ).rstrip("/")
        self.valhalla_url = (
            valhalla_url or os.environ.get("VALHALLA_BASE_URL", "")
            or "https://valhalla1.openstreetmap.de"
        ).rstrip("/")
        self.osrm_url = (
            osrm_url or os.environ.get("OSRM_BASE_URL", "")
            or "https://router.project-osrm.org"
        ).rstrip("/")

    def geocode_with_label(self, query: str) -> tuple[float, float, str]:
        """Resolve an address/city string or `'lat, lon'` into `(lat, lon, label)`."""
        match = LAT_LON_RE.match(query)
        if match:
            lat, lon = float(match.group(1)), float(match.group(2))
            if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
                return (lat, lon, f"{lat:.2f}, {lon:.2f}")
            raise ServiceError(f"Invalid coordinates: {query}", status_code=400)

        normalized = " ".join(query.strip().lower().split())
        cache_key = f"geocode:v2:{hashlib.sha256(normalized.encode()).hexdigest()[:24]}"
        cached = cache_get(cache_key)
        if isinstance(cached, list | tuple) and len(cached) == 3:
            return (float(cached[0]), float(cached[1]), str(cached[2]))

        data = self.requester.get_json(
            f"{self.nominatim_url}/search",
            params={"q": query, "format": "jsonv2", "limit": 5},
        )
        if not isinstance(data, list) or not data:
            raise ServiceError(f"Could not geocode location: '{query}'", status_code=400)

        lat, lon, label = _pick_best_nominatim(data, query.strip())
        cache_set(cache_key, [lat, lon, label], ttl_seconds=86_400)
        return (lat, lon, label)

    def geocode(self, query: str) -> tuple[float, float]:
        """Resolve an address/city string or `'lat, lon'` into `(lat, lon)`."""
        lat, lon, _ = self.geocode_with_label(query)
        return (lat, lon)

    def fetch_routes(
        self,
        origin: str,
        destination: str,
        alternatives: int = 3,
    ) -> list[CandidateRoute]:
        """Return up to `alternatives` distinct truck/driving routes."""
        o_lat, o_lon, o_label = self.geocode_with_label(origin)
        d_lat, d_lon, d_label = self.geocode_with_label(destination)
        o_pt = (o_lat, o_lon)
        d_pt = (d_lat, d_lon)
        if math.isclose(o_pt[0], d_pt[0], abs_tol=1e-4) and math.isclose(
            o_pt[1], d_pt[1], abs_tol=1e-4
        ):
            raise ServiceError("Origin and destination cannot be the same location", 400)

        cache_raw = f"{o_pt[0]:.4f},{o_pt[1]:.4f}->{d_pt[0]:.4f},{d_pt[1]:.4f}:{alternatives}"
        cache_key = f"routes:v2:{hashlib.sha256(cache_raw.encode()).hexdigest()[:24]}"
        cached = cache_get(cache_key)
        if isinstance(cached, list) and cached:
            return [CandidateRoute(**item) for item in cached]

        routes: list[CandidateRoute] = []
        seen: set[tuple[int, int]] = set()

        def _append_unique(candidates: list[CandidateRoute]) -> None:
            for cand in candidates:
                sig = _route_signature(cand)
                if sig in seen or len(cand.coordinates) < 2:
                    continue
                seen.add(sig)
                idx = len(routes) + 1
                routes.append(
                    CandidateRoute(
                        route_id=f"route-{idx}",
                        name=cand.name or f"Route Option {idx}",
                        distance_miles=round(cand.distance_miles, 2),
                        duration_seconds=round(cand.duration_seconds, 1),
                        coordinates=cand.coordinates,
                        origin_label=o_label,
                        destination_label=d_label,
                    )
                )
                if len(routes) >= alternatives:
                    break

        with contextlib.suppress(ServiceError):
            _append_unique(self._fetch_valhalla(o_pt, d_pt, alternatives))

        if len(routes) < alternatives:
            with contextlib.suppress(ServiceError):
                _append_unique(self._fetch_osrm([o_pt, d_pt], alternatives=alternatives))

        if len(routes) < alternatives:
            for idx, via in enumerate(_perpendicular_waypoints(o_pt, d_pt), start=1):
                if len(routes) >= alternatives:
                    break
                with contextlib.suppress(ServiceError):
                    via_routes = self._fetch_osrm(
                        [o_pt, via, d_pt],
                        alternatives=1,
                        name_override=f"Corridor Alt {idx}",
                    )
                    _append_unique(via_routes)

        if not routes:
            raise ServiceError("Routing providers failed to return any route.", status_code=502)

        cache_set(
            cache_key,
            [
                {
                    "route_id": r.route_id,
                    "name": r.name,
                    "distance_miles": r.distance_miles,
                    "duration_seconds": r.duration_seconds,
                    "coordinates": r.coordinates,
                    "origin_label": r.origin_label,
                    "destination_label": r.destination_label,
                }
                for r in routes
            ],
            ttl_seconds=3_600,
        )
        return routes

    def _fetch_valhalla(
        self,
        origin: tuple[float, float],
        destination: tuple[float, float],
        alternatives: int,
    ) -> list[CandidateRoute]:
        payload = {
            "locations": [
                {"lat": origin[0], "lon": origin[1]},
                {"lat": destination[0], "lon": destination[1]},
            ],
            "costing": "truck",
            "alternates": max(0, alternatives - 1),
            "units": "miles",
        }
        data = self.requester.post_json(f"{self.valhalla_url}/route", json_body=payload)
        if not isinstance(data, dict) or "trip" not in data:
            return []

        trips: list[dict[str, Any]] = [data["trip"]]
        for alt in data.get("alternates", []):
            if isinstance(alt, dict) and isinstance(alt.get("trip"), dict):
                trips.append(alt["trip"])

        parsed: list[CandidateRoute] = []
        for idx, trip in enumerate(trips, start=1):
            legs = trip.get("legs") or []
            coords: list[tuple[float, float]] = []
            for leg in legs:
                shape = leg.get("shape")
                if isinstance(shape, str) and shape:
                    decoded = decode_polyline6(shape)
                    if coords and decoded and coords[-1] == decoded[0]:
                        coords.extend(decoded[1:])
                    else:
                        coords.extend(decoded)
            summary = trip.get("summary") or {}
            dist_miles = float(summary.get("length") or 0.0)
            if dist_miles == 0.0 and len(coords) >= 2:
                dist_miles = sum(
                    haversine_miles(*coords[i - 1], *coords[i]) for i in range(1, len(coords))
                )
            duration_sec = float(summary.get("time") or 0.0)
            label = "Primary Truck Route" if idx == 1 else f"Truck Alternative {idx - 1}"
            parsed.append(
                CandidateRoute(
                    route_id=f"valhalla-{idx}",
                    name=label,
                    distance_miles=dist_miles,
                    duration_seconds=duration_sec,
                    coordinates=coords,
                )
            )
        return parsed

    def _fetch_osrm(
        self,
        waypoints: list[tuple[float, float]],
        alternatives: int = 3,
        name_override: str | None = None,
    ) -> list[CandidateRoute]:
        coords_param = ";".join(f"{lon},{lat}" for lat, lon in waypoints)
        url = f"{self.osrm_url}/route/v1/driving/{coords_param}"
        params: dict[str, Any] = {
            "overview": "full",
            "geometries": "geojson",
            "alternatives": str(alternatives) if len(waypoints) == 2 else "false",
        }
        data = self.requester.get_json(url, params=params)
        if not isinstance(data, dict) or data.get("code") != "Ok":
            return []

        parsed: list[CandidateRoute] = []
        for idx, item in enumerate(data.get("routes", []), start=1):
            raw_coords = (item.get("geometry") or {}).get("coordinates") or []
            lat_lon = [(round(float(c[1]), 6), round(float(c[0]), 6)) for c in raw_coords]
            dist_miles = float(item.get("distance") or 0.0) / METERS_PER_MILE
            duration_sec = float(item.get("duration") or 0.0)
            legs = item.get("legs") or []
            summary_name = legs[0].get("summary") if legs else ""
            name = name_override or (
                f"Via {summary_name}" if summary_name else f"Route Option {idx}"
            )
            parsed.append(
                CandidateRoute(
                    route_id=f"osrm-{idx}",
                    name=name,
                    distance_miles=dist_miles,
                    duration_seconds=duration_sec,
                    coordinates=lat_lon,
                )
            )
        return parsed
