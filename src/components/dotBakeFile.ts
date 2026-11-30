// The dot bake (placed dots + crevice darkening) as a file shipped with
// the site: /bakes/<model file>.dots.bin. A first-time visitor downloads
// it instead of computing the bake (6-10 seconds on a desktop, far longer
// on a phone), so the dots appear as soon as the model has loaded.
//
// The file is only used when its key -- the same fingerprint of the
// model's geometry and every placement/darkening knob the browser cache
// uses (see dotBakeKey) -- matches exactly. A missing or out-of-date file
// just means the browser computes the bake itself, as before.
//
// Keeping the files up to date needs no manual step: while running
// `next dev`, opening the page with a model whose file is missing or out
// of date writes a fresh one into public/bakes (see
// src/app/api/dev/dot-bake/route.ts). Commit those files with the change
// that made them stale (a new GLB, or a different DOT_* / AO_RAY_* knob).
//
// Layout: "DOTB", version (1 byte + 3 unused), header length (uint32),
// header (JSON: key and counts), then the arrays, gzip-compressed. The
// arrays are stored exactly (lossless), only rearranged so they compress
// better.

import type { PlacedDots } from "./dotBake";
import type { SavedDotBake } from "./dotBakeCache";

const MAGIC = [0x44, 0x4f, 0x54, 0x42]; // "DOTB"
const VERSION = 1;

interface Header {
  key: string;
  dots: number;
  verts: number;
}

function bakeFileUrl(model: string): string {
  return encodeURI(`/bakes${model}.dots.bin`);
}

// Groups byte 0 of every item, then byte 1, ... -- neighbouring values
// share their high bytes, which gzip then squeezes much better.
function shuffle(bytes: Uint8Array, itemSize: number): Uint8Array {
  const count = bytes.length / itemSize;
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < itemSize; k++) out[k * count + i] = bytes[i * itemSize + k];
  }
  return out;
}

function unshuffle(bytes: Uint8Array, itemSize: number): Uint8Array {
  const count = bytes.length / itemSize;
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = bytes[k * count + i];
  }
  return out;
}

function bytesOf(view: ArrayBufferView): Uint8Array {
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

async function pipe(bytes: Uint8Array, through: GenericTransformStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** The bake as the bytes of a .dots.bin file. */
async function encodeBakeFile(bake: SavedDotBake): Promise<Uint8Array> {
  const { dots, occlusion } = bake;
  const count = dots.meshIndex.length;
  // Each triangle as its first corner, and the other two relative to it
  // (small numbers), each list on its own.
  const corners = new Uint32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = dots.corners[i * 3];
    corners[i] = a;
    corners[count + i] = dots.corners[i * 3 + 1] - a;
    corners[2 * count + i] = dots.corners[i * 3 + 2] - a;
  }
  const parts = [
    shuffle(bytesOf(dots.meshIndex), 2),
    shuffle(bytesOf(corners), 4),
    shuffle(bytesOf(dots.bary), 4),
    shuffle(bytesOf(dots.spread), 4),
    shuffle(bytesOf(occlusion), 4),
  ];
  const payload = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    payload.set(part, offset);
    offset += part.length;
  }
  const packed = await pipe(payload, new CompressionStream("gzip"));

  const header: Header = { key: bake.key, dots: count, verts: occlusion.length };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const file = new Uint8Array(12 + headerBytes.length + packed.length);
  file.set(MAGIC, 0);
  file[4] = VERSION;
  new DataView(file.buffer).setUint32(8, headerBytes.length, true);
  file.set(headerBytes, 12);
  file.set(packed, 12 + headerBytes.length);
  return file;
}

/** The bake inside a .dots.bin file, or null unless its key is `key`. */
async function decodeBakeFile(file: Uint8Array, key: string): Promise<{ dots: PlacedDots; occlusion: Float32Array } | null> {
  if (file.length < 12 || MAGIC.some((byte, i) => file[i] !== byte) || file[4] !== VERSION) return null;
  const headerLength = new DataView(file.buffer, file.byteOffset, file.byteLength).getUint32(8, true);
  if (12 + headerLength > file.length) return null;
  const header = JSON.parse(new TextDecoder().decode(file.subarray(12, 12 + headerLength))) as Header;
  if (header.key !== key) return null;

  const payload = await pipe(file.subarray(12 + headerLength), new DecompressionStream("gzip"));
  const { dots: count, verts } = header;
  // Per dot: mesh (2 bytes) + corners (12) + bary (12) + spread (4).
  if (payload.length !== count * 30 + verts * 4) return null;
  let offset = 0;
  // A fresh, correctly aligned copy of the next `length` bytes.
  const take = (length: number, itemSize: number) => {
    const bytes = unshuffle(payload.subarray(offset, offset + length), itemSize);
    offset += length;
    return bytes.buffer as ArrayBuffer;
  };
  const meshIndex = new Uint16Array(take(count * 2, 2));
  const packedCorners = new Uint32Array(take(count * 12, 4));
  const bary = new Float32Array(take(count * 12, 4));
  const spread = new Float32Array(take(count * 4, 4));
  const occlusion = new Float32Array(take(verts * 4, 4));
  const corners = new Uint32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = packedCorners[i];
    corners[i * 3] = a;
    corners[i * 3 + 1] = packedCorners[count + i] + a;
    corners[i * 3 + 2] = packedCorners[2 * count + i] + a;
  }
  return { dots: { meshIndex, corners, bary, spread }, occlusion };
}

// Downloads in flight or finished, per model -- so the file can be
// requested early (while the model itself is still downloading) and
// picked up later.
const downloads = new Map<string, Promise<Uint8Array | null>>();

/** Starts downloading a model's bake file, if it hasn't been already. */
export function preloadDotBakeFile(model: string): Promise<Uint8Array | null> {
  let download = downloads.get(model);
  if (!download) {
    download = fetch(bakeFileUrl(model))
      .then(async (response) => (response.ok ? new Uint8Array(await response.arrayBuffer()) : null))
      .catch(() => null);
    downloads.set(model, download);
  }
  return download;
}

/** The shipped bake for this model, or null if there is none for `key`. */
export async function loadDotBakeFile(model: string, key: string): Promise<{ dots: PlacedDots; occlusion: Float32Array } | null> {
  try {
    if (typeof DecompressionStream === "undefined") return null;
    const file = await preloadDotBakeFile(model);
    // Read once; a later ask (e.g. after a hot reload) downloads it again.
    downloads.delete(model);
    return file ? await decodeBakeFile(file, key) : null;
  } catch {
    return null;
  }
}

/**
 * Development only: writes this bake to public/bakes as the model's
 * shipped file. Does nothing (the route answers 404) in production.
 */
export async function saveDotBakeFile(model: string, bake: SavedDotBake): Promise<void> {
  try {
    if (typeof CompressionStream === "undefined") return;
    const name = model.replace(/^\//, "");
    const file = await encodeBakeFile(bake);
    // Never ship a file that doesn't read back exactly.
    const check = await decodeBakeFile(file, bake.key);
    const same = (a: ArrayLike<number>, b: ArrayLike<number>) => {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    };
    if (
      !check ||
      !same(check.dots.meshIndex, bake.dots.meshIndex) ||
      !same(check.dots.corners, bake.dots.corners) ||
      !same(check.dots.bary, bake.dots.bary) ||
      !same(check.dots.spread, bake.dots.spread) ||
      !same(check.occlusion, bake.occlusion)
    ) {
      console.warn(`dot bake file for ${model} did not read back exactly -- not saved`);
      return;
    }
    const response = await fetch(`/api/dev/dot-bake?model=${encodeURIComponent(name)}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file as BodyInit,
    });
    if (response.ok) {
      console.info(`Saved public/bakes/${name}.dots.bin (${Math.round(file.length / 1024)} KB) -- commit it.`);
    }
  } catch {
    /* not saved -- the browser just keeps computing the bake itself */
  }
}
