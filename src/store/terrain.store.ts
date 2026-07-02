import { create } from "zustand";
import type {
  LonLat,
  DistanceResult,
  ElevationProfile,
  DrawMode,
} from "../types";

interface TerrainState {
  mode: DrawMode;
  waypoints: LonLat[];
  result: DistanceResult | null;
  profile: ElevationProfile | null;
  zoom: number | null;
  tileCount: number | null;
  timing: Record<string, number> | null;
  loading: boolean;
  error: string | null;

  // ── Bidirectional hover ─────────────────────────────────────────────────
  // Index into profile arrays (drives both chart highlight & map marker)
  hoveredIdx: number | null;

  setMode: (m: DrawMode) => void;
  addWaypoint: (p: LonLat) => void;
  clearAll: () => void;
  setResult: (
    r: DistanceResult,
    p: ElevationProfile,
    z: number,
    t: number,
    timing: Record<string, number>,
  ) => void;
  setLoading: (v: boolean) => void;
  setError: (e: string) => void;

  // Hover from either chart or map → syncs both
  setHoveredIdx: (i: number | null) => void;
}

export const useTerrainStore = create<TerrainState>((set) => ({
  mode: "idle",
  waypoints: [],
  result: null,
  profile: null,
  zoom: null,
  tileCount: null,
  timing: null,
  loading: false,
  error: null,
  hoveredIdx: null,

  setMode: (mode) => set({ mode }),
  addWaypoint: (p) => set((s) => ({ waypoints: [...s.waypoints, p] })),
  setHoveredIdx: (i) => set({ hoveredIdx: i }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error, loading: false }),

  clearAll: () =>
    set({
      waypoints: [],
      result: null,
      profile: null,
      zoom: null,
      tileCount: null,
      timing: null,
      loading: false,
      error: null,
      mode: "idle",
      hoveredIdx: null,
    }),

  setResult: (result, profile, zoom, tileCount, timing) =>
    set({
      result,
      profile,
      zoom,
      tileCount,
      timing,
      loading: false,
      error: null,
    }),
}));
