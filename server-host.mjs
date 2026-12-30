import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { pipeline } from "node:stream/promises";
import { youtubeMiddleware } from "./youtube.mjs";
const importVideo = youtubeMiddleware();
const root = resolve("dist");
const types = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".wasm": "application/wasm",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
};
const recent = [];
createServer(async (req, res) => {
  try {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");
    const path = new URL(req.url, "http://localhost").pathname;
    if (path === "/api/youtube") {
      const now = Date.now();
      while (recent.length && recent[0] < now - 3600000) recent.shift();
      if (recent.length >= 20)
        return res
          .writeHead(429, { "Content-Type": "application/json" })
          .end(
            JSON.stringify({
              error: "Import capacity reached. Try again later.",
            }),
          );
      if (
        req.method === "POST" &&
        req.headers["sec-fetch-site"] === "same-origin"
      )
        recent.push(now);
      return await importVideo(req, res);
    }
    if (!["GET", "HEAD"].includes(req.method)) return res.writeHead(405).end();
    const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
    if (!file.startsWith(root + sep)) return res.writeHead(404).end();
    const info = await stat(file);
    if (!info.isFile()) return res.writeHead(404).end();
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Content-Length": info.size,
      "Cache-Control": path.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
    if (req.method === "HEAD") return res.end();
    await pipeline(createReadStream(file), res);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
}).listen(Number(process.env.PORT || 8080), process.env.HOST || "0.0.0.0");
