"""DRF request validation and response serialization contracts."""

from datetime import UTC, datetime, timedelta

from rest_framework import serializers

from .services.http_utils import ensure_utc


class RouteAnalyzeRequestSerializer(serializers.Serializer):
    """Validates trip routing analysis requests."""

    origin = serializers.CharField(max_length=255, trim_whitespace=True)
    destination = serializers.CharField(max_length=255, trim_whitespace=True)
    departure_time = serializers.DateTimeField()
    load_weight_lbs = serializers.FloatField(min_value=0.0)
    sample_interval_miles = serializers.ChoiceField(choices=[10, 25, 50], default=25)
    weather_mode = serializers.ChoiceField(choices=["live", "storm_demo"], default="live")

    def validate_departure_time(self, value: datetime) -> datetime:
        """Ensure departure falls within the Open-Meteo 7-day forecast horizon (-2h..+5d)."""
        now = datetime.now(UTC)
        dt = ensure_utc(value)
        if dt < now - timedelta(hours=2):
            raise serializers.ValidationError(
                "departure_time cannot be more than 2 hours in the past."
            )
        if dt > now + timedelta(days=5):
            raise serializers.ValidationError(
                "departure_time must be within 5 days to cover the 48h forecast window."
            )
        return dt
