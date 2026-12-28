// Serves the page that draws the video and everything it reads. Only for this computer.
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};
/** `folders` says where each first part of an address lives, and `post` takes the finished frames. */
export function serve(folders, post) {
  const server = createServer((ask, answer) => {
    const path = decodeURIComponent(new URL(ask.url, "http://x").pathname);
    if (ask.method === "POST") {
      const parts = [];
      ask.on("data", d => parts.push(d));
      ask.on("end", async () => {
        await post?.(path, Buffer.concat(parts));
        answer.writeHead(204).end();
      });
      return;
    }
    const [, first, ...rest] = path.split("/"),
      folder = folders[first],
      file = folder && normalize(join(folder, ...rest));
    try {
      if (!file?.startsWith(normalize(folder))) throw new Error("outside");
      const size = statSync(file).size;
      answer.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "content-length": size,
        "cache-control": "no-store",
      });
      createReadStream(file).pipe(answer);
    } catch {
      answer.writeHead(404).end();
    }
  });
  return new Promise(done =>
    server.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })),
  );
}
