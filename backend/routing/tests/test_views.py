"""HTTP integration tests for Django health and route analysis endpoints."""

from __future__ import annotations

import importlib.util
import sys
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

HAS_DJANGO = importlib.util.find_spec("django") is not None


@unittest.skipUnless(HAS_DJANGO, "Django not installed in standalone stdlib environment")
class RoutingViewsTests(unittest.TestCase):
    """Verify URL routing, serializer validation, and error mapping."""

    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        import os

        import django

        os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
        django.setup()

    def setUp(self) -> None:
        from rest_framework.test import APIClient

        self.client = APIClient()

    def test_health_endpoint(self) -> None:
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")

    def test_analyze_rejects_departure_outside_forecast_window(self) -> None:
        far_future = (datetime.now(UTC) + timedelta(days=8)).isoformat()
        response = self.client.post(
            "/api/routes/analyze/",
            data={
                "origin": "Chicago, IL",
                "destination": "Dallas, TX",
                "departure_time": far_future,
                "load_weight_lbs": 35000,
                "sample_interval_miles": 25,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("departure_time", response.json())

    def test_analyze_happy_path_and_service_error_mapping(self) -> None:
        from routing.services.http_utils import ServiceError

        departure = (datetime.now(UTC) + timedelta(hours=1)).isoformat()
        body = {
            "origin": "Chicago, IL",
            "destination": "Dallas, TX",
            "departure_time": departure,
            "load_weight_lbs": 35000,
            "sample_interval_miles": 25,
        }
        mock_payload = {"routes": [], "heatmap_frames": []}
        with patch("routing.views.analyze_trip", return_value=mock_payload):
            ok_resp = self.client.post("/api/routes/analyze/", data=body, format="json")
        self.assertEqual(ok_resp.status_code, 200)
        self.assertEqual(ok_resp.json(), mock_payload)

        with patch(
            "routing.views.analyze_trip",
            side_effect=ServiceError("Unknown location", status_code=400),
        ):
            err_resp = self.client.post("/api/routes/analyze/", data=body, format="json")
        self.assertEqual(err_resp.status_code, 400)
        self.assertEqual(err_resp.json()["detail"], "Unknown location")


if __name__ == "__main__":
    unittest.main()
