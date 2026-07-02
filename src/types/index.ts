export interface LonLat {
  lon: number;
  lat: number;
}

export interface TileCoord {
  x: number;
  y: number;
  z: number;
}

export interface DistanceResult {
  distance_3d_m: number;
  distance_2d_m: number;
  slope_correction: number;
  ascent_m: number;
  descent_m: number;
  max_elevation_m: number;
  min_elevation_m: number;
  point_count: number;
}

export interface ElevationProfile {
  distances_m: number[];
  elevations_m: number[];
  lons: number[];
  lats: number[];
}

export interface WorkerRequest {
  id: string;
  lons: number[];
  lats: number[];
  zoom?: number;
}

export interface WorkerResponse {
  id: string;
  result?: DistanceResult;
  profile?: ElevationProfile;
  zoom?: number;
  tiles?: number;
  timing?: Record<string, number>;
  error?: string;
}

export type DrawMode = "idle" | "drawing" | "done";
