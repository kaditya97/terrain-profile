import { useEffect, useRef, useCallback } from "react";
import { useTerrainStore } from "../store/terrain.store";
import type { WorkerRequest, WorkerResponse } from "../types";

export function useTerrainDistance() {
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef<Map<string, () => void>>(new Map());
  const store = useTerrainStore();

  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/terrain.worker.ts", import.meta.url),
      { type: "module" },
    );

    worker.onmessage = (evt: MessageEvent<WorkerResponse>) => {
      const { id, error, result, profile, zoom, tiles, timing } = evt.data;
      pendingRef.current.delete(id);

      if (error) {
        store.setError(error);
        return;
      }
      if (result && profile) {
        store.setResult(result, profile, zoom!, tiles!, timing!);
      }
    };

    workerRef.current = worker;
    return () => worker.terminate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const calculate = useCallback(
    (lons: number[], lats: number[]) => {
      if (!workerRef.current || lons.length < 2) return;

      store.setLoading(true);
      const id: string = crypto.randomUUID();

      const req: WorkerRequest = { id, lons, lats };
      workerRef.current.postMessage(req);
    },
    [store],
  );

  return { calculate };
}
