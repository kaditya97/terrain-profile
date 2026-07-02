import { useTerrainStore } from "../store/terrain.store";
import {
  ArrowUp,
  ArrowDown,
  Maximize2,
  Minimize2,
  Route,
  Mountain,
  Activity,
  Clock,
} from "lucide-react";

export function ResultPanel() {
  const { result, loading, error, zoom, tileCount, timing } = useTerrainStore();

  if (!loading && !result && !error) return null;

  return (
    <div
      className="absolute bottom-6 left-4 z-10 w-72
                    bg-gray-900/95 backdrop-blur-md
                    border border-gray-700 rounded-2xl shadow-2xl
                    overflow-hidden"
    >
      {/* Header */}
      <div
        className="px-4 py-3 border-b border-gray-800
                      flex items-center gap-2"
      >
        <Mountain size={16} className="text-emerald-400" />
        <span className="text-sm font-semibold text-white">
          Terrain Analysis
        </span>
        {loading && (
          <span
            className="ml-auto flex items-center gap-1.5
                           text-xs text-emerald-400"
          >
            <Spinner />
            Calculating…
          </span>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 text-xs text-red-400 bg-red-500/10">
          ⚠ {error}
        </div>
      )}

      {result && (
        <div className="p-4 space-y-3">
          {/* Primary stats */}
          <div className="grid grid-cols-2 gap-2">
            <Stat
              icon={<Route size={14} className="text-blue-400" />}
              label="3D Distance"
              value={fmtDist(result.distance_3d_m)}
              highlight
            />
            <Stat
              icon={<Activity size={14} className="text-gray-400" />}
              label="2D Distance"
              value={fmtDist(result.distance_2d_m)}
            />
            <Stat
              icon={<ArrowUp size={14} className="text-emerald-400" />}
              label="Ascent"
              value={`${result.ascent_m.toFixed(0)} m`}
            />
            <Stat
              icon={<ArrowDown size={14} className="text-orange-400" />}
              label="Descent"
              value={`${result.descent_m.toFixed(0)} m`}
            />
            <Stat
              icon={<Maximize2 size={14} className="text-purple-400" />}
              label="Max Elev"
              value={`${result.max_elevation_m.toFixed(0)} m`}
            />
            <Stat
              icon={<Minimize2 size={14} className="text-pink-400" />}
              label="Min Elev"
              value={`${result.min_elevation_m.toFixed(0)} m`}
            />
          </div>

          {/* Slope correction badge */}
          <div
            className="flex items-center justify-between
                          px-3 py-2 rounded-xl bg-gray-800"
          >
            <span className="text-xs text-gray-400">Slope correction</span>
            <span className="text-xs font-mono font-semibold text-emerald-400">
              ×{result.slope_correction.toFixed(4)}
            </span>
          </div>

          {/* Meta */}
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span className="flex items-center gap-1">
              <Clock size={11} />
              {timing?.total_ms.toFixed(0)} ms
            </span>
            <span>
              {tileCount} tiles · zoom {zoom}
            </span>
            <span>{result.point_count} pts</span>
          </div>

          {/* Timing breakdown */}
          {timing && (
            <div className="space-y-1">
              <TimingBar
                label="Fetch"
                ms={timing.fetch_ms!}
                total={timing.total_ms!}
                color="bg-blue-500"
              />
              <TimingBar
                label="WASM"
                ms={timing.wasm_ms!}
                total={timing.total_ms!}
                color="bg-emerald-500"
              />
              <TimingBar
                label="Tile math"
                ms={timing.tile_math_ms!}
                total={timing.total_ms!}
                color="bg-purple-500"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Stat({
  icon,
  label,
  value,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex flex-col gap-0.5 px-3 py-2 rounded-xl
                     ${highlight ? "bg-blue-500/15 border border-blue-500/20" : "bg-gray-800"}`}
    >
      <div className="flex items-center gap-1 text-xs text-gray-400">
        {icon}
        {label}
      </div>
      <span
        className={`text-sm font-semibold font-mono
                        ${highlight ? "text-blue-300" : "text-white"}`}
      >
        {value}
      </span>
    </div>
  );
}

function TimingBar({
  label,
  ms,
  total,
  color,
}: {
  label: string;
  ms: number;
  total: number;
  color: string;
}) {
  const pct = Math.min(100, (ms / total) * 100);
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-16 text-gray-500 shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-gray-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${color}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-12 text-right font-mono text-gray-400">
        {ms.toFixed(1)}ms
      </span>
    </div>
  );
}

function Spinner() {
  return (
    <span
      className="inline-block w-3 h-3 border-2 border-emerald-400
                     border-t-transparent rounded-full animate-spin"
    />
  );
}

function fmtDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(3)} km` : `${m.toFixed(1)} m`;
}
