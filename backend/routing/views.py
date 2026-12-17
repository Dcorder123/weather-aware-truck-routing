"""HTTP adapters for healthchecks and weather-aware route analysis."""

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import RouteAnalyzeRequestSerializer
from .services.analyzer import analyze_trip
from .services.http_utils import ServiceError


class HealthCheckView(APIView):
    """Lightweight liveness check endpoint."""

    def get(self, request: Request) -> Response:
        return Response(
            {"status": "ok", "service": "weather-aware-truck-routing"},
            status=status.HTTP_200_OK,
        )


class RouteAnalyzeView(APIView):
    """Analyze 3 candidate truck routes with ETA weather risk and 0-48h heatmap."""

    def post(self, request: Request) -> Response:
        serializer = RouteAnalyzeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        params = serializer.validated_data

        try:
            payload = analyze_trip(
                origin=params["origin"],
                destination=params["destination"],
                departure_time=params["departure_time"],
                load_weight_lbs=params["load_weight_lbs"],
                sample_interval_miles=params["sample_interval_miles"],
                weather_mode=params["weather_mode"],
            )
        except ServiceError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)

        return Response(payload, status=status.HTTP_200_OK)
