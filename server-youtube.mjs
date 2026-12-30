import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { ensureImporter } from "./importer.mjs";
import { youtubeId } from "../src/youtube.mjs";

const limit = 2 * 1024 ** 3;
const source =
  "bv[protocol=https][ext=mp4][vcodec^=avc1][height<=1080]+ba[protocol=https][ext=m4a]/b[ext=mp4][height<=1080][vcodec^=avc1]";
class ImportError extends Error {}
function reason(log) {
  if (
    /private video|members.only|sign in|not a bot|age.restricted|login required/i.test(
      log,
    )
  )
    return "YouTube requires sign-in or verification. Orbit can only import accessible videos without logging in.";
  if (/too large|filesize|larger than|max.file/i.test(log))
    return "The source exceeds the 2 GB import limit.";
  if (/unavailable|removed|copyright|not available in your country/i.test(log))
    return "YouTube reports this video or a compatible stream is unavailable.";
  if (/timeout|timed out|network|unable to download/i.test(log))
    return "YouTube did not respond. Check your connection and retry.";
  return "YouTube could not provide an editable copy. Use a public recording under four hours with a compatible MP4 stream.";
}
export async function retrieve(id, dir, signal) {
  let exe, ffmpeg;
  try {
    exe = await ensureImporter(signal);
    ffmpeg = (await import("@ffmpeg-installer/ffmpeg")).default.path;
  } catch {
    throw new ImportError(
      "Could not prepare the importer. Check GitHub connectivity and the Orbit installation.",
    );
  }
  const url = "https://www.youtube.com/watch?v=" + id;
  const args = [
    "--ignore-config",
    "--no-playlist",
    "--no-cache-dir",
    "--no-plugin-dirs",
    "--no-progress",
    "--no-simulate",
    "--no-warnings",
    "--js-runtimes",
    "node:" + process.execPath,
    "--ffmpeg-location",
    ffmpeg,
    "--socket-timeout",
    "20",
    "--retries",
    "2",
    "--fragment-retries",
    "2",
    "--abort-on-unavailable-fragments",
    "--max-filesize",
    String(limit),
    "--match-filters",
    "!is_live & duration > 0 & duration <= 14400",
    "-f",
    source,
    "--merge-output-format",
    "mp4",
    "--print",
    "after_move:%(title)j",
    "-o",
    "source.%(ext)s",
    "--",
    url,
  ];
  signal.throwIfAborted();
  return await new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      cwd: dir,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "",
      out = "";
    const stop = () => child.kill();
    signal.addEventListener("abort", stop, { once: true });
    child.stdout.on("data", (b) => {
      out = (out + b.toString()).slice(-4000);
    });
    child.stderr.on("data", (b) => {
      log = (log + b.toString()).slice(-4000);
    });
    child.once("error", () =>
      reject(new ImportError("Could not start the YouTube importer.")),
    );
    child.once("close", (code) => {
      signal.removeEventListener("abort", stop);
      if (code || !out.trim()) return reject(new ImportError(reason(log)));
      try {
        resolve(JSON.parse(out.trim()));
      } catch {
        resolve("YouTube " + id);
      }
    });
  });
}

export function youtubeMiddleware(fetchVideo = retrieve) {
  let running = false;
  return async (req, res) => {
    const fail = (code, error) => {
      if (!res.headersSent && !res.destroyed)
        res
          .writeHead(code, { "Content-Type": "application/json" })
          .end(JSON.stringify({ error }));
    };
    res.setHeader("Cache-Control", "no-store");
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      req.headers["sec-fetch-site"] !== "same-origin"
    )
      return fail(403, "Start this import in Orbit.");
    let data = "",
      body;
    try {
      for await (const b of req) {
        data += b;
        if (data.length > 5000) return fail(413, "That link is too long.");
      }
      body = JSON.parse(data);
    } catch {
      return fail(400, "Invalid request.");
    }
    const id = youtubeId(body?.url);
    if (!id) return fail(400, "Paste a YouTube video or Shorts link.");
    if (running)
      return fail(
        409,
        "Another video is importing. Try again when it finishes.",
      );
    running = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30 * 60 * 1000);
    res.once("close", () => controller.abort());
    let dir;
    try {
      dir = await mkdtemp(join(tmpdir(), "orbit-import-"));
      const title = await fetchVideo(id, dir, controller.signal);
      controller.signal.throwIfAborted();
      const file = join(dir, "source.mp4"),
        info = await stat(file);
      if (!info.size || info.size > limit)
        throw new ImportError("Choose a video smaller than 2 GB.");
      res.writeHead(200, {
        "Content-Length": info.size,
        "Content-Type": "video/mp4",
        "X-Orbit-Title": encodeURIComponent(title.slice(0, 160)),
      });
      await pipeline(createReadStream(file), res, {
        signal: controller.signal,
      });
    } catch (e) {
      fail(
        422,
        controller.signal.aborted
          ? "The import timed out. Try a shorter recording."
          : e instanceof ImportError
            ? e.message
            : "Could not prepare the source. Check free disk space and try again.",
      );
    } finally {
      clearTimeout(timer);
      if (dir)
        await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(
          () => console.warn("Orbit could not clean up a temporary import."),
        );
      running = false;
    }
  };
}
