import { Toaster } from "react-hot-toast";
import { MapView } from "./components/Map";
import { Toolbar } from "./components/Toolbar";
import { ResultPanel } from "./components/ResultPanel";
import { ElevationChart } from "./components/ElevationChart";

export default function App() {
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-gray-950">
      <MapView />
      <Toolbar />
      <ResultPanel />
      <ElevationChart />
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: "#1f2937",
            color: "#f9fafb",
            border: "1px solid #374151",
            borderRadius: 12,
            fontSize: 13,
          },
        }}
      />
    </div>
  );
}
