"""Unit tests for pure Python weather risk, load overrides, and ranking rules."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

# Allow running via `python3 -m unittest discover -s backend/routing/tests`
BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from routing.domain import (  # noqa: E402
    CheckpointAssessment,
    RiskLevel,
    RouteSummary,
    WeatherSample,
    assess_checkpoint,
    classify_rain,
    classify_snow,
    classify_wind,
    recommend_routes,
    summarize_route,
)


class RiskThresholdsTests(unittest.TestCase):
    """Verify exact boundary behavior for wind, rain, snow, and load overrides."""

    def test_wind_thresholds_without_load_escalation(self) -> None:
        cases = [
            (0.0, RiskLevel.LOW),
            (24.9, RiskLevel.LOW),
            (25.0, RiskLevel.MODERATE),
            (34.9, RiskLevel.MODERATE),
            (35.0, RiskLevel.HIGH),
            (44.9, RiskLevel.HIGH),
            (45.0, RiskLevel.SEVERE),
            (54.9, RiskLevel.SEVERE),
            (55.0, RiskLevel.NO_TRAVEL),
            (72.0, RiskLevel.NO_TRAVEL),
        ]
        for wind, expected in cases:
            with self.subTest(wind=wind):
                risk, escalated = classify_wind(wind, load_weight_lbs=10_000)
                self.assertEqual(risk, expected)
                self.assertFalse(escalated)

    def test_load_weight_overrides_strict_boundaries(self) -> None:
        # 45-54 mph + >30,000 lb -> No Travel (30,000 stays Severe)
        risk_at_30k, esc_30k = classify_wind(48.0, load_weight_lbs=30_000)
        self.assertEqual(risk_at_30k, RiskLevel.SEVERE)
        self.assertFalse(esc_30k)

        risk_over_30k, esc_over_30k = classify_wind(48.0, load_weight_lbs=30_001)
        self.assertEqual(risk_over_30k, RiskLevel.NO_TRAVEL)
        self.assertTrue(esc_over_30k)

        # 35-44 mph + >40,000 lb -> Severe (40,000 stays High)
        risk_at_40k, esc_40k = classify_wind(38.0, load_weight_lbs=40_000)
        self.assertEqual(risk_at_40k, RiskLevel.HIGH)
        self.assertFalse(esc_40k)

        risk_over_40k, esc_over_40k = classify_wind(38.0, load_weight_lbs=40_001)
        self.assertEqual(risk_over_40k, RiskLevel.SEVERE)
        self.assertTrue(esc_over_40k)

        # >=55 mph -> No Travel for any load, including 0 lb
        risk_zero_load, _ = classify_wind(55.0, load_weight_lbs=0)
        self.assertEqual(risk_zero_load, RiskLevel.NO_TRAVEL)

    def test_rain_thresholds(self) -> None:
        cases = [
            (0.0, RiskLevel.LOW),
            (0.09, RiskLevel.LOW),
            (0.10, RiskLevel.MODERATE),
            (0.25, RiskLevel.MODERATE),
            (0.26, RiskLevel.HIGH),
            (0.50, RiskLevel.HIGH),
            (0.51, RiskLevel.SEVERE),
            (1.00, RiskLevel.SEVERE),
            (1.01, RiskLevel.NO_TRAVEL),
        ]
        for rain, expected in cases:
            with self.subTest(rain=rain):
                self.assertEqual(classify_rain(rain), expected)

    def test_snow_thresholds(self) -> None:
        cases = [
            (0.0, RiskLevel.LOW),
            (0.49, RiskLevel.LOW),
            (0.50, RiskLevel.MODERATE),
            (1.00, RiskLevel.MODERATE),
            (1.01, RiskLevel.HIGH),
            (2.00, RiskLevel.HIGH),
            (2.01, RiskLevel.SEVERE),
            (3.00, RiskLevel.SEVERE),
            (3.01, RiskLevel.NO_TRAVEL),
        ]
        for snow, expected in cases:
            with self.subTest(snow=snow):
                self.assertEqual(classify_snow(snow), expected)

    def test_assess_checkpoint_picks_max_hazard(self) -> None:
        assessment = assess_checkpoint(
            weather=WeatherSample(wind_mph=20.0, rain_in_hr=0.60, snow_in_hr=0.2),
            load_weight_lbs=45_000,
            mile_marker=25.0,
            segment_miles=25.0,
        )
        self.assertEqual(assessment.wind_risk, RiskLevel.LOW)
        self.assertEqual(assessment.rain_risk, RiskLevel.SEVERE)
        self.assertEqual(assessment.snow_risk, RiskLevel.LOW)
        self.assertEqual(assessment.overall_risk, RiskLevel.SEVERE)
        self.assertFalse(assessment.load_escalated)

    def test_negative_inputs_raise_value_error(self) -> None:
        with self.assertRaises(ValueError):
            classify_wind(-1.0)
        with self.assertRaises(ValueError):
            classify_wind(10.0, load_weight_lbs=-5.0)
        with self.assertRaises(ValueError):
            classify_rain(-0.1)
        with self.assertRaises(ValueError):
            classify_snow(-0.1)


class RouteRecommendationTests(unittest.TestCase):
    """Verify mileage aggregation and all tie-breaker tiers."""

    def _make_summary(
        self,
        route_id: str,
        *,
        travel_time_seconds: float = 3600.0,
        severe_miles: float = 0.0,
        high_miles: float = 0.0,
        no_travel_miles: float = 0.0,
        average_risk_score: float = 1.0,
    ) -> RouteSummary:
        return RouteSummary(
            route_id=route_id,
            name=f"Route {route_id}",
            total_miles=100.0,
            travel_time_seconds=travel_time_seconds,
            low_miles=max(0.0, 100.0 - severe_miles - high_miles - no_travel_miles),
            moderate_miles=0.0,
            high_miles=high_miles,
            severe_miles=severe_miles,
            no_travel_miles=no_travel_miles,
            average_risk_score=average_risk_score,
            max_risk=RiskLevel.NO_TRAVEL if no_travel_miles > 0 else RiskLevel.LOW,
            has_no_travel=no_travel_miles > 0,
        )

    def test_summarize_route_weights_average_risk_by_segment_miles(self) -> None:
        assessments = [
            CheckpointAssessment(
                0.0, 0.0, RiskLevel.HIGH, RiskLevel.LOW, RiskLevel.LOW, RiskLevel.HIGH, False
            ),
            CheckpointAssessment(
                25.0, 25.0, RiskLevel.LOW, RiskLevel.LOW, RiskLevel.LOW, RiskLevel.LOW, False
            ),
            CheckpointAssessment(
                75.0, 50.0, RiskLevel.SEVERE, RiskLevel.LOW, RiskLevel.LOW, RiskLevel.SEVERE, False
            ),
        ]
        summary = summarize_route("r1", "I-55", 5400.0, assessments)
        self.assertEqual(summary.total_miles, 75.0)
        self.assertEqual(summary.low_miles, 25.0)
        self.assertEqual(summary.severe_miles, 50.0)
        # (25*1 + 50*4) / 75 = 225 / 75 = 3.0
        self.assertAlmostEqual(summary.average_risk_score, 3.0, places=4)
        self.assertEqual(summary.max_risk, RiskLevel.SEVERE)
        self.assertFalse(summary.has_no_travel)

    def test_recommendation_tie_breakers(self) -> None:
        # Tier 1: No Travel miles loses even if faster and fewer severe miles
        route_no_travel = self._make_summary(
            "no_travel", no_travel_miles=5.0, travel_time_seconds=1000.0
        )
        # Tier 2: Fewer Severe miles wins over faster route with more Severe miles
        route_more_severe = self._make_summary(
            "more_severe", severe_miles=20.0, travel_time_seconds=2000.0
        )
        # Tier 3: Fewer High miles wins when Severe miles tie
        route_more_high = self._make_summary(
            "more_high", severe_miles=0.0, high_miles=25.0, travel_time_seconds=2500.0
        )
        # Tier 4: Lower average risk wins when Severe & High miles tie
        route_higher_avg = self._make_summary(
            "higher_avg", high_miles=10.0, average_risk_score=2.4, travel_time_seconds=3000.0
        )
        # Tier 5: Shorter travel time wins when all risk metrics tie
        route_slower = self._make_summary(
            "slower", high_miles=10.0, average_risk_score=1.8, travel_time_seconds=4500.0
        )
        route_best = self._make_summary(
            "best", high_miles=10.0, average_risk_score=1.8, travel_time_seconds=3600.0
        )

        ranked = recommend_routes(
            [
                route_no_travel,
                route_more_severe,
                route_more_high,
                route_higher_avg,
                route_slower,
                route_best,
            ]
        )
        self.assertEqual(
            [r.route_id for r in ranked],
            ["best", "slower", "higher_avg", "more_high", "more_severe", "no_travel"],
        )
        self.assertTrue(ranked[0].recommended)
        self.assertTrue(all(not r.recommended for r in ranked[1:]))
        self.assertIn("Recommended:", ranked[0].recommendation_reason)

    def test_origin_no_travel_with_zero_miles_still_loses_to_safe_route(self) -> None:
        origin_hazard = summarize_route(
            "origin-hazard",
            "Stormy Origin",
            1800.0,
            [
                CheckpointAssessment(
                    0.0, 0.0, RiskLevel.NO_TRAVEL, RiskLevel.LOW, RiskLevel.LOW,
                    RiskLevel.NO_TRAVEL, False,
                ),
                CheckpointAssessment(
                    25.0, 25.0, RiskLevel.LOW, RiskLevel.LOW, RiskLevel.LOW,
                    RiskLevel.LOW, False,
                ),
            ],
        )
        safe_slower = self._make_summary("safe-slower", travel_time_seconds=3600.0)
        ranked = recommend_routes([origin_hazard, safe_slower])
        self.assertEqual([r.route_id for r in ranked], ["safe-slower", "origin-hazard"])
        self.assertTrue(ranked[0].recommended)
        self.assertTrue(origin_hazard.has_no_travel)


if __name__ == "__main__":
    unittest.main()
