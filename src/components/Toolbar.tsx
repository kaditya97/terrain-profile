import { MousePointer2, Ruler, Trash2, Download } from "lucide-react";
import { useTerrainStore } from "../store/terrain.store";
import { useTerrainDistance } from "../hooks/useTerrainDistance";

export function Toolbar() {
  const { mode, waypoints, result, setMode, clearAll } = useTerrainStore();
  const { calculate } = useTerrainDistance();

  function handleToggleDraw() {
    if (mode === "drawing") {
      if (waypoints.length >= 2) {
        setMode("done");
        calculate(
          waypoints.map((p) => p.lon),
          waypoints.map((p) => p.lat),
        );
      }
    } else {
      clearAll();
      setMode("drawing");
    }
  }

  function handleExport() {
    if (!result || !waypoints.length) return;
    const geojson = {
      type: "Feature",
      properties: { ...result },
      geometry: {
        type: "LineString",
        coordinates: waypoints.map((p) => [p.lon, p.lat]),
      },
    };
    const blob = new Blob([JSON.stringify(geojson, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "terrain-line.geojson";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="absolute top-4 left-1/2 -translate-x-1/2 z-10
                    flex items-center gap-1 px-2 py-2
                    bg-gray-900/90 backdrop-blur-md
                    border border-gray-700 rounded-2xl shadow-xl"
    >
      {/* Pan mode */}
      <ToolBtn
        icon={<MousePointer2 size={16} />}
        label="Pan"
        active={mode === "idle" || mode === "done"}
        onClick={() => mode !== "done" && setMode("idle")}
      />

      {/* Draw / Finish */}
      <ToolBtn
        icon={<Ruler size={16} />}
        label={mode === "drawing" ? "Finish" : "Draw Line"}
        active={mode === "drawing"}
        highlight={mode === "drawing"}
        onClick={handleToggleDraw}
      />

      <div className="w-px h-6 bg-gray-700 mx-1" />

      {/* Export */}
      <ToolBtn
        icon={<Download size={16} />}
        label="Export"
        disabled={!result}
        onClick={handleExport}
      />

      {/* Clear */}
      <ToolBtn
        icon={<Trash2 size={16} />}
        label="Clear"
        disabled={mode === "idle" && !waypoints.length}
        danger
        onClick={clearAll}
      />
    </div>
  );
}

interface ToolBtnProps {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  highlight?: boolean;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ToolBtn({
  icon,
  label,
  active,
  highlight,
  danger,
  disabled,
  onClick,
}: ToolBtnProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={[
        "flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl",
        "text-xs font-medium transition-all duration-150 select-none",
        "disabled:opacity-30 disabled:cursor-not-allowed",
        highlight
          ? "bg-emerald-500 text-white shadow-lg shadow-emerald-500/30"
          : danger
            ? "text-red-400 hover:bg-red-500/10"
            : active
              ? "bg-gray-700 text-white"
              : "text-gray-400 hover:bg-gray-800 hover:text-white",
      ].join(" ")}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
