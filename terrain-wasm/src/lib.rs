use wasm_bindgen::prelude::*;
use serde::{Deserialize, Serialize};

#[wasm_bindgen(start)]
pub fn init_panic_hook() {
    console_error_panic_hook::set_once();
}

// ── Types ─────────────────────────────────────────────────────────────────────

#[derive(Serialize, Deserialize)]
pub struct DistanceResult {
    pub distance_3d_m:    f64,
    pub distance_2d_m:    f64,
    pub slope_correction: f64,
    pub ascent_m:         f64,
    pub descent_m:        f64,
    pub max_elevation_m:  f64,
    pub min_elevation_m:  f64,
    pub point_count:      usize,
}

#[derive(Serialize, Deserialize)]
pub struct ElevationProfile {
    pub distances_m:  Vec<f64>,
    pub elevations_m: Vec<f64>,
    pub lons:         Vec<f64>,   // actual lon per sampled pixel
    pub lats:         Vec<f64>,   // actual lat per sampled pixel
}

#[derive(Serialize)]
struct Combined {
    result:  DistanceResult,
    profile: ElevationProfile,
}

// ── Constants ─────────────────────────────────────────────────────────────────

const R:      f64 = 6_371_000.0;
const TO_RAD: f64 = std::f64::consts::PI / 180.0;

// ── Tile math ─────────────────────────────────────────────────────────────────

#[wasm_bindgen]
pub fn optimal_zoom(line_length_m: f64) -> u32 {
    match line_length_m as u64 {
        l if l > 100_000 => 11,
        l if l >  50_000 => 12,
        l if l >  10_000 => 13,
        l if l >   1_000 => 14,
        _                => 15,
    }
}

#[wasm_bindgen]
pub fn tiles_for_coords(lons: &[f64], lats: &[f64], zoom: u32) -> Vec<u32> {
    let n = (1u64 << zoom) as f64;
    let mut seen = std::collections::HashSet::new();
    let mut out: Vec<u32> = Vec::new();

    for (&lon, &lat) in lons.iter().zip(lats.iter()) {
        let (tx, ty) = lonlat_to_tile(lon, lat, n);
        if seen.insert((tx, ty)) {
            out.push(tx);
            out.push(ty);
        }
    }
    out
}

// ── Internal helpers ──────────────────────────────────────────────────────────

fn lonlat_to_tile(lon: f64, lat: f64, n: f64) -> (u32, u32) {
    let lat_r   = lat * TO_RAD;
    let sin_lat = libm::sin(lat_r).clamp(-0.9999, 0.9999);
    let x       = ((lon + 180.0) / 360.0 * n)
        .floor()
        .clamp(0.0, n - 1.0) as u32;
    let y       = ((1.0
        - libm::log((1.0 + sin_lat) / (1.0 - sin_lat))
            / 2.0
            / std::f64::consts::PI)
        / 2.0
        * n)
        .floor()
        .clamp(0.0, n - 1.0) as u32;
    (x, y)
}

fn tile_bbox(tx: u32, ty: u32, zoom: u32) -> (f64, f64, f64, f64) {
    let n     = (1u64 << zoom) as f64;
    let west  = tx as f64 / n * 360.0 - 180.0;
    let east  = (tx + 1) as f64 / n * 360.0 - 180.0;
    let north = libm::atan(libm::sinh(
        std::f64::consts::PI * (1.0 - 2.0 * ty as f64 / n),
    )) / TO_RAD;
    let south = libm::atan(libm::sinh(
        std::f64::consts::PI * (1.0 - 2.0 * (ty + 1) as f64 / n),
    )) / TO_RAD;
    (west, south, east, north)
}

fn pixel_to_lonlat(
    col:  f64, row: f64,
    tx:   u32, ty:  u32,
    zoom: u32, ts:  f64,
) -> (f64, f64) {
    let (west, south, east, north) = tile_bbox(tx, ty, zoom);
    let lon = west  + (col / ts) * (east  - west);
    let lat = north - (row / ts) * (north - south);
    (lon, lat)
}

fn bilinear(elev: &[f32], size: usize, col: f64, row: f64) -> f32 {
    let r  = row.floor() as isize;
    let c  = col.floor() as isize;
    let dr = (row - r as f64) as f32;
    let dc = (col - c as f64) as f32;
    let s  = (size - 1) as isize;

    let clamp = |v: isize| v.clamp(0, s) as usize;
    let (r0, r1) = (clamp(r), clamp(r + 1));
    let (c0, c1) = (clamp(c), clamp(c + 1));

    elev[r0 * size + c0] * (1.0 - dr) * (1.0 - dc)
        + elev[r1 * size + c0] * dr * (1.0 - dc)
        + elev[r0 * size + c1] * (1.0 - dr) * dc
        + elev[r1 * size + c1] * dr * dc
}

fn haversine(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let dlat = (lat2 - lat1) * TO_RAD;
    let dlon = (lon2 - lon1) * TO_RAD;
    let a    = libm::sin(dlat / 2.0).powi(2)
             + libm::cos(lat1 * TO_RAD)
             * libm::cos(lat2 * TO_RAD)
             * libm::sin(dlon / 2.0).powi(2);
    2.0 * R * libm::asin(libm::sqrt(a.clamp(0.0, 1.0)))
}

// ── Terrarium decoder ─────────────────────────────────────────────────────────

#[wasm_bindgen]
pub fn decode_terrarium(rgba: &[u8]) -> Vec<f32> {
    rgba.chunks_exact(4)
        .map(|p| {
            p[0] as f32 * 256.0
                + p[1] as f32
                + p[2] as f32 / 256.0
                - 32768.0
        })
        .collect()
}

// ── Tile index ────────────────────────────────────────────────────────────────

struct TileIndex {
    offsets:   std::collections::HashMap<(u32, u32), usize>,
    tile_data: Vec<f32>,
    tile_size: usize,
    zoom:      u32,
}

impl TileIndex {
    fn new(
        tile_xys:  &[u32],
        tile_flat: &[f32],
        tile_size: usize,
        zoom:      u32,
    ) -> Self {
        let ppt     = tile_size * tile_size;
        let mut offsets = std::collections::HashMap::new();
        for (i, chunk) in tile_xys.chunks_exact(2).enumerate() {
            offsets.insert((chunk[0], chunk[1]), i * ppt);
        }
        Self {
            offsets,
            tile_data: tile_flat.to_vec(),
            tile_size,
            zoom,
        }
    }

    fn sample(&self, lon: f64, lat: f64) -> f64 {
        let n        = (1u64 << self.zoom) as f64;
        let (tx, ty) = lonlat_to_tile(lon, lat, n);
        let ts       = self.tile_size;

        if let Some(&off) = self.offsets.get(&(tx, ty)) {
            let slice      = &self.tile_data[off..off + ts * ts];
            let (col, row) = {
                let (west, south, east, north) = tile_bbox(tx, ty, self.zoom);
                let c = (lon - west)  / (east  - west)  * ts as f64;
                let r = (north - lat) / (north - south) * ts as f64;
                (c, r)
            };
            bilinear(slice, ts, col, row) as f64
        } else {
            f64::NAN
        }
    }
}

// ── Bresenham ─────────────────────────────────────────────────────────────────

fn bresenham(c0: i64, r0: i64, c1: i64, r1: i64) -> Vec<(i64, i64)> {
    let mut pts = Vec::new();
    let (mut x, mut y) = (c0, r0);
    let dx  =  (c1 - c0).abs();
    let dy  = -(r1 - r0).abs();
    let sx  = if c0 < c1 { 1i64 } else { -1 };
    let sy  = if r0 < r1 { 1i64 } else { -1 };
    let mut err = dx + dy;

    loop {
        pts.push((x, y));
        if x == c1 && y == r1 { break; }
        let e2 = 2 * err;
        if e2 >= dy { err += dy; x += sx; }
        if e2 <= dx { err += dx; y += sy; }
    }
    pts
}

fn global_pixel_to_lonlat(gc: i64, gr: i64, zoom: u32, ts: f64) -> (f64, f64) {
    let tx = (gc as f64 / ts).floor() as i64;
    let ty = (gr as f64 / ts).floor() as i64;

    if tx < 0 || ty < 0 { return (f64::NAN, f64::NAN); }

    // pixel centre (+0.5)
    let col = gc as f64 - tx as f64 * ts + 0.5;
    let row = gr as f64 - ty as f64 * ts + 0.5;

    pixel_to_lonlat(col, row, tx as u32, ty as u32, zoom, ts)
}

// ── Core dense sampler ────────────────────────────────────────────────────────

struct SampleResult {
    dist3d:  f64,
    dist2d:  f64,
    ascent:  f64,
    descent: f64,
    pdists:  Vec<f64>,
    pelevs:  Vec<f64>,
    plons:   Vec<f64>,  // ← lon for every sampled pixel
    plats:   Vec<f64>,  // ← lat for every sampled pixel
    max_e:   f64,
    min_e:   f64,
    valid:   usize,
}

fn dense_sample_3d(
    lons: &[f64],
    lats: &[f64],
    idx:  &TileIndex,
    zoom: u32,
    ts:   usize,
) -> SampleResult {
    let n    = (1u64 << zoom) as f64;
    let ts_f = ts as f64;

    // ── Waypoints → global pixels ─────────────────────────────────────────
    let wp_pixels: Vec<(i64, i64)> = lons.iter().zip(lats.iter())
        .map(|(&lon, &lat)| {
            let lat_r   = lat * TO_RAD;
            let sin_lat = libm::sin(lat_r).clamp(-0.9999, 0.9999);
            let gx = (lon + 180.0) / 360.0 * n * ts_f;
            let gy = (1.0
                - libm::log((1.0 + sin_lat) / (1.0 - sin_lat))
                    / 2.0
                    / std::f64::consts::PI)
                / 2.0
                * n
                * ts_f;
            (gx.floor() as i64, gy.floor() as i64)
        })
        .collect();

    // ── Build full pixel list (deduplicate segment junctions) ─────────────
    let mut all_pixels: Vec<(i64, i64)> = Vec::new();

    for seg in 0..lons.len().saturating_sub(1) {
        let (gx0, gy0) = wp_pixels[seg];
        let (gx1, gy1) = wp_pixels[seg + 1];
        let path = bresenham(gx0, gy0, gx1, gy1);

        if seg == 0 {
            all_pixels.extend_from_slice(&path);
        } else {
            // skip first pixel — duplicate of last pixel of previous segment
            if path.len() > 1 {
                all_pixels.extend_from_slice(&path[1..]);
            }
        }
    }

    // ── Walk pixels, accumulate stats ─────────────────────────────────────
    let mut dist3d  = 0.0f64;
    let mut dist2d  = 0.0f64;
    let mut ascent  = 0.0f64;
    let mut descent = 0.0f64;
    let mut max_e   = f64::NEG_INFINITY;
    let mut min_e   = f64::INFINITY;
    let mut pdists: Vec<f64> = Vec::new();
    let mut pelevs: Vec<f64> = Vec::new();
    let mut plons:  Vec<f64> = Vec::new();
    let mut plats:  Vec<f64> = Vec::new();
    let mut valid   = 0usize;
    let mut cum     = 0.0f64;

    let mut prev_lon  = f64::NAN;
    let mut prev_lat  = f64::NAN;
    let mut prev_elev = f64::NAN;

    for &(gc, gr) in &all_pixels {
        let (lon, lat) = global_pixel_to_lonlat(gc, gr, zoom, ts_f);
        if lon.is_nan() || lat.is_nan() { continue; }

        let elev = idx.sample(lon, lat);
        if elev.is_nan() { continue; }

        if elev > max_e { max_e = elev; }
        if elev < min_e { min_e = elev; }

        if prev_elev.is_nan() {
            // First valid point
            pdists.push(0.0);
            pelevs.push(elev);
            plons.push(lon);
            plats.push(lat);
            valid += 1;
        } else {
            let h      = haversine(prev_lat, prev_lon, lat, lon);
            let dz     = elev - prev_elev;
            let step3d = libm::sqrt(h * h + dz * dz);

            dist3d  += step3d;
            dist2d  += h;
            cum     += step3d;

            if dz > 0.0 { ascent  += dz; }
            else        { descent += dz.abs(); }

            pdists.push(cum);
            pelevs.push(elev);
            plons.push(lon);   // ← store actual lon
            plats.push(lat);   // ← store actual lat
            valid  += 1;
        }

        prev_lon  = lon;
        prev_lat  = lat;
        prev_elev = elev;
    }

    SampleResult {
        dist3d,
        dist2d,
        ascent,
        descent,
        pdists,
        pelevs,
        plons,
        plats,
        max_e: if max_e.is_finite() { max_e } else { 0.0 },
        min_e: if min_e.is_finite() { min_e } else { 0.0 },
        valid,
    }
}

// ── Public WASM exports ───────────────────────────────────────────────────────

#[wasm_bindgen]
pub fn calculate_all(
    lons:      &[f64],
    lats:      &[f64],
    tile_xys:  &[u32],
    tile_flat: &[f32],
    zoom:      u32,
    tile_size: u32,
) -> JsValue {
    let ts  = tile_size as usize;
    let idx = TileIndex::new(tile_xys, tile_flat, ts, zoom);
    let r   = dense_sample_3d(lons, lats, &idx, zoom, ts);

    serde_wasm_bindgen::to_value(&Combined {
        result: DistanceResult {
            distance_3d_m:    r.dist3d,
            distance_2d_m:    r.dist2d,
            slope_correction: if r.dist2d > 0.0 { r.dist3d / r.dist2d } else { 1.0 },
            ascent_m:         r.ascent,
            descent_m:        r.descent,
            max_elevation_m:  r.max_e,
            min_elevation_m:  r.min_e,
            point_count:      r.valid,
        },
        profile: ElevationProfile {
            distances_m:  r.pdists,
            elevations_m: r.pelevs,
            lons:         r.plons,
            lats:         r.plats,
        },
    })
    .unwrap()
}