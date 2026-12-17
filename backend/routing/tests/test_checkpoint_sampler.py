"""Unit tests for 10/25/50 mile checkpoint sampling and ETA interpolation."""

from __future__ import annotations

import sys
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from routing.services.checkpoint_sampler import (  # noqa: E402
    haversine_miles,
    sample_route_checkpoints,
)


class CheckpointSamplerTests(unittest.TestCase):
    """Verify distance sampling intervals and ETA interpolation."""

    def test_samples_every_25_miles_with_monotonic_etas(self) -> None:
        # Roughly ~69 miles per degree of latitude
        coords = [(40.0, -89.0), (41.0, -89.0)]
        expected_total = haversine_miles(*coords[0], *coords[1])
        departure = datetime(2026, 12, 17, 12, 0, tzinfo=UTC)
        duration_sec = 3600.0

        checkpoints = sample_route_checkpoints(
            coordinates=coords,
            total_duration_seconds=duration_sec,
            departure_time=departure,
            interval_miles=25,
        )

        # ~69 miles at 25 mi interval -> 0, 25, 50, ~69.09
        self.assertEqual([cp.mile_marker for cp in checkpoints[:-1]], [0.0, 25.0, 50.0])
        self.assertAlmostEqual(checkpoints[-1].mile_marker, round(expected_total, 2), places=2)
        self.assertAlmostEqual(
            sum(cp.segment_miles for cp in checkpoints),
            checkpoints[-1].mile_marker,
            places=2,
        )
        self.assertEqual(checkpoints[0].eta, departure)
        self.assertEqual(checkpoints[-1].eta, departure + timedelta(seconds=duration_sec))

        for prev, curr in zip(checkpoints, checkpoints[1:], strict=False):
            self.assertLess(prev.eta, curr.eta)

    def test_supports_10_and_50_mile_intervals_and_rejects_invalid(self) -> None:
        coords = [(40.0, -89.0), (41.0, -89.0)]
        departure = datetime(2026, 12, 17, 8, 0, tzinfo=UTC)

        cp_10 = sample_route_checkpoints(coords, 3600.0, departure, interval_miles=10)
        cp_50 = sample_route_checkpoints(coords, 3600.0, departure, interval_miles=50)

        self.assertGreater(len(cp_10), len(cp_50))
        self.assertEqual([cp.mile_marker for cp in cp_50[:-1]], [0.0, 50.0])

        with self.assertRaises(ValueError):
            sample_route_checkpoints(coords, 3600.0, departure, interval_miles=15)


if __name__ == "__main__":
    unittest.main()
