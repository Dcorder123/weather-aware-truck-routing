"""Pure Python weather risk classification, load rules, and route ranking."""

from __future__ import annotations

from dataclasses import dataclass
from enum import IntEnum


class RiskLevel(IntEnum):
    """Ordered checkpoint risk severity levels."""

    LOW = 1
    MODERATE = 2
    HIGH = 3
    SEVERE = 4
    NO_TRAVEL = 5

    @property
    def label(self) -> str:
        return {
            RiskLevel.LOW: "Low",
            RiskLevel.MODERATE: "Moderate",
            RiskLevel.HIGH: "High",
            RiskLevel.SEVERE: "Severe",
            RiskLevel.NO_TRAVEL: "No Travel",
        }[self]


@dataclass(frozen=True, slots=True)
class WeatherSample:
    """Weather metrics at a single route checkpoint."""

    wind_mph: float
    rain_in_hr: float
    snow_in_hr: float


@dataclass(frozen=True, slots=True)
class CheckpointAssessment:
    """Evaluated risk breakdown for a single route checkpoint."""

    mile_marker: float
    segment_miles: float
    wind_risk: RiskLevel
    rain_risk: RiskLevel
    snow_risk: RiskLevel
    overall_risk: RiskLevel
    load_escalated: bool


@dataclass(frozen=True, slots=True)
class RouteSummary:
    """Aggregated risk and travel time summary for a candidate route."""

    route_id: str
    name: str
    total_miles: float
    travel_time_seconds: float
    low_miles: float
    moderate_miles: float
    high_miles: float
    severe_miles: float
    no_travel_miles: float
    average_risk_score: float
    max_risk: RiskLevel
    has_no_travel: bool
    recommended: bool = False
    recommendation_reason: str = ""


def classify_wind(wind_mph: float, load_weight_lbs: float = 0.0) -> tuple[RiskLevel, bool]:
    """Classify wind risk with load-weight overrides.

    Thresholds (mph):
    - < 25: Low
    - 25..34.999...: Moderate
    - 35..44.999...: High (Severe if load_weight_lbs > 40,000)
    - 45..54.999...: Severe (No Travel if load_weight_lbs > 30,000)
    - >= 55: No Travel for any load
    """
    if wind_mph < 0:
        raise ValueError("wind_mph cannot be negative")
    if load_weight_lbs < 0:
        raise ValueError("load_weight_lbs cannot be negative")

    if wind_mph >= 55.0:
        return RiskLevel.NO_TRAVEL, False

    if wind_mph >= 45.0:
        if load_weight_lbs > 30_000.0:
            return RiskLevel.NO_TRAVEL, True
        return RiskLevel.SEVERE, False

    if wind_mph >= 35.0:
        if load_weight_lbs > 40_000.0:
            return RiskLevel.SEVERE, True
        return RiskLevel.HIGH, False

    if wind_mph >= 25.0:
        return RiskLevel.MODERATE, False

    return RiskLevel.LOW, False


def classify_rain(rain_in_hr: float) -> RiskLevel:
    """Classify hourly rainfall intensity (inches/hour)."""
    if rain_in_hr < 0:
        raise ValueError("rain_in_hr cannot be negative")

    if rain_in_hr > 1.00:
        return RiskLevel.NO_TRAVEL
    if rain_in_hr > 0.50:
        return RiskLevel.SEVERE
    if rain_in_hr > 0.25:
        return RiskLevel.HIGH
    if rain_in_hr >= 0.10:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def classify_snow(snow_in_hr: float) -> RiskLevel:
    """Classify hourly snowfall intensity (inches/hour)."""
    if snow_in_hr < 0:
        raise ValueError("snow_in_hr cannot be negative")

    if snow_in_hr > 3.0:
        return RiskLevel.NO_TRAVEL
    if snow_in_hr > 2.0:
        return RiskLevel.SEVERE
    if snow_in_hr > 1.0:
        return RiskLevel.HIGH
    if snow_in_hr >= 0.5:
        return RiskLevel.MODERATE
    return RiskLevel.LOW


def assess_checkpoint(
    weather: WeatherSample,
    load_weight_lbs: float,
    mile_marker: float = 0.0,
    segment_miles: float = 0.0,
) -> CheckpointAssessment:
    """Evaluate a checkpoint across wind (+ load override), rain, and snow."""
    wind_risk, load_escalated = classify_wind(weather.wind_mph, load_weight_lbs)
    rain_risk = classify_rain(weather.rain_in_hr)
    snow_risk = classify_snow(weather.snow_in_hr)
    overall = max(wind_risk, rain_risk, snow_risk)

    return CheckpointAssessment(
        mile_marker=mile_marker,
        segment_miles=segment_miles,
        wind_risk=wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        overall_risk=overall,
        load_escalated=load_escalated,
    )


def summarize_route(
    route_id: str,
    name: str,
    travel_time_seconds: float,
    assessments: list[CheckpointAssessment],
) -> RouteSummary:
    """Aggregate checkpoint assessments into route-level risk mileage and scores."""
    if not assessments:
        raise ValueError("assessments cannot be empty")

    miles_by_level: dict[RiskLevel, float] = {level: 0.0 for level in RiskLevel}
    weighted_sum = 0.0
    total_segment_miles = 0.0

    for item in assessments:
        miles_by_level[item.overall_risk] += item.segment_miles
        weighted_sum += item.overall_risk.value * item.segment_miles
        total_segment_miles += item.segment_miles

    if total_segment_miles > 0:
        avg_risk = weighted_sum / total_segment_miles
    else:
        avg_risk = sum(item.overall_risk.value for item in assessments) / len(assessments)

    max_risk = max(item.overall_risk for item in assessments)
    no_travel_miles = round(miles_by_level[RiskLevel.NO_TRAVEL], 2)

    return RouteSummary(
        route_id=route_id,
        name=name,
        total_miles=round(total_segment_miles, 2),
        travel_time_seconds=travel_time_seconds,
        low_miles=round(miles_by_level[RiskLevel.LOW], 2),
        moderate_miles=round(miles_by_level[RiskLevel.MODERATE], 2),
        high_miles=round(miles_by_level[RiskLevel.HIGH], 2),
        severe_miles=round(miles_by_level[RiskLevel.SEVERE], 2),
        no_travel_miles=no_travel_miles,
        average_risk_score=round(avg_risk, 4),
        max_risk=max_risk,
        has_no_travel=no_travel_miles > 0 or max_risk == RiskLevel.NO_TRAVEL,
    )


def _recommendation_key(summary: RouteSummary) -> tuple[int, float, float, float, float, float]:
    """Return ascending sort key matching Spotter route recommendation rules."""
    return (
        int(summary.has_no_travel),
        summary.no_travel_miles,
        summary.severe_miles,
        summary.high_miles,
        summary.average_risk_score,
        summary.travel_time_seconds,
    )


def recommend_routes(summaries: list[RouteSummary]) -> list[RouteSummary]:
    """Rank routes from safest/best to riskiest and mark the top recommendation."""
    if not summaries:
        return []

    ranked = sorted(summaries, key=_recommendation_key)
    best = ranked[0]

    if best.has_no_travel:
        reason = (
            "Best available option, but contains No Travel segments "
            f"({best.no_travel_miles:.1f} mi). Delay departure or inspect conditions."
        )
    else:
        reason = (
            f"Recommended: {best.severe_miles:.1f} Severe mi, {best.high_miles:.1f} High mi, "
            f"avg risk {best.average_risk_score:.2f}, "
            f"ETA {best.travel_time_seconds / 3600:.1f}h."
        )

    result: list[RouteSummary] = []
    for idx, summary in enumerate(ranked):
        result.append(
            RouteSummary(
                route_id=summary.route_id,
                name=summary.name,
                total_miles=summary.total_miles,
                travel_time_seconds=summary.travel_time_seconds,
                low_miles=summary.low_miles,
                moderate_miles=summary.moderate_miles,
                high_miles=summary.high_miles,
                severe_miles=summary.severe_miles,
                no_travel_miles=summary.no_travel_miles,
                average_risk_score=summary.average_risk_score,
                max_risk=summary.max_risk,
                has_no_travel=summary.has_no_travel,
                recommended=(idx == 0),
                recommendation_reason=reason if idx == 0 else "",
            )
        )
    return result
