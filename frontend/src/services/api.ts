import type {
  HealthResponse,
  RouteAnalyzeRequest,
  RouteAnalyzeResponse,
} from "../types/routing";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE}/health/`);
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`);
  }
  return (await response.json()) as HealthResponse;
}

export async function analyzeRoutes(
  payload: RouteAnalyzeRequest,
): Promise<RouteAnalyzeResponse> {
  const response = await fetch(`${API_BASE}/routes/analyze/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { detail?: string };
    throw new Error(body.detail || `Route analysis failed (${response.status})`);
  }

  return (await response.json()) as RouteAnalyzeResponse;
}
