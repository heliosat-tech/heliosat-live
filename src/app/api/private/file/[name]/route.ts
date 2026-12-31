import { open, stat, type FileHandle } from "node:fs/promises";
import type { NextRequest } from "next/server";
import { GUARDED, privateFile, refusal, refuse } from "@/lib/private-gate";

const TYPES = { mp4: "video/mp4", webp: "image/webp", vtt: "text/vtt; charset=utf-8" }, STEP = 256 * 1024;

/** Part of a file, read as the browser takes it. */
function bytes(path: string, from: number, to: number) {
  let file: FileHandle | undefined, at = from;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      file ??= await open(path);
      const { bytesRead, buffer } = await file.read(new Uint8Array(Math.min(STEP, to - at + 1)), 0, null, at);
      at += bytesRead;
      if (bytesRead) controller.enqueue(buffer.subarray(0, bytesRead));
      if (at > to || !bytesRead) { await file.close(); controller.close(); }
    },
    // Whoever jumps to another part of the film leaves the last one halfway.
    async cancel() { await file?.close(); },
  }, { highWaterMark: 0 });
}

/** The film, its subtitles and its pictures. Players ask for a film in parts, and Safari does not play it otherwise. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const refused = refusal(request);
  if (refused) return refused;
  const { name } = await params, kind = /^[a-z\d-]+(?:\.[a-z]{2})?\.(mp4|webp|vtt)$/.exec(name)?.[1] as keyof typeof TYPES | undefined;
  const path = privateFile(name), size = kind && await stat(path).then(file => file.size, () => 0);
  if (!kind || !size) return refuse(404, "There is no such file.");
  const headers = { ...GUARDED, "Content-Type": TYPES[kind], "Accept-Ranges": "bytes" };
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "") ?? [];
  if (!first && !last) return new Response(bytes(path, 0, size - 1), { headers: { ...headers, "Content-Length": String(size) } });
  const from = first ? Number(first) : Math.max(0, size - Number(last)), to = first && last ? Math.min(Number(last), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  return new Response(bytes(path, from, to), { status: 206, headers: { ...headers, "Content-Length": String(to - from + 1), "Content-Range": `bytes ${from}-${to}/${size}` } });
}
