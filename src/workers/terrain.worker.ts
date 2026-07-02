import initWasm, {
  decode_terrarium,
  tiles_for_coords,
  optimal_zoom,
  calculate_all,
} from "../wasm/terrain_wasm.js";

import type { WorkerRequest, WorkerResponse } from "../types";

// ── Tile cache ────────────────────────────────────────────────────────────────

const CACHE = new Map<string, Float32Array>();
const MAX_CACHE = 256;

function cacheGet(k: string) {
  return CACHE.get(k);
}
function cacheSet(k: string, v: Float32Array) {
  if (CACHE.size >= MAX_CACHE) CACHE.delete(CACHE.keys().next().value!);
  CACHE.set(k, v);
}

// ── Fetch + decode one tile ───────────────────────────────────────────────────

async function fetchTile(
  x: number,
  y: number,
  z: number,
): Promise<Float32Array> {
  const key = `${z}/${x}/${y}`;
  const hit = cacheGet(key);
  if (hit) return hit;

  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Tile ${key} → HTTP ${resp.status}`);

  const blob = await resp.blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(256, 256);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0);
  const rgba = ctx.getImageData(0, 0, 256, 256).data;

  const decoded = decode_terrarium(new Uint8Array(rgba.buffer));
  const f32 = new Float32Array(decoded);

  cacheSet(key, f32);
  return f32;
}

// ── Neighbour tiles (for Bresenham crossing tile edges) ───────────────────────

function neighbourTiles(
  tileXYs: Uint32Array,
  zoom: number,
): Array<[number, number]> {
  const existing = new Set<string>();
  for (let i = 0; i < tileXYs.length; i += 2) {
    existing.add(`${tileXYs[i]},${tileXYs[i + 1]}`);
  }

  const extras: Array<[number, number]> = [];
  const maxTile = (1 << zoom) - 1;

  for (let i = 0; i < tileXYs.length; i += 2) {
    const x = tileXYs[i]!;
    const y = tileXYs[i + 1]!;

    for (const [dx, dy] of [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx > maxTile || ny > maxTile) continue;
      const key = `${nx},${ny}`;
      if (!existing.has(key)) {
        existing.add(key);
        extras.push([nx, ny]);
      }
    }
  }
  return extras;
}

// ── WASM init guard ───────────────────────────────────────────────────────────

let wasmReady: Promise<void> | null = null;

function ensureWasm(): Promise<void> {
  if (!wasmReady) {
    wasmReady = initWasm().then(() => {
      console.log("[worker] WASM ready");
    });
  }
  return wasmReady;
}

// ── Validate combined result shape ────────────────────────────────────────────

function isValidCombined(val: unknown): val is {
  result: {
    distance_3d_m: number;
    distance_2d_m: number;
    slope_correction: number;
    ascent_m: number;
    descent_m: number;
    max_elevation_m: number;
    min_elevation_m: number;
    point_count: number;
  };
  profile: {
    distances_m: number[];
    elevations_m: number[];
    lons: number[];
    lats: number[];
  };
} {
  if (!val || typeof val !== "object") return false;
  const v = val as Record<string, unknown>;

  // Check result
  if (!v.result || typeof v.result !== "object") return false;
  const r = v.result as Record<string, unknown>;
  if (typeof r.distance_3d_m !== "number") return false;
  if (typeof r.distance_2d_m !== "number") return false;
  if (typeof r.slope_correction !== "number") return false;
  if (typeof r.ascent_m !== "number") return false;
  if (typeof r.descent_m !== "number") return false;
  if (typeof r.max_elevation_m !== "number") return false;
  if (typeof r.min_elevation_m !== "number") return false;
  if (typeof r.point_count !== "number") return false;

  // Check profile
  if (!v.profile || typeof v.profile !== "object") return false;
  const p = v.profile as Record<string, unknown>;
  if (!Array.isArray(p.distances_m)) return false;
  if (!Array.isArray(p.elevations_m)) return false;
  if (!Array.isArray(p.lons)) return false;
  if (!Array.isArray(p.lats)) return false;

  // All four arrays must be same length
  const len = (p.distances_m as unknown[]).length;
  if ((p.elevations_m as unknown[]).length !== len) return false;
  if ((p.lons as unknown[]).length !== len) return false;
  if ((p.lats as unknown[]).length !== len) return false;

  return true;
}

// ── Message handler ───────────────────────────────────────────────────────────

self.onmessage = async (evt: MessageEvent<WorkerRequest>) => {
  const { id, lons, lats, zoom: reqZoom } = evt.data;

  try {
    await ensureWasm();

    const t0 = performance.now();
    const lonsF = new Float64Array(lons);
    const latsF = new Float64Array(lats);

    if (lons.length < 2) {
      throw new Error("Need at least 2 waypoints to calculate distance.");
    }

    // ── 2D length for auto-zoom ─────────────────────────────────────────────
    let len2d = 0;
    for (let i = 1; i < lons.length; i++) {
      const dLat = ((lats[i]! - lats[i - 1]!) * Math.PI) / 180;
      const dLon = ((lons[i]! - lons[i - 1]!) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((lats[i - 1]! * Math.PI) / 180) *
          Math.cos((lats[i]! * Math.PI) / 180) *
          Math.sin(dLon / 2) ** 2;
      len2d += 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, a)));
    }

    const zoom = reqZoom ?? Number(optimal_zoom(len2d));
    console.log(`[worker] zoom=${zoom}, len2d=${len2d.toFixed(0)}m`);

    // ── Tile identification ──────────────────────────────────────────────────
    const rawTileXYs = tiles_for_coords(lonsF, latsF, zoom);
    const tileXYs = new Uint32Array(rawTileXYs);
    const neighbours = neighbourTiles(tileXYs, zoom);
    const t1 = performance.now();

    // ── Fetch all tiles concurrently ─────────────────────────────────────────
    const fetches: Promise<[number, number, Float32Array]>[] = [];

    for (let i = 0; i < tileXYs.length; i += 2) {
      const x = tileXYs[i]!;
      const y = tileXYs[i + 1]!;
      fetches.push(fetchTile(x, y, zoom).then((d) => [x, y, d]));
    }
    for (const [x, y] of neighbours) {
      fetches.push(fetchTile(x, y, zoom).then((d) => [x, y, d]));
    }

    const fetched = await Promise.all(fetches);
    const tileCount = fetched.length;
    const t2 = performance.now();

    console.log(
      `[worker] fetched ${tileCount} tiles in ${(t2 - t1).toFixed(0)}ms`,
    );

    // ── Build flat buffers ───────────────────────────────────────────────────
    const PPT = 256 * 256;
    const flatBuf = new Float32Array(tileCount * PPT);
    const orderedXYs = new Uint32Array(tileCount * 2);

    fetched.forEach(([x, y, data], i) => {
      orderedXYs[i * 2] = x;
      orderedXYs[i * 2 + 1] = y;
      flatBuf.set(data, i * PPT);
    });

    // ── Rust WASM: single pass for result + profile ──────────────────────────
    const combined = calculate_all(
      lonsF,
      latsF,
      orderedXYs,
      flatBuf,
      zoom,
      256,
    );

    const t3 = performance.now();
    console.log(`[worker] WASM done in ${(t3 - t2).toFixed(0)}ms`, combined);

    // ── Validate shape before sending ────────────────────────────────────────
    if (!isValidCombined(combined)) {
      console.error("[worker] unexpected WASM output shape:", combined);
      throw new Error(
        "WASM returned unexpected data shape. " +
          "Did you rebuild after changing lib.rs? Run: npm run wasm",
      );
    }

    const response: WorkerResponse = {
      id,
      result: combined.result,
      profile: combined.profile,
      zoom,
      tiles: tileCount,
      timing: {
        tile_math_ms: t1 - t0,
        fetch_ms: t2 - t1,
        wasm_ms: t3 - t2,
        total_ms: t3 - t0,
      },
    };

    self.postMessage(response);
  } catch (err: any) {
    console.error("[worker] error:", err);
    self.postMessage({
      id,
      error: String(err?.message ?? err),
    } as WorkerResponse);
  }
};
