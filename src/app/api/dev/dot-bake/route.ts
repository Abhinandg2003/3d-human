// Development only. Receives a model's dot bake from the browser and
// writes it to public/bakes/<model file>.dots.bin, the file visitors
// download instead of computing the bake themselves (see
// src/components/dotBakeFile.ts). In production this route answers 404.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_BYTES = 32 * 1024 * 1024;

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return new Response(null, { status: 404 });
  }

  // A plain file name in public/ -- no folders, nothing but a .glb.
  const name = new URL(request.url).searchParams.get("model") ?? "";
  if (!/^[\w .-]+\.glb$/.test(name) || name.includes("..")) {
    return Response.json({ error: "bad model name" }, { status: 400 });
  }

  const body = new Uint8Array(await request.arrayBuffer());
  const isBakeFile =
    body.length >= 12 &&
    body.length <= MAX_BYTES &&
    // "DOTB"
    body[0] === 0x44 &&
    body[1] === 0x4f &&
    body[2] === 0x54 &&
    body[3] === 0x42;
  if (!isBakeFile) {
    return Response.json({ error: "not a dot bake file" }, { status: 400 });
  }

  const dir = path.join(process.cwd(), "public", "bakes");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${name}.dots.bin`), body);
  return Response.json({ saved: `public/bakes/${name}.dots.bin`, bytes: body.length });
}
