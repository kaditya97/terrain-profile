import { useEffect, useRef, useCallback } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTerrainStore } from "../store/terrain.store";
import { useTerrainDistance } from "../hooks/useTerrainDistance";
import type { ElevationProfile } from "../types";

const WAYPOINT_SRC = "waypoints";
const LINE_SRC = "line";
const HOVER_SRC = "hover-pt";

// ── Safe profile accessor ─────────────────────────────────────────────────────

function profileHasCoords(
  p: ElevationProfile | null | undefined,
): p is ElevationProfile & { lons: number[]; lats: number[] } {
  return (
    p != null &&
    Array.isArray(p.lons) &&
    Array.isArray(p.lats) &&
    p.lons.length > 0 &&
    p.lats.length > 0 &&
    p.lons.length === p.lats.length &&
    p.lons.length === p.distances_m.length
  );
}

export function MapView() {
  const mapRef = useRef<maplibregl.Map | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Keep a ref to profile so event handlers always see latest value
  // without needing to re-register listeners
  const profileRef = useRef<ElevationProfile | null>(null);

  const {
    mode,
    waypoints,
    hoveredIdx,
    profile,
    addWaypoint,
    setMode,
    setHoveredIdx,
  } = useTerrainStore();

  const { calculate } = useTerrainDistance();

  // Sync profile into ref so map event handlers don't capture stale closures
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  // ── Hover source helpers ──────────────────────────────────────────────────

  const setHoverSource = useCallback((lon: number, lat: number) => {
    const map = mapRef.current;
    if (!map?.getSource(HOVER_SRC)) return;
    (map.getSource(HOVER_SRC) as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [lon, lat] },
          properties: {},
        },
      ],
    });
  }, []);

  const clearHoverSource = useCallback(() => {
    const map = mapRef.current;
    if (!map?.getSource(HOVER_SRC)) return;
    (map.getSource(HOVER_SRC) as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: [],
    });
  }, []);

  // ── Nearest profile index from mouse lon/lat ──────────────────────────────
  // Uses profileRef so this function never needs to be recreated

  const nearestProfileIdx = useCallback(
    (mLon: number, mLat: number): number | null => {
      const prof = profileRef.current;

      // Guard: profile must exist and have coordinate arrays
      if (!profileHasCoords(prof)) return null;

      let best = 0;
      let bestDist = Infinity;

      for (let i = 0; i < prof.lons.length; i++) {
        const pLon = prof.lons[i];
        const pLat = prof.lats[i];

        // Skip any NaN entries that may have slipped through
        if (
          pLon == null ||
          pLat == null ||
          !isFinite(pLon) ||
          !isFinite(pLat)
        ) {
          continue;
        }

        const dLon = pLon - mLon;
        const dLat = pLat - mLat;
        const d = dLon * dLon + dLat * dLat;

        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }

      return best;
    },
    [], // stable — reads profileRef, not profile
  );

  // ── Map init (runs once) ──────────────────────────────────────────────────

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            attribution: "© OpenStreetMap contributors",
          },
        },
        layers: [{ id: "osm-layer", type: "raster", source: "osm" }],
      },
      center: [0, 20],
      zoom: 3,
    });

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    map.addControl(
      new maplibregl.ScaleControl({ unit: "metric" }),
      "bottom-right",
    );

    map.on("load", () => {
      // ── Line sources & layers ───────────────────────────────────────────
      map.addSource(LINE_SRC, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "line-casing",
        type: "line",
        source: LINE_SRC,
        paint: {
          "line-color": "#000000",
          "line-width": 6,
          "line-opacity": 0.25,
        },
      });
      map.addLayer({
        id: "line-fill",
        type: "line",
        source: LINE_SRC,
        paint: {
          "line-color": "#10b981",
          "line-width": 3,
        },
      });
      // Wide invisible layer — easy hover target
      map.addLayer({
        id: "line-hover-target",
        type: "line",
        source: LINE_SRC,
        paint: {
          "line-color": "#10b981",
          "line-width": 24,
          "line-opacity": 0,
        },
      });

      // ── Waypoint dots ───────────────────────────────────────────────────
      map.addSource(WAYPOINT_SRC, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "wp-circle",
        type: "circle",
        source: WAYPOINT_SRC,
        paint: {
          "circle-radius": 6,
          "circle-color": "#10b981",
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });

      // ── Hover marker ────────────────────────────────────────────────────
      map.addSource(HOVER_SRC, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      map.addLayer({
        id: "hover-pulse",
        type: "circle",
        source: HOVER_SRC,
        paint: {
          "circle-radius": 16,
          "circle-color": "#f59e0b",
          "circle-opacity": 0.18,
        },
      });
      map.addLayer({
        id: "hover-dot",
        type: "circle",
        source: HOVER_SRC,
        paint: {
          "circle-radius": 6,
          "circle-color": "#f59e0b",
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#ffffff",
        },
      });

      // ── Map → chart sync ────────────────────────────────────────────────
      map.on("mousemove", "line-hover-target", (e) => {
        map.getCanvas().style.cursor = "crosshair";
        const idx = nearestProfileIdx(e.lngLat.lng, e.lngLat.lat);
        if (idx !== null) {
          useTerrainStore.getState().setHoveredIdx(idx);
        }
      });

      map.on("mouseleave", "line-hover-target", () => {
        map.getCanvas().style.cursor = "";
        useTerrainStore.getState().setHoveredIdx(null);
      });
    });

    mapRef.current = map;
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Draw interaction ──────────────────────────────────────────────────────

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onClick = (e: maplibregl.MapMouseEvent) => {
      if (mode !== "drawing") return;
      addWaypoint({ lon: e.lngLat.lng, lat: e.lngLat.lat });
    };

    const onDblClick = (e: maplibregl.MapMouseEvent) => {
      if (mode !== "drawing") return;
      e.preventDefault();
      const pts = useTerrainStore.getState().waypoints;
      if (pts.length >= 2) {
        setMode("done");
        calculate(
          pts.map((p) => p.lon),
          pts.map((p) => p.lat),
        );
      }
    };

    map.on("click", onClick);
    map.on("dblclick", onDblClick);
    return () => {
      map.off("click", onClick);
      map.off("dblclick", onDblClick);
    };
  }, [mode, addWaypoint, setMode, calculate]);

  // ── Cursor ────────────────────────────────────────────────────────────────

  useEffect(() => {
    const canvas = mapRef.current?.getCanvas();
    if (!canvas) return;
    canvas.style.cursor = mode === "drawing" ? "crosshair" : "grab";
  }, [mode]);

  // ── Waypoints → map sources ───────────────────────────────────────────────

  useEffect(() => {
    const map = mapRef.current;
    if (!map?.getSource(WAYPOINT_SRC)) return;

    (map.getSource(WAYPOINT_SRC) as maplibregl.GeoJSONSource).setData({
      type: "FeatureCollection",
      features: waypoints.map((p) => ({
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [p.lon, p.lat] },
        properties: {},
      })),
    });

    if (waypoints.length >= 2) {
      (map.getSource(LINE_SRC) as maplibregl.GeoJSONSource).setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature" as const,
            geometry: {
              type: "LineString" as const,
              coordinates: waypoints.map((p) => [p.lon, p.lat]),
            },
            properties: {},
          },
        ],
      });
    }
  }, [waypoints]);

  // ── hoveredIdx → map marker ───────────────────────────────────────────────
  // This effect uses profile.lons[hoveredIdx] / profile.lats[hoveredIdx]
  // which are the exact Bresenham pixel centres computed by Rust

  useEffect(() => {
    if (hoveredIdx === null) {
      clearHoverSource();
      return;
    }

    // Guard: profile must have coordinate arrays
    if (!profileHasCoords(profile)) {
      clearHoverSource();
      return;
    }

    // Guard: index must be in bounds
    if (hoveredIdx < 0 || hoveredIdx >= profile.lons.length) {
      clearHoverSource();
      return;
    }

    const lon = profile.lons[hoveredIdx];
    const lat = profile.lats[hoveredIdx];

    // Guard: coordinates must be finite numbers
    if (lon == null || lat == null || !isFinite(lon) || !isFinite(lat)) {
      clearHoverSource();
      return;
    }

    setHoverSource(lon, lat);
  }, [hoveredIdx, profile, setHoverSource, clearHoverSource]);

  return <div ref={containerRef} className="absolute inset-0 h-screen" />;
}
