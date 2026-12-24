export type Coordinate = [number, number]
export type Risk = 'low' | 'moderate' | 'high' | 'severe' | 'no_travel' | 'unknown'
export interface Location { label: string; coordinate?: Coordinate }
export interface Trip {
  origin: Location; destination: Location; departure_time: string
  load_weight_lbs: number; checkpoint_interval_miles: number
}
export interface Weather { wind_mph: number; rain_in_hr: number; snow_in_hr: number }
export interface Checkpoint {
  coordinate: Coordinate; distance_miles: number; eta: string; forecast_time: string
  weather: Weather | null; risk: Risk
}
export interface Segment { risk: Risk; miles: number; coordinates: Coordinate[] }
export interface Route {
  id: string; distance_miles: number; duration_seconds: number
  risk_miles: Record<Risk, number>; average_risk: number | null
  forecast_complete: boolean; notices: string[]; checkpoints: Checkpoint[]
  segments: Segment[]; geometry: {type: 'LineString'; coordinates: Coordinate[]}
}
export interface Analysis {
  mode: 'live' | 'demo'; generated_at: string; departure_time: string
  origin: Location; destination: Location; routes: Route[]
  recommended_route_id: string | null; warnings: string[]
  heatmap: {times: string[]; points: {coordinate: Coordinate; risk: (number | null)[]}[]}
}
