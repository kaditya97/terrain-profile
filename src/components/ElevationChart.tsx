import { useCallback, useMemo } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  CartesianGrid,
} from "recharts";
import { useTerrainStore } from "../store/terrain.store";

// ── Custom tooltip ────────────────────────────────────────────────────────────

const CustomTooltip = ({ active, payload }: any) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div
      className="bg-gray-900 border border-gray-700 rounded-xl
                    px-3 py-2 text-xs font-mono shadow-xl pointer-events-none"
    >
      <div className="text-gray-400 mb-0.5">{d.km.toFixed(3)} km</div>
      <div className="text-emerald-400 font-semibold text-sm">
        {d.elev?.toFixed(1)} m
      </div>
    </div>
  );
};

// ── Hover dot rendered only at hovered index ──────────────────────────────────

const HoverDot = (props: any) => {
  const { cx, cy, index, activeIndex } = props;
  if (index !== activeIndex || cx == null || cy == null) return null;
  return (
    <g>
      <circle cx={cx} cy={cy} r={10} fill="#f59e0b" fillOpacity={0.2} />
      <circle
        cx={cx}
        cy={cy}
        r={5}
        fill="#f59e0b"
        stroke="#fff"
        strokeWidth={2}
      />
    </g>
  );
};

// ── Component ─────────────────────────────────────────────────────────────────

export function ElevationChart() {
  const { profile, hoveredIdx, setHoveredIdx } = useTerrainStore();

  // Build chart data — keep original array index so we can map back
  const data = useMemo(() => {
    if (!profile) return [];
    return profile.distances_m
      .map((d, i) => ({
        km: parseFloat((d / 1000).toFixed(4)),
        elev: isNaN(profile.elevations_m[i]!)
          ? null
          : parseFloat(profile.elevations_m[i]!.toFixed(2)),
        origIndex: i, // ← index into profile arrays
      }))
      .filter((d) => d.elev !== null);
  }, [profile]);

  const elevs = useMemo(() => data.map((d) => d.elev!), [data]);
  const minE = elevs.length ? Math.min(...elevs) : 0;
  const maxE = elevs.length ? Math.max(...elevs) : 100;
  const pad = Math.max((maxE - minE) * 0.15, 5);
  const domain: [number, number] = [
    Math.floor(minE - pad),
    Math.ceil(maxE + pad),
  ];

  // Active chart data index for the hovered profile index
  const activeChartIdx = useMemo(() => {
    if (hoveredIdx === null) return null;
    const found = data.findIndex((d) => d.origIndex === hoveredIdx);
    return found >= 0 ? found : null;
  }, [hoveredIdx, data]);

  const hoveredKm = useMemo(() => {
    if (hoveredIdx === null || !profile) return null;
    return (profile.distances_m[hoveredIdx] ?? 0) / 1000;
  }, [hoveredIdx, profile]);

  // Chart mouse → nearest origIndex → store
  const handleMouseMove = useCallback(
    (e: any) => {
      if (!e?.activePayload?.[0]) return;
      const chartItem = e.activePayload[0].payload;
      // chartItem.origIndex is the profile array index
      setHoveredIdx(chartItem.origIndex ?? null);
    },
    [setHoveredIdx],
  );

  const handleMouseLeave = useCallback(() => {
    setHoveredIdx(null);
  }, [setHoveredIdx]);

  if (!profile || data.length === 0) return null;

  return (
    <div
      className="absolute bottom-6 left-[19rem] right-4 z-10
                 bg-gray-900/95 backdrop-blur-md
                 border border-gray-700 rounded-2xl shadow-2xl
                 px-4 pt-3 pb-2"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs font-semibold text-gray-300 tracking-wide">
          Elevation Profile
        </span>
        <div className="flex items-center gap-4 text-xs font-mono">
          {hoveredIdx !== null && profile ? (
            <span className="text-amber-400">
              {(profile.distances_m[hoveredIdx]! / 1000).toFixed(3)} km
              {" · "}
              {profile.elevations_m[hoveredIdx]!.toFixed(1)} m
            </span>
          ) : (
            <span className="text-gray-500">
              Δ {(maxE - minE).toFixed(0)} m elevation
            </span>
          )}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={130}>
        <AreaChart
          data={data}
          margin={{ top: 6, right: 4, bottom: 0, left: 0 }}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        >
          <defs>
            <linearGradient id="elevGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
            </linearGradient>
          </defs>

          <CartesianGrid
            strokeDasharray="3 3"
            stroke="#1f2937"
            vertical={false}
          />

          <XAxis
            dataKey="km"
            type="number"
            domain={["dataMin", "dataMax"]}
            tickFormatter={(v) => `${Number(v).toFixed(1)}km`}
            tick={{ fontSize: 10, fill: "#6b7280" }}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            domain={domain}
            tickFormatter={(v) => `${v}m`}
            tick={{ fontSize: 10, fill: "#6b7280" }}
            tickLine={false}
            axisLine={false}
            width={46}
          />

          <Tooltip
            content={<CustomTooltip />}
            cursor={{
              stroke: "#f59e0b",
              strokeWidth: 1,
              strokeDasharray: "4 3",
            }}
          />

          {/* Reference line at hovered km */}
          {hoveredKm !== null && (
            <ReferenceLine
              x={hoveredKm}
              stroke="#f59e0b"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
          )}

          <Area
            type="monotone"
            dataKey="elev"
            stroke="#10b981"
            strokeWidth={2}
            fill="url(#elevGrad)"
            isAnimationActive={false}
            activeDot={false}
            dot={(dotProps: any) => (
              <HoverDot {...dotProps} activeIndex={activeChartIdx} />
            )}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
