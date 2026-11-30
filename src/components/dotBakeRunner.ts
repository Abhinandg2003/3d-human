// Starts dot jobs (see dotJobs.ts) in Web Workers.
//
// Kept apart from the job code on purpose: the worker file imports the
// jobs, so if those files also contained the `new Worker(...)` call, the
// bundler would build the worker into the worker into the worker...
// which hangs production builds ("Creating an optimized production build"
// never finishes).

import type {
  BakeSurface,
  DotPlacementParams,
  OcclusionParams,
  PlacedDots,
} from "./dotBake";
import type { CloudsJob, DotCloudArrays } from "./dotClouds";
import { runDotJob, type DotJob, type DotJobResult } from "./dotJobs";

/** A running job: its result, and a way to stop it early. */
export interface DotBakeTask<T> {
  result: Promise<T>;
  cancel: () => void;
}

function startWorker(): Worker {
  return new Worker(new URL("./dotBake.worker.ts", import.meta.url), { type: "module" });
}

// One worker started ahead of time, so the first job doesn't wait for a
// worker to boot (about a second) -- every page load runs at least one.
let warmWorker: Worker | null = null;

/** Starts a worker now, to be used by the next job. */
export function warmUpDotWorker(): void {
  if (warmWorker || typeof Worker === "undefined") return;
  try {
    warmWorker = startWorker();
  } catch {
    /* no workers here -- jobs fall back to the main thread */
  }
}

/**
 * Runs one job in its own Web Worker (so several jobs run in parallel,
 * and the page never stalls). Falls back to running on the main thread
 * if workers aren't available.
 */
export function runDotBake(request: { job: "dots"; surface: BakeSurface; params: DotPlacementParams }): DotBakeTask<PlacedDots>;
export function runDotBake(request: { job: "occlusion"; surface: BakeSurface; params: OcclusionParams }): DotBakeTask<Float32Array>;
export function runDotBake(request: CloudsJob): DotBakeTask<DotCloudArrays[]>;
export function runDotBake(request: DotJob): DotBakeTask<DotJobResult> {
  let worker: Worker | null = null;
  let cancelled = false;
  const runHere = () =>
    new Promise<DotJobResult>((resolve, reject) => {
      // Let the current frame finish first.
      setTimeout(() => {
        if (cancelled) return;
        try {
          resolve(runDotJob(request));
        } catch (error) {
          reject(error);
        }
      }, 0);
    });

  const result = new Promise<DotJobResult>((resolve, reject) => {
    try {
      worker = warmWorker ?? startWorker();
      warmWorker = null;
    } catch {
      runHere().then(resolve, reject);
      return;
    }
    const posted = performance.now();
    worker.onmessage = (event: MessageEvent<{ result?: DotJobResult; error?: string; ms?: number }>) => {
      worker?.terminate();
      worker = null;
      // Shows up in the browser's Performance panel.
      performance.mark(
        `dot job ${request.job}: ${Math.round(event.data.ms ?? 0)} ms of work, ${Math.round(performance.now() - posted)} ms in all`,
      );
      if (event.data.result) resolve(event.data.result);
      else reject(new Error(event.data.error ?? "dot job failed"));
    };
    worker.onerror = () => {
      // The worker couldn't load or crashed -- do it here instead.
      worker?.terminate();
      worker = null;
      runHere().then(resolve, reject);
    };
    worker.postMessage(request);
  });

  return {
    result,
    cancel: () => {
      cancelled = true;
      worker?.terminate();
      worker = null;
    },
  };
}
