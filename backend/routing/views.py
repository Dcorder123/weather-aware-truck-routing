"""HTTP adapters for healthchecks and weather-aware route analysis."""

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from .serializers import RouteAnalyzeRequestSerializer


class HealthCheckView(APIView):
    """Lightweight liveness check endpoint."""

    def get(self, request: Request) -> Response:
        return Response(
            {"status": "ok", "service": "weather-aware-truck-routing"},
            status=status.HTTP_200_OK,
        )


class RouteAnalyzeView(APIView):
    """Validates trip parameters; live routing & weather adapters wired in Phase 1."""

    def post(self, request: Request) -> Response:
        serializer = RouteAnalyzeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        return Response(
            {
                "detail": (
                    "Input validated. Live routing (ORS/OSRM) and Open-Meteo "
                    "forecast adapters are scheduled for the next milestone."
                ),
                "validated_request": serializer.validated_data,
            },
            status=status.HTTP_501_NOT_IMPLEMENTED,
        )
