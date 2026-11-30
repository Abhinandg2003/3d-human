// Every job the dot worker can run (see dotBake.worker.ts), in one place
// so the worker and the main-thread fallback (see dotBakeRunner.ts) run
// exactly the same code.

import { runDotBakeJob, type DotBakeJob, type PlacedDots } from "./dotBake";
import {
  buildDotClouds,
  type CloudsJob,
  type DotCloudArrays,
} from "./dotClouds";

export type DotJob = DotBakeJob | CloudsJob;
export type DotJobResult = PlacedDots | Float32Array | DotCloudArrays[];

export function runDotJob(request: DotJob): DotJobResult {
  return request.job === "clouds"
    ? buildDotClouds(request)
    : runDotBakeJob(request);
}

/** The result's buffers, to hand back from the worker without copying. */
export function dotJobTransfer(result: DotJobResult): Transferable[] {
  if (result instanceof Float32Array) return [result.buffer];
  if (!Array.isArray(result)) {
    return [
      result.meshIndex.buffer,
      result.corners.buffer,
      result.bary.buffer,
      result.spread.buffer,
    ];
  }
  // A set: several regions can share one (all zero) field array.
  const buffers = new Set<Transferable>();
  for (const cloud of result) {
    buffers.add(cloud.anchors.buffer);
    buffers.add(cloud.normals.buffer);
    buffers.add(cloud.corners.buffer);
    buffers.add(cloud.bary.buffer);
    buffers.add(cloud.spread.buffer);
    if (cloud.skinIndex) buffers.add(cloud.skinIndex.buffer);
    if (cloud.skinWeight) buffers.add(cloud.skinWeight.buffer);
    for (const field of Object.values(cloud.fields)) buffers.add(field.buffer);
  }
  return [...buffers];
}
