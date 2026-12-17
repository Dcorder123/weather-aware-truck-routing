"""End-to-end weather-aware route analysis orchestrator."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from routing.domain import (
    CheckpointAssessment,
    RouteSummary,
    WeatherSample,
    assess_checkpoint,
    recommend_routes,
    summarize_route,
)

from .checkpoint_sampler import RouteCheckpoint, sample_route_checkpoints
from .corridor_heatmap import build_corridor_grid, build_heatmap_frames
from .routing_provider import CandidateRoute, FreeRoutingProvider, RoutingProvider
from .weather_provider import (
    OpenMeteoWeatherProvider,
    WeatherProvider,
    find_forecast_for_eta,
)


def analyze_trip(
    origin: str,
    destination: str,
    departure_time: datetime,
    load_weight_lbs: float,
    sample_interval_miles: int = 25,
    routing_provider: RoutingProvider | None = None,
    weather_provider: WeatherProvider | None = None,
) -> dict[str, Any]:
    """Fetch 3 routes, sample checkpoints, evaluate weather/load risk, and build 0-48h frames."""
    router = routing_provider or FreeRoutingProvider()
    weather = weather_provider or OpenMeteoWeatherProvider()

    routes = router.fetch_routes(origin, destination, alternatives=3)
    grid_points = build_corridor_grid(routes)

    sampled_by_route: dict[str, list[RouteCheckpoint]] = {}
    all_coords: list[tuple[float, float]] = list(grid_points)

    for route in routes:
        checkpoints = sample_route_checkpoints(
            coordinates=route.coordinates,
            total_duration_seconds=route.duration_seconds,
            departure_time=departure_time,
            interval_miles=sample_interval_miles,
        )
        sampled_by_route[route.route_id] = checkpoints
        all_coords.extend((cp.lat, cp.lon) for cp in checkpoints)

    forecasts = weather.fetch_hourly_forecasts(all_coords, hours=48)

    route_lookup: dict[str, CandidateRoute] = {r.route_id: r for r in routes}
    cp_details_by_route: dict[str, list[dict[str, Any]]] = {}
    summaries: list[RouteSummary] = []

    for route in routes:
        checkpoints = sampled_by_route[route.route_id]
        assessments: list[CheckpointAssessment] = []
        cp_details: list[dict[str, Any]] = []

        for cp in checkpoints:
            sample: WeatherSample = find_forecast_for_eta(
                forecasts.get((cp.lat, cp.lon), []), cp.eta
            )
            assessed = assess_checkpoint(
                weather=sample,
                load_weight_lbs=load_weight_lbs,
                mile_marker=cp.mile_marker,
                segment_miles=cp.segment_miles,
            )
            assessments.append(assessed)
            cp_details.append(
                {
                    "index": cp.index,
                    "lat": cp.lat,
                    "lon": cp.lon,
                    "mile_marker": cp.mile_marker,
                    "segment_miles": cp.segment_miles,
                    "eta": cp.eta.isoformat(),
                    "wind_mph": round(sample.wind_mph, 1),
                    "rain_in_hr": round(sample.rain_in_hr, 2),
                    "snow_in_hr": round(sample.snow_in_hr, 2),
                    "overall_risk": assessed.overall_risk.label,
                    "load_escalated": assessed.load_escalated,
                }
            )

        cp_details_by_route[route.route_id] = cp_details
        summaries.append(
            summarize_route(
                route_id=route.route_id,
                name=route.name,
                travel_time_seconds=route.duration_seconds,
                assessments=assessments,
            )
        )

    ranked = recommend_routes(summaries)
    serialized_routes: list[dict[str, Any]] = []
    for summary in ranked:
        candidate = route_lookup[summary.route_id]
        serialized_routes.append(
            {
                "route_id": summary.route_id,
                "name": summary.name,
                "total_miles": summary.total_miles,
                "travel_time_seconds": summary.travel_time_seconds,
                "low_miles": summary.low_miles,
                "moderate_miles": summary.moderate_miles,
                "high_miles": summary.high_miles,
                "severe_miles": summary.severe_miles,
                "no_travel_miles": summary.no_travel_miles,
                "average_risk_score": summary.average_risk_score,
                "max_risk": summary.max_risk.label,
                "has_no_travel": summary.has_no_travel,
                "recommended": summary.recommended,
                "recommendation_reason": summary.recommendation_reason,
                "geometry": [[lon, lat] for lat, lon in candidate.coordinates],
                "checkpoints": cp_details_by_route[summary.route_id],
            }
        )

    frames = build_heatmap_frames(
        grid_points=grid_points,
        forecasts=forecasts,
        departure_time=departure_time,
        load_weight_lbs=load_weight_lbs,
        hours=48,
    )
    serialized_frames = [
        {
            "hour_offset": frame.hour_offset,
            "timestamp_iso": frame.timestamp_iso,
            "points": [
                {
                    "lat": pt.lat,
                    "lon": pt.lon,
                    "risk_score": pt.risk_score,
                    "wind_mph": pt.wind_mph,
                    "rain_in_hr": pt.rain_in_hr,
                    "snow_in_hr": pt.snow_in_hr,
                }
                for pt in frame.points
            ],
        }
        for frame in frames
    ]

    return {
        "routes": serialized_routes,
        "heatmap_frames": serialized_frames,
    }
