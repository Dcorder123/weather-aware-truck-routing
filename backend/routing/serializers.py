"""DRF request validation and response serialization contracts."""

from rest_framework import serializers


class RouteAnalyzeRequestSerializer(serializers.Serializer):
    """Validates trip routing analysis requests."""

    origin = serializers.CharField(max_length=255, trim_whitespace=True)
    destination = serializers.CharField(max_length=255, trim_whitespace=True)
    departure_time = serializers.DateTimeField()
    load_weight_lbs = serializers.FloatField(min_value=0.0)
    sample_interval_miles = serializers.ChoiceField(choices=[10, 25, 50], default=25)
