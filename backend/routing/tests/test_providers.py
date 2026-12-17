"""Unit tests for Nominatim/Valhalla/OSRM routing, Open-Meteo, and trip analyzer."""

from __future__ import annotations

import sys
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from routing.services.analyzer import analyze_trip  # noqa: E402
from routing.services.corridor_heatmap import build_corridor_grid  # noqa: E402
from routing.services.http_utils import ServiceError, cache_clear  # noqa: E402
from routing.services.routing_provider import (  # noqa: E402
    CandidateRoute,
    FreeRoutingProvider,
    decode_polyline6,
)
from routing.services.weather_provider import OpenMeteoWeatherProvider  # noqa: E402


def encode_polyline6(coords: list[tuple[float, float]]) -> str:
    """Test helper to encode `(lat, lon)` coordinates as Valhalla polyline6."""
    out: list[str] = []
    prev_lat = 0
    prev_lon = 0
    for lat, lon in coords:
        ilat = round(lat * 1e6)
        ilon = round(lon * 1e6)
        for delta in (ilat - prev_lat, ilon - prev_lon):
            val = ~(delta << 1) if delta < 0 else (delta << 1)
            while val >= 0x20:
                out.append(chr((0x20 | (val & 0x1F)) + 63))
                val >>= 5
            out.append(chr(val + 63))
        prev_lat, prev_lon = ilat, ilon
    return "".join(out)


class FakeRequester:
    """Deterministic fake HTTP client for offline unit tests."""

    def __init__(self, handler: Any) -> None:
        self.handler = handler
        self.calls: list[tuple[str, str, Any]] = []

    def get_json(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
    ) -> Any:
        self.calls.append(("GET", url, params))
        return self.handler("GET", url, params)

    def post_json(
        self,
        url: str,
        json_body: dict[str, Any],
        headers: dict[str, str] | None = None,
    ) -> Any:
        self.calls.append(("POST", url, json_body))
        return self.handler("POST", url, json_body)


class RoutingProviderTests(unittest.TestCase):
    """Verify geocoding, Valhalla truck routes, OSRM fallback, and 3-route generation."""

    def setUp(self) -> None:
        cache_clear()

    def test_decode_polyline6_roundtrip(self) -> None:
        pts = [(41.8781, -87.6298), (39.7817, -89.6501), (32.7767, -96.7970)]
        decoded = decode_polyline6(encode_polyline6(pts))
        self.assertEqual(decoded, pts)

    def test_geocode_raw_coordinates_and_unknown_location(self) -> None:
        def handler(method: str, url: str, data: Any) -> Any:
            return []

        provider = FreeRoutingProvider(requester=FakeRequester(handler))
        self.assertEqual(provider.geocode("41.8781, -87.6298"), (41.8781, -87.6298))

        with self.assertRaises(ServiceError) as ctx:
            provider.geocode("Nowhereville XYZ")
        self.assertEqual(ctx.exception.status_code, 400)

    def test_geocode_prefers_city_over_country_match(self) -> None:
        def handler(method: str, url: str, data: Any) -> Any:
            return [
                {
                    "lat": "-10.3333",
                    "lon": "-53.2000",
                    "addresstype": "country",
                    "type": "administrative",
                    "display_name": "Brasil",
                },
                {
                    "lat": "-15.7934",
                    "lon": "-47.8823",
                    "addresstype": "city",
                    "type": "city",
                    "display_name": "Brasília, Região Integrada de Desenvolvimento do DF, Brasil",
                },
            ]

        provider = FreeRoutingProvider(requester=FakeRequester(handler))
        lat, lon, label = provider.geocode_with_label("brasilia")
        self.assertAlmostEqual(lat, -15.7934, places=4)
        self.assertAlmostEqual(lon, -47.8823, places=4)
        self.assertIn("Brasília", label)

    def test_valhalla_returns_three_truck_routes(self) -> None:
        shape_1 = encode_polyline6([(41.88, -87.63), (38.63, -90.20), (32.78, -96.80)])
        shape_2 = encode_polyline6([(41.88, -87.63), (39.10, -94.58), (32.78, -96.80)])
        shape_3 = encode_polyline6([(41.88, -87.63), (36.15, -95.99), (32.78, -96.80)])

        def handler(method: str, url: str, data: Any) -> Any:
            if "nominatim" in url:
                query = data["q"]
                if "Chicago" in query:
                    return [{"lat": "41.88", "lon": "-87.63"}]
                return [{"lat": "32.78", "lon": "-96.80"}]
            if "valhalla" in url:
                return {
                    "trip": {
                        "legs": [{"shape": shape_1}],
                        "summary": {"length": 920, "time": 46800},
                    },
                    "alternates": [
                        {
                            "trip": {
                                "legs": [{"shape": shape_2}],
                                "summary": {"length": 980, "time": 50400},
                            }
                        },
                        {
                            "trip": {
                                "legs": [{"shape": shape_3}],
                                "summary": {"length": 1020, "time": 52200},
                            }
                        },
                    ],
                }
            raise AssertionError(f"Unexpected call to {url}")

        provider = FreeRoutingProvider(requester=FakeRequester(handler))
        routes = provider.fetch_routes("Chicago, IL", "Dallas, TX", alternatives=3)
        self.assertEqual(len(routes), 3)
        self.assertEqual(routes[0].distance_miles, 920.0)
        self.assertEqual(routes[0].coordinates[0], (41.88, -87.63))

    def test_osrm_and_via_waypoint_fallback_when_valhalla_fails(self) -> None:
        def handler(method: str, url: str, data: Any) -> Any:
            if "valhalla" in url:
                raise ServiceError("Valhalla down", status_code=502)
            if "router.project-osrm.org" in url:
                if data.get("alternatives") == "3":
                    return {
                        "code": "Ok",
                        "routes": [
                            {
                                "distance": 160934.4,
                                "duration": 7200.0,
                                "geometry": {"coordinates": [[-87.63, 41.88], [-96.80, 32.78]]},
                                "legs": [{"summary": "I-55 S"}],
                            }
                        ],
                    }
                # Via-waypoint calls return distinct distances based on waypoint latitude
                coords = url.split("/driving/")[1]
                via_lat = float(coords.split(";")[1].split(",")[1])
                is_north = via_lat > 37.33
                dist = 180000.0 if is_north else 195000.0
                return {
                    "code": "Ok",
                    "routes": [
                        {
                            "distance": dist,
                            "duration": 8000.0 if is_north else 8500.0,
                            "geometry": {"coordinates": [[-87.63, 41.88], [-96.80, 32.78]]},
                            "legs": [{"summary": "Alt"}],
                        }
                    ],
                }
            raise AssertionError(f"Unexpected call: {url}")

        provider = FreeRoutingProvider(requester=FakeRequester(handler))
        routes = provider.fetch_routes("41.88, -87.63", "32.78, -96.80", alternatives=3)
        self.assertEqual(len(routes), 3)
        self.assertEqual(routes[0].name, "Via I-55 S")


class WeatherAndAnalyzerTests(unittest.TestCase):
    """Verify Open-Meteo parsing, cm->inch safeguard, and end-to-end trip analysis."""

    def setUp(self) -> None:
        cache_clear()

    def test_open_meteo_parses_single_multi_and_cm_snow_unit(self) -> None:
        base = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
        times = [(base + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(4)]

        def handler(method: str, url: str, params: Any) -> Any:
            lats = str(params["latitude"]).split(",")
            if len(lats) == 1:
                return {
                    "hourly_units": {"snowfall": "cm"},
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [20.0, 30.0, 40.0, 50.0],
                        "rain": [0.0, 0.2, 0.0, 0.0],
                        "snowfall": [0.0, 2.54, 0.0, 0.0],
                    },
                }
            return [
                {
                    "hourly_units": {"snowfall": "inch"},
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [15.0, 15.0, 15.0, 15.0],
                        "rain": [0.0, 0.0, 0.0, 0.0],
                        "snowfall": [0.0, 0.0, 0.0, 0.0],
                    },
                }
                for _ in lats
            ]

        provider = OpenMeteoWeatherProvider(requester=FakeRequester(handler))
        single = provider.fetch_hourly_forecasts([(41.88, -87.63)], hours=3)
        self.assertAlmostEqual(single[(41.88, -87.63)][1].sample.snow_in_hr, 1.0, places=3)

        multi = provider.fetch_hourly_forecasts([(40.0, -89.0), (39.0, -90.0)], hours=3)
        self.assertEqual(len(multi), 2)
        self.assertEqual(multi[(39.0, -90.0)][0].sample.wind_mph, 15.0)

    def test_analyze_trip_applies_load_rules_and_returns_49_heatmap_frames(self) -> None:
        class StubRouter:
            def fetch_routes(
                self, origin: str, destination: str, alternatives: int = 3
            ) -> list[CandidateRoute]:
                return [
                    CandidateRoute(
                        route_id="fast-windy",
                        name="Fast Northern Route",
                        distance_miles=69.0,
                        duration_seconds=3600.0,
                        coordinates=[(40.0, -89.0), (41.0, -89.0)],
                    ),
                    CandidateRoute(
                        route_id="safe-slower",
                        name="Southern Safe Route",
                        distance_miles=69.0,
                        duration_seconds=5400.0,
                        coordinates=[(40.0, -88.0), (41.0, -88.0)],
                    ),
                    CandidateRoute(
                        route_id="moderate-alt",
                        name="Central Route",
                        distance_miles=69.0,
                        duration_seconds=4500.0,
                        coordinates=[(40.0, -88.5), (41.0, -88.5)],
                    ),
                ]

        base = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
        times = [(base + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(49)]

        def meteo_handler(method: str, url: str, params: Any) -> Any:
            lats = str(params["latitude"]).split(",")
            lons = str(params["longitude"]).split(",")
            entries = []
            for lon_s in lons:
                lon = float(lon_s)
                # Northern route (-89.0) gets 48 mph wind -> Severe normally, No Travel >30k lb
                if abs(lon - (-89.0)) < 0.2:
                    wind = 48.0
                elif abs(lon - (-88.5)) < 0.2:
                    wind = 28.0
                else:
                    wind = 12.0
                entries.append(
                    {
                        "hourly_units": {"snowfall": "inch"},
                        "hourly": {
                            "time": times,
                            "wind_speed_10m": [wind] * 49,
                            "rain": [0.0] * 49,
                            "snowfall": [0.0] * 49,
                        },
                    }
                )
            return entries[0] if len(lats) == 1 else entries

        weather = OpenMeteoWeatherProvider(requester=FakeRequester(meteo_handler))
        result = analyze_trip(
            origin="A",
            destination="B",
            departure_time=base,
            load_weight_lbs=35_000,
            sample_interval_miles=25,
            routing_provider=StubRouter(),
            weather_provider=weather,
        )

        self.assertEqual(len(result["routes"]), 3)
        self.assertEqual(result["routes"][0]["route_id"], "safe-slower")
        self.assertTrue(result["routes"][0]["recommended"])
        self.assertEqual(result["routes"][-1]["route_id"], "fast-windy")
        self.assertTrue(result["routes"][-1]["has_no_travel"])
        self.assertEqual(result["routes"][0]["geometry"][0], [-88.0, 40.0])
        self.assertEqual(len(result["heatmap_frames"]), 49)
        self.assertEqual(result["heatmap_frames"][0]["hour_offset"], 0)
        self.assertEqual(result["heatmap_frames"][48]["hour_offset"], 48)

    def test_build_corridor_grid_covers_all_three_routes(self) -> None:
        routes = [
            CandidateRoute("r1", "R1", 100.0, 3600.0, [(40.0 + i * 0.2, -90.0) for i in range(10)]),
            CandidateRoute("r2", "R2", 100.0, 3600.0, [(40.0 + i * 0.2, -88.0) for i in range(10)]),
            CandidateRoute("r3", "R3", 100.0, 3600.0, [(40.0 + i * 0.2, -86.0) for i in range(10)]),
        ]
        grid = build_corridor_grid(routes, max_points=30)
        self.assertLessEqual(len(grid), 30)
        self.assertTrue(any(abs(lon - (-90.0)) < 0.05 for _, lon in grid))
        self.assertTrue(any(abs(lon - (-88.0)) < 0.05 for _, lon in grid))
        self.assertTrue(any(abs(lon - (-86.0)) < 0.05 for _, lon in grid))

    def test_storm_demo_changes_route_escalation_by_load_weight(self) -> None:
        class StormStubRouter:
            def fetch_routes(
                self, origin: str, destination: str, alternatives: int = 3
            ) -> list[CandidateRoute]:
                return [
                    CandidateRoute(
                        "r1",
                        "Primary I-20",
                        400.0,
                        21600.0,
                        [(40.0, -92.0), (40.0, -89.0), (40.0, -86.0)],
                        origin_label="Origin City",
                        destination_label="Dest City",
                    ),
                    CandidateRoute(
                        "r2",
                        "North Bypass",
                        420.0,
                        23000.0,
                        [(40.0, -92.0), (42.5, -89.0), (40.0, -86.0)],
                        origin_label="Origin City",
                        destination_label="Dest City",
                    ),
                    CandidateRoute(
                        "r3",
                        "Calm South",
                        440.0,
                        24500.0,
                        [(40.0, -92.0), (36.5, -89.0), (40.0, -86.0)],
                        origin_label="Origin City",
                        destination_label="Dest City",
                    ),
                ]

        base = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
        times = [(base + timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M") for h in range(49)]

        def calm_meteo(method: str, url: str, params: Any) -> Any:
            lats = str(params["latitude"]).split(",")
            entries = [
                {
                    "hourly_units": {"snowfall": "inch"},
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [8.0] * 49,
                        "rain": [0.0] * 49,
                        "snowfall": [0.0] * 49,
                    },
                }
                for _ in lats
            ]
            return entries[0] if len(lats) == 1 else entries

        weather = OpenMeteoWeatherProvider(requester=FakeRequester(calm_meteo))
        light = analyze_trip(
            "A",
            "B",
            base,
            load_weight_lbs=20_000,
            sample_interval_miles=50,
            weather_mode="storm_demo",
            routing_provider=StormStubRouter(),
            weather_provider=weather,
        )
        heavy = analyze_trip(
            "A",
            "B",
            base,
            load_weight_lbs=45_000,
            sample_interval_miles=50,
            weather_mode="storm_demo",
            routing_provider=StormStubRouter(),
            weather_provider=weather,
        )

        self.assertEqual(light["origin_label"], "Origin City")
        self.assertEqual(heavy["weather_mode"], "storm_demo")
        r1_light = next(r for r in light["routes"] if r["route_id"] == "r1")
        r1_heavy = next(r for r in heavy["routes"] if r["route_id"] == "r1")
        r2_heavy = next(r for r in heavy["routes"] if r["route_id"] == "r2")
        r3_heavy = next(r for r in heavy["routes"] if r["route_id"] == "r3")
        self.assertFalse(r1_light["has_no_travel"])
        self.assertTrue(r1_heavy["has_no_travel"])
        self.assertGreater(r1_heavy["load_escalated_count"], 0)
        self.assertGreater(r1_heavy["peak_wind_mph"], 44.0)
        self.assertEqual(r2_heavy["max_risk"], "Severe")
        self.assertFalse(r2_heavy["has_no_travel"])
        self.assertEqual(r3_heavy["max_risk"], "Low")
        self.assertTrue(r3_heavy["recommended"])
        self.assertEqual(heavy["routes"][0]["route_id"], "r3")


if __name__ == "__main__":
    unittest.main()
