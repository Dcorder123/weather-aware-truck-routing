export type RiskLevel = "Low" | "Moderate" | "High" | "Severe" | "No Travel";

export type SampleIntervalMiles = 10 | 25 | 50;

export type WeatherMode = "live" | "storm_demo";

export type UnitSystem = "imperial" | "metric";

export interface RouteAnalyzeRequest {
  origin: string;
  destination: string;
  departure_time: string;
  load_weight_lbs: number;
  sample_interval_miles: SampleIntervalMiles;
  weather_mode?: WeatherMode;
}

export interface CheckpointDetail {
  index: number;
  lat: number;
  lon: number;
  mile_marker: number;
  segment_miles: number;
  eta: string;
  wind_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  overall_risk: RiskLevel;
  load_escalated: boolean;
}

export interface RouteOptionSummary {
  route_id: string;
  name: string;
  total_miles: number;
  travel_time_seconds: number;
  low_miles: number;
  moderate_miles: number;
  high_miles: number;
  severe_miles: number;
  no_travel_miles: number;
  average_risk_score: number;
  max_risk: RiskLevel;
  has_no_travel: boolean;
  recommended: boolean;
  recommendation_reason: string;
  peak_wind_mph: number;
  peak_rain_in_hr: number;
  peak_snow_in_hr: number;
  load_escalated_count: number;
  geometry: [number, number][]; // [lon, lat] for GeoJSON / MapLibre
  checkpoints: CheckpointDetail[];
}

export interface HeatmapPoint {
  lat: number;
  lon: number;
  risk_score: number;
  wind_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
}

export interface HeatmapFrame {
  hour_offset: number; // 0..48
  timestamp_iso: string;
  points: HeatmapPoint[];
}

export interface RouteAnalyzeResponse {
  origin_label: string;
  destination_label: string;
  weather_mode: WeatherMode;
  routes: RouteOptionSummary[];
  heatmap_frames: HeatmapFrame[];
}

export interface HealthResponse {
  status: string;
  service: string;
}
