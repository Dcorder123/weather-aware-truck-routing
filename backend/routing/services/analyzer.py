"""End-to-end weather-aware route analysis orchestrator."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from routing.domain import (
    CheckpointAssessment,
    RouteSummary,
    WeatherSample,
    assess_checkpoint,
    recommend_routes,
    summarize_route,
)

from .checkpoint_sampler import RouteCheckpoint, haversine_miles, sample_route_checkpoints
from .corridor_heatmap import build_corridor_grid, build_heatmap_frames
from .http_utils import ensure_utc
from .routing_provider import CandidateRoute, FreeRoutingProvider, RoutingProvider
from .weather_provider import (
    HourlyForecastPoint,
    OpenMeteoWeatherProvider,
    WeatherProvider,
    find_forecast_for_eta,
)


def _route_midpoint(route: CandidateRoute) -> tuple[float, float]:
    return route.coordinates[len(route.coordinates) // 2]


def _apply_storm_demo_grid(
    routes: list[CandidateRoute],
    grid_points: list[tuple[float, float]],
    forecasts: dict[tuple[float, float], list[HourlyForecastPoint]],
    departure_time: datetime,
) -> dict[tuple[float, float], list[HourlyForecastPoint]]:
    """Overlay tight moving storm cells on Route 1 & Route 2 heatmap grid points."""
    if not routes:
        return forecasts

    base_time = ensure_utc(departure_time)
    r1_mid = _route_midpoint(routes[0])
    r2_mid = _route_midpoint(routes[1]) if len(routes) > 1 else None
    updated = dict(forecasts)

    for coord in grid_points:
        d1 = haversine_miles(*coord, *r1_mid)
        d2 = haversine_miles(*coord, *r2_mid) if r2_mid else 9999.0
        in_r1 = d1 <= 35.0
        in_r2 = (not in_r1) and (d2 <= 30.0)
        if not in_r1 and not in_r2:
            continue

        existing = forecasts.get(coord, [])
        series: list[HourlyForecastPoint] = []
        for hour in range(49):
            ts = base_time + timedelta(hours=hour)
            base_sample = find_forecast_for_eta(existing, ts)
            wave = max(0.45, 1.0 - abs(hour - 8) / 36.0)
            sample = WeatherSample(
                wind_mph=max(
                    base_sample.wind_mph,
                    round((48.0 if in_r1 else 39.0) * max(0.92, wave), 1),
                ),
                rain_in_hr=max(
                    base_sample.rain_in_hr,
                    round((0.44 if in_r1 else 0.18) * wave, 2),
                ),
                snow_in_hr=base_sample.snow_in_hr,
            )
            series.append(
                HourlyForecastPoint(lat=coord[0], lon=coord[1], timestamp=ts, sample=sample)
            )
        updated[coord] = series

    return updated


def _storm_demo_checkpoint_sample(
    route_idx: int,
    cp_idx: int,
    total_cps: int,
    base_sample: WeatherSample,
) -> WeatherSample:
    """Apply deterministic storm-front conditions per route index for load-rule demos."""
    if route_idx >= 2:
        return WeatherSample(
            wind_mph=min(base_sample.wind_mph, 18.0),
            rain_in_hr=min(base_sample.rain_in_hr, 0.04),
            snow_in_hr=0.0,
        )

    frac = cp_idx / max(1, total_cps - 1)
    in_storm_band = (0.30 <= frac <= 0.65) or (cp_idx == total_cps // 2)
    if not in_storm_band:
        return base_sample

    if route_idx == 0:
        return WeatherSample(
            wind_mph=max(base_sample.wind_mph, 48.0),
            rain_in_hr=max(base_sample.rain_in_hr, 0.44),
            snow_in_hr=base_sample.snow_in_hr,
        )

    return WeatherSample(
        wind_mph=max(base_sample.wind_mph, 39.0),
        rain_in_hr=max(base_sample.rain_in_hr, 0.18),
        snow_in_hr=base_sample.snow_in_hr,
    )


def analyze_trip(
    origin: str,
    destination: str,
    departure_time: datetime,
    load_weight_lbs: float,
    sample_interval_miles: int = 25,
    weather_mode: str = "live",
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
    if weather_mode == "storm_demo":
        forecasts = _apply_storm_demo_grid(
            routes=routes,
            grid_points=grid_points,
            forecasts=forecasts,
            departure_time=departure_time,
        )

    route_lookup: dict[str, CandidateRoute] = {r.route_id: r for r in routes}
    cp_details_by_route: dict[str, list[dict[str, Any]]] = {}
    peaks_by_route: dict[str, dict[str, Any]] = {}
    summaries: list[RouteSummary] = []

    for route_idx, route in enumerate(routes):
        checkpoints = sampled_by_route[route.route_id]
        assessments: list[CheckpointAssessment] = []
        cp_details: list[dict[str, Any]] = []
        peak_wind = 0.0
        peak_rain = 0.0
        peak_snow = 0.0
        escalated_count = 0

        for cp_idx, cp in enumerate(checkpoints):
            sample: WeatherSample = find_forecast_for_eta(
                forecasts.get((cp.lat, cp.lon), []), cp.eta
            )
            if weather_mode == "storm_demo":
                sample = _storm_demo_checkpoint_sample(
                    route_idx=route_idx,
                    cp_idx=cp_idx,
                    total_cps=len(checkpoints),
                    base_sample=sample,
                )
            assessed = assess_checkpoint(
                weather=sample,
                load_weight_lbs=load_weight_lbs,
                mile_marker=cp.mile_marker,
                segment_miles=cp.segment_miles,
            )
            assessments.append(assessed)
            wind_val = round(sample.wind_mph, 1)
            rain_val = round(sample.rain_in_hr, 2)
            snow_val = round(sample.snow_in_hr, 2)
            peak_wind = max(peak_wind, wind_val)
            peak_rain = max(peak_rain, rain_val)
            peak_snow = max(peak_snow, snow_val)
            if assessed.load_escalated:
                escalated_count += 1

            cp_details.append(
                {
                    "index": cp.index,
                    "lat": cp.lat,
                    "lon": cp.lon,
                    "mile_marker": cp.mile_marker,
                    "segment_miles": cp.segment_miles,
                    "eta": cp.eta.isoformat(),
                    "wind_mph": wind_val,
                    "rain_in_hr": rain_val,
                    "snow_in_hr": snow_val,
                    "overall_risk": assessed.overall_risk.label,
                    "load_escalated": assessed.load_escalated,
                }
            )

        cp_details_by_route[route.route_id] = cp_details
        peaks_by_route[route.route_id] = {
            "peak_wind_mph": peak_wind,
            "peak_rain_in_hr": peak_rain,
            "peak_snow_in_hr": peak_snow,
            "load_escalated_count": escalated_count,
        }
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
        peaks = peaks_by_route[summary.route_id]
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
                "peak_wind_mph": peaks["peak_wind_mph"],
                "peak_rain_in_hr": peaks["peak_rain_in_hr"],
                "peak_snow_in_hr": peaks["peak_snow_in_hr"],
                "load_escalated_count": peaks["load_escalated_count"],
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
        "origin_label": routes[0].origin_label or origin,
        "destination_label": routes[0].destination_label or destination,
        "weather_mode": weather_mode,
        "routes": serialized_routes,
        "heatmap_frames": serialized_frames,
    }
