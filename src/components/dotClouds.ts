// Turns the placed dots (see dotBake.ts) into the arrays the dot clouds are
// drawn from, and works out how strongly every dot belongs to each
// highlight region. Pure number crunching on plain typed arrays, so it
// runs inside the same Web Worker as the bake (see dotBake.worker.ts) --
// on the main thread this used to freeze the page for 1-3 seconds.
//
// The results are exactly the ones the main thread used to compute: same
// formulas, same order of operations. Only the search for "nearest point
// of the region" is faster.

import { Vector3 } from "three";
import type { PlacedDots } from "./dotBake";

/** One body mesh, as plain arrays in its own geometry space. */
export interface CloudMeshInput {
  // 3 per vertex.
  positions: Float64Array;
  normals: Float64Array;
  // 4 per vertex, or null when the mesh isn't skinned.
  skinIndex: Float64Array | null;
  skinWeight: Float64Array | null;
  // The Blender material slot this mesh was exported with.
  regionName: string;
}

export interface CloudsJob {
  job: "clouds";
  // In the merged surface's order (see buildMergedSurface).
  meshes: CloudMeshInput[];
  // Every mesh's vertices in the shared reference space (3 per vertex),
  // and where each mesh's vertices start in it.
  referencePositions: Float32Array;
  vertOffsets: number[];
  placed: PlacedDots;
  // The highlight regions, each with how far (reference-space units) its
  // effect bleeds past the region's own faces.
  regions: { name: string; radius: number }[];
}

/** The dots pinned to one body mesh, all in that mesh's own geometry space. */
export interface DotCloudArrays {
  count: number;
  // Rest-pose position (3 per dot) and normal (3 per dot) on the skin.
  anchors: Float32Array;
  normals: Float32Array;
  // Up to 4 bones per dot (4 per dot), blended from the 3 vertices of the
  // triangle the dot sits on -- so it moves exactly with the skin there.
  skinIndex: Float32Array | null;
  skinWeight: Float32Array | null;
  // The 3 source vertices of each dot's triangle (3 per dot) and the
  // dot's barycentric weights on it (3 per dot), to carry any per-vertex
  // value (crevice darkening) over to the dots.
  corners: Uint32Array;
  bary: Float32Array;
  // How spread out each dot's neighbours are, in spacings (1 = regular) --
  // the dot's size is scaled by it.
  spread: Float32Array;
  // 0..1 per dot, for every highlight region that exists on the model:
  // 1 inside the region, easing to 0 at its blend radius.
  fields: Record<string, Float32Array>;
}

/**
 * The region's own vertices in a 3D grid of small cells, to find the one
 * nearest to any point quickly. Every cell also knows how many cells away
 * the nearest occupied one is, so a point with nothing in reach is turned
 * away at once, and a search starts on the first ring of cells that can
 * hold anything. Cells are then searched outward ring by ring, stopping
 * as soon as nothing further out can be closer -- the result is exactly
 * the nearest point.
 */
class SeedGrid {
  private cell: number;
  private rings: number;
  private origin: [number, number, number];
  private min: [number, number, number];
  private max: [number, number, number];
  private dims: [number, number, number];
  // Points of cell c are order[starts[c]] .. order[starts[c + 1] - 1].
  private starts: Uint32Array;
  private order: Uint32Array;
  // Per cell: how many cells away (in any direction, diagonals count as
  // one) the nearest cell holding a point is; rings + 1 = out of reach.
  private reach: Uint8Array;
  private points: Float32Array;
  private radius: number;

  constructor(points: Float32Array, radius: number) {
    this.points = points;
    this.radius = radius;
    const count = points.length / 3;
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        const value = points[i * 3 + k];
        if (value < min[k]) min[k] = value;
        if (value > max[k]) max[k] = value;
      }
    }
    this.min = min;
    this.max = max;

    // A quarter of the radius per cell, coarser if that would need an
    // unreasonable number of cells. The grid reaches one radius past the
    // points on every side, so any point that could be in range has a
    // cell of its own.
    let cell = radius / 4;
    let rings = 4;
    let dims: [number, number, number] = [1, 1, 1];
    for (;;) {
      rings = Math.min(250, Math.ceil(radius / cell));
      dims = [
        Math.floor((max[0] - min[0]) / cell) + 2 * rings + 2,
        Math.floor((max[1] - min[1]) / cell) + 2 * rings + 2,
        Math.floor((max[2] - min[2]) / cell) + 2 * rings + 2,
      ];
      if (dims[0] * dims[1] * dims[2] <= 4_000_000) break;
      cell *= 2;
    }
    this.cell = cell;
    this.rings = rings;
    this.dims = dims;
    const origin: [number, number, number] = [
      min[0] - rings * cell,
      min[1] - rings * cell,
      min[2] - rings * cell,
    ];
    this.origin = origin;

    const cells = dims[0] * dims[1] * dims[2];
    const cellOf = new Uint32Array(count);
    const starts = new Uint32Array(cells + 1);
    for (let i = 0; i < count; i++) {
      const c = this.cellAt(points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
      cellOf[i] = c;
      starts[c + 1]++;
    }
    for (let c = 0; c < cells; c++) starts[c + 1] += starts[c];
    const next = starts.slice(0, cells);
    const order = new Uint32Array(count);
    for (let i = 0; i < count; i++) order[next[cellOf[i]]++] = i;
    this.starts = starts;
    this.order = order;

    // Spread outward from the occupied cells, one ring per round.
    const reach = new Uint8Array(cells).fill(rings + 1);
    let frontier: number[] = [];
    for (let c = 0; c < cells; c++) {
      if (starts[c + 1] > starts[c]) {
        reach[c] = 0;
        frontier.push(c);
      }
    }
    const [nx, ny, nz] = dims;
    for (let ring = 1; ring <= rings && frontier.length > 0; ring++) {
      const grown: number[] = [];
      for (const c of frontier) {
        const cx = c % nx;
        const cy = Math.floor(c / nx) % ny;
        const cz = Math.floor(c / (nx * ny));
        for (let dz = -1; dz <= 1; dz++) {
          const gz = cz + dz;
          if (gz < 0 || gz >= nz) continue;
          for (let dy = -1; dy <= 1; dy++) {
            const gy = cy + dy;
            if (gy < 0 || gy >= ny) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const gx = cx + dx;
              if (gx < 0 || gx >= nx) continue;
              const neighbour = gx + nx * (gy + ny * gz);
              if (reach[neighbour] <= ring) continue;
              reach[neighbour] = ring;
              grown.push(neighbour);
            }
          }
        }
      }
      frontier = grown;
    }
    this.reach = reach;
  }

  private axisCell(value: number, axis: number): number {
    const index = Math.floor((value - this.origin[axis]) / this.cell);
    return index < 0 ? 0 : index >= this.dims[axis] ? this.dims[axis] - 1 : index;
  }

  private cellAt(x: number, y: number, z: number): number {
    return (
      this.axisCell(x, 0) +
      this.dims[0] * (this.axisCell(y, 1) + this.dims[1] * this.axisCell(z, 2))
    );
  }

  /** Squared distance to the nearest point within the radius, or Infinity. */
  nearestDistSq(x: number, y: number, z: number): number {
    const { min, max, radius, cell, dims, rings, points, starts, order } = this;
    // Further than the radius from the whole region: nothing to find.
    if (
      x < min[0] - radius || x > max[0] + radius ||
      y < min[1] - radius || y > max[1] + radius ||
      z < min[2] - radius || z > max[2] + radius
    ) {
      return Infinity;
    }
    const cx = this.axisCell(x, 0);
    const cy = this.axisCell(y, 1);
    const cz = this.axisCell(z, 2);
    // No occupied cell within reach: no point within the radius either.
    const first = this.reach[cx + dims[0] * (cy + dims[1] * cz)];
    if (first > rings) return Infinity;
    let best = Infinity;

    for (let ring = first; ring <= rings; ring++) {
      for (let dz = -ring; dz <= ring; dz++) {
        const gz = cz + dz;
        if (gz < 0 || gz >= dims[2]) continue;
        const zEdge = dz === -ring || dz === ring;
        for (let dy = -ring; dy <= ring; dy++) {
          const gy = cy + dy;
          if (gy < 0 || gy >= dims[1]) continue;
          // Only the cells ON this ring: all of them on its faces, just
          // the two ends of the row elsewhere.
          const step = zEdge || dy === -ring || dy === ring ? 1 : 2 * ring;
          for (let dx = -ring; dx <= ring; dx += step || 1) {
            const gx = cx + dx;
            if (gx < 0 || gx >= dims[0]) continue;
            const c = gx + dims[0] * (gy + dims[1] * gz);
            for (let s = starts[c]; s < starts[c + 1]; s++) {
              const i = order[s];
              const px = points[i * 3];
              const py = points[i * 3 + 1];
              const pz = points[i * 3 + 2];
              const ddx = px - x,
                ddy = py - y,
                ddz = pz - z;
              const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
              if (distSq < best) best = distSq;
            }
          }
        }
      }
      // Every point on a later ring is at least `ring` cells away.
      const far = ring * cell;
      if (best <= far * far) break;
    }

    return best <= radius * radius ? best : Infinity;
  }
}

// A region with no more points than this is searched with the buckets
// below -- for the small patches most organs are, that beats the grid.
const BUCKET_SEARCH_MAX_SEEDS = 2048;
const BUCKET_SIZE = 16;

/**
 * Same answer as SeedGrid.nearestDistSq, for a small region: its points
 * are split into buckets of neighbours, each with its bounding box. A
 * bucket whose box is already further than the best point found so far
 * is skipped whole; the rest are tried point by point.
 */
function bucketSearch(points: Float32Array, radius: number) {
  const count = points.length / 3;
  // Point numbers, reordered so each bucket is a run of them.
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) order[i] = i;
  const bucketStarts: number[] = [];
  const split = (start: number, end: number) => {
    if (end - start <= BUCKET_SIZE) {
      bucketStarts.push(start);
      return;
    }
    // Cut the widest side in half (by count).
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let n = start; n < end; n++) {
      for (let k = 0; k < 3; k++) {
        const value = points[order[n] * 3 + k];
        if (value < lo[k]) lo[k] = value;
        if (value > hi[k]) hi[k] = value;
      }
    }
    let axis = 0;
    if (hi[1] - lo[1] > hi[axis] - lo[axis]) axis = 1;
    if (hi[2] - lo[2] > hi[axis] - lo[axis]) axis = 2;
    const part = Array.from(order.subarray(start, end)).sort(
      (a, b) => points[a * 3 + axis] - points[b * 3 + axis],
    );
    order.set(part, start);
    const middle = start + ((end - start) >> 1);
    split(start, middle);
    split(middle, end);
  };
  split(0, count);
  bucketStarts.push(count);

  // The points in bucket order, and each bucket's box (6 numbers).
  const buckets = bucketStarts.length - 1;
  const sorted = new Float32Array(count * 3);
  for (let n = 0; n < count; n++) {
    sorted[n * 3] = points[order[n] * 3];
    sorted[n * 3 + 1] = points[order[n] * 3 + 1];
    sorted[n * 3 + 2] = points[order[n] * 3 + 2];
  }
  const boxes = new Float64Array(buckets * 6);
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let b = 0; b < buckets; b++) {
    for (let k = 0; k < 3; k++) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let n = bucketStarts[b]; n < bucketStarts[b + 1]; n++) {
        const value = sorted[n * 3 + k];
        if (value < lo) lo = value;
        if (value > hi) hi = value;
      }
      boxes[b * 6 + k] = lo;
      boxes[b * 6 + 3 + k] = hi;
      if (lo < min[k]) min[k] = lo;
      if (hi > max[k]) max[k] = hi;
    }
  }
  const radiusSq = radius * radius;

  return (x: number, y: number, z: number): number => {
    // Further than the radius from the whole region: nothing to find.
    if (
      x < min[0] - radius || x > max[0] + radius ||
      y < min[1] - radius || y > max[1] + radius ||
      z < min[2] - radius || z > max[2] + radius
    ) {
      return Infinity;
    }
    // Nothing further than the radius matters, so that is the first bar
    // a bucket's box has to beat.
    let best = Infinity;
    let bar = radiusSq;
    for (let b = 0; b < buckets; b++) {
      const o = b * 6;
      const gx = x < boxes[o] ? boxes[o] - x : x > boxes[o + 3] ? x - boxes[o + 3] : 0;
      const gy = y < boxes[o + 1] ? boxes[o + 1] - y : y > boxes[o + 4] ? y - boxes[o + 4] : 0;
      const gz = z < boxes[o + 2] ? boxes[o + 2] - z : z > boxes[o + 5] ? z - boxes[o + 5] : 0;
      // Clearly further than the bar (the margin covers rounding, so a
      // point that could tie or win is never skipped).
      if ((gx * gx + gy * gy + gz * gz) * 0.999999 > bar) continue;
      for (let n = bucketStarts[b]; n < bucketStarts[b + 1]; n++) {
        const ddx = sorted[n * 3] - x,
          ddy = sorted[n * 3 + 1] - y,
          ddz = sorted[n * 3 + 2] - z;
        const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
        if (distSq < best) {
          best = distSq;
          if (best < bar) bar = best;
        }
      }
    }
    return best <= radiusSq ? best : Infinity;
  };
}

/**
 * For each region that exists on the model, and for every vertex of the
 * WHOLE model (every mesh, not just the one wearing that material slot),
 * a 0..1 weight: 1 right at the region, smoothly easing down to 0 at
 * `radius` units away, 0 beyond that. Because it is worked out per vertex
 * from real distance, the effect bleeds smoothly across the seam between
 * two material slots.
 *
 * Returns, per region, one array per mesh (aligned to that mesh's own
 * vertex order) -- or null for a mesh the region doesn't reach at all
 * (every weight 0).
 */
function buildVertexFields(
  request: CloudsJob,
): Map<string, (Float32Array | null)[]> {
  const { meshes, referencePositions, vertOffsets, regions } = request;
  const meshPositions = meshes.map((mesh, meshIndex) => {
    const start = vertOffsets[meshIndex] * 3;
    return referencePositions.subarray(start, start + mesh.positions.length);
  });
  const result = new Map<string, (Float32Array | null)[]>();

  for (const { name, radius } of regions) {
    const seedChunks = meshPositions.filter(
      (_positions, meshIndex) => meshes[meshIndex].regionName === name,
    );
    const seedCount = seedChunks.reduce((n, c) => n + c.length / 3, 0);
    if (seedCount === 0) continue;

    const seedPositions = new Float32Array(seedCount * 3);
    let offset = 0;
    for (const chunk of seedChunks) {
      seedPositions.set(chunk, offset);
      offset += chunk.length;
    }
    let nearestDistSq: (x: number, y: number, z: number) => number;
    if (seedCount <= BUCKET_SEARCH_MAX_SEEDS) {
      nearestDistSq = bucketSearch(seedPositions, radius);
    } else {
      const grid = new SeedGrid(seedPositions, radius);
      nearestDistSq = (x, y, z) => grid.nearestDistSq(x, y, z);
    }

    result.set(
      name,
      meshPositions.map((positions) => {
        const vertCount = positions.length / 3;
        const weights = new Float32Array(vertCount);
        let reached = false;
        for (let i = 0; i < vertCount; i++) {
          const distSq = nearestDistSq(
            positions[i * 3],
            positions[i * 3 + 1],
            positions[i * 3 + 2],
          );
          if (distSq === Infinity) continue; // stays 0
          const t = Math.min(1, Math.sqrt(distSq) / radius);
          weights[i] = 1 - t * t * (3 - 2 * t); // smoothstep falloff
          reached = true;
        }
        return reached ? weights : null;
      }),
    );
  }

  return result;
}

/** Carries one per-vertex value over to every dot (barycentric blend). */
export function interpolateToDots(
  values: Float32Array,
  data: { count: number; corners: Uint32Array; bary: Float32Array },
): Float32Array {
  const result = new Float32Array(data.count);
  for (let d = 0; d < data.count; d++) {
    result[d] =
      values[data.corners[d * 3]] * data.bary[d * 3] +
      values[data.corners[d * 3 + 1]] * data.bary[d * 3 + 1] +
      values[data.corners[d * 3 + 2]] * data.bary[d * 3 + 2];
  }
  return result;
}

function buildCloud(
  source: CloudMeshInput,
  corners: Uint32Array,
  bary: Float32Array,
  spread: Float32Array,
): DotCloudArrays {
  const count = bary.length / 3;
  const { positions, normals: sourceNormals } = source;
  const sourceSkinIndex = source.skinIndex;
  const sourceSkinWeight = source.skinWeight;

  const anchors = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const skinIndex =
    sourceSkinIndex && sourceSkinWeight ? new Float32Array(count * 4) : null;
  const skinWeight =
    sourceSkinIndex && sourceSkinWeight ? new Float32Array(count * 4) : null;
  const n = new Vector3();
  // Up to 3 vertices x 4 bones each.
  const bones = new Float32Array(12);
  const weights = new Float32Array(12);

  for (let d = 0; d < count; d++) {
    let px = 0,
      py = 0,
      pz = 0;
    n.set(0, 0, 0);
    let influences = 0;
    for (let k = 0; k < 3; k++) {
      const vertex = corners[d * 3 + k];
      const b = bary[d * 3 + k];
      px += positions[vertex * 3] * b;
      py += positions[vertex * 3 + 1] * b;
      pz += positions[vertex * 3 + 2] * b;
      n.x += sourceNormals[vertex * 3] * b;
      n.y += sourceNormals[vertex * 3 + 1] * b;
      n.z += sourceNormals[vertex * 3 + 2] * b;

      if (!sourceSkinIndex || !sourceSkinWeight) continue;
      for (let j = 0; j < 4; j++) {
        const weight = sourceSkinWeight[vertex * 4 + j] * b;
        if (weight <= 0) continue;
        const bone = sourceSkinIndex[vertex * 4 + j];
        let slot = 0;
        while (slot < influences && bones[slot] !== bone) slot++;
        if (slot === influences) {
          bones[slot] = bone;
          weights[slot] = 0;
          influences++;
        }
        weights[slot] += weight;
      }
    }
    anchors[d * 3] = px;
    anchors[d * 3 + 1] = py;
    anchors[d * 3 + 2] = pz;
    n.normalize();
    n.toArray(normals, d * 3);

    if (skinIndex && skinWeight) {
      // Keep the 4 strongest bones, renormalized to sum to 1.
      let total = 0;
      for (let j = 0; j < 4; j++) {
        let best = -1;
        for (let s = 0; s < influences; s++) {
          if (weights[s] > 0 && (best < 0 || weights[s] > weights[best]))
            best = s;
        }
        if (best < 0) break;
        skinIndex[d * 4 + j] = bones[best];
        skinWeight[d * 4 + j] = weights[best];
        total += weights[best];
        weights[best] = 0;
      }
      if (total > 0) {
        for (let j = 0; j < 4; j++) skinWeight[d * 4 + j] /= total;
      }
    }
  }

  return {
    count,
    anchors,
    normals,
    skinIndex,
    skinWeight,
    corners,
    bary,
    spread,
    fields: {},
  };
}

/** One dot cloud per body mesh (in the meshes' order), fields included. */
export function buildDotClouds(request: CloudsJob): DotCloudArrays[] {
  const { meshes, placed } = request;

  // Split the placed dots back out per body mesh.
  const counts = meshes.map(() => 0);
  for (let i = 0; i < placed.meshIndex.length; i++)
    counts[placed.meshIndex[i]]++;
  const corners = counts.map((count) => new Uint32Array(count * 3));
  const barys = counts.map((count) => new Float32Array(count * 3));
  const spreads = counts.map((count) => new Float32Array(count));
  const filled = counts.map(() => 0);
  for (let i = 0; i < placed.meshIndex.length; i++) {
    const meshIndex = placed.meshIndex[i];
    const d = filled[meshIndex]++;
    for (let k = 0; k < 3; k++) {
      corners[meshIndex][d * 3 + k] = placed.corners[i * 3 + k];
      barys[meshIndex][d * 3 + k] = placed.bary[i * 3 + k];
    }
    spreads[meshIndex][d] = placed.spread[i];
  }

  const clouds = meshes.map((mesh, meshIndex) =>
    buildCloud(mesh, corners[meshIndex], barys[meshIndex], spreads[meshIndex]),
  );

  // Carry the per-vertex highlight fields over to the dots. A mesh a
  // region doesn't reach gets all zeros -- one array, shared between all
  // such regions (the fields are only ever read).
  const noField = clouds.map((cloud) => new Float32Array(cloud.count));
  for (const [region, perMesh] of buildVertexFields(request)) {
    clouds.forEach((cloud, meshIndex) => {
      if (cloud.count === 0) return;
      const weights = perMesh[meshIndex];
      cloud.fields[region] = weights
        ? interpolateToDots(weights, cloud)
        : noField[meshIndex];
    });
  }
  return clouds;
}
