import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, rename, chmod } from "node:fs/promises";
import { join } from "node:path";

const binaries = {
  darwin: [
    "yt-dlp_macos",
    "1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619",
  ],
  win32: [
    "yt-dlp.exe",
    "4ecf269cf8d492df9a1e5c8b52658a2b531bb18cb7739045229707fa3d8c76b6",
  ],
  linux:
    process.arch === "arm64"
      ? [
          "yt-dlp_linux_aarch64",
          "13bfe554bc33a4c476a57f95484ddc3003a67d57381002ce2193005b84cbb81a",
        ]
      : [
          "yt-dlp_linux",
          "57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a",
        ],
};
const release = "2026.12.12";
export async function ensureImporter(signal) {
  const bin = binaries[process.platform];
  if (!bin) throw Error("Unsupported platform");
  const [file, sha] = bin;
  const dir = join(process.cwd(), ".models", "youtube", release);
  const exe = join(dir, file);
  const valid = (bytes) =>
    createHash("sha256").update(bytes).digest("hex") === sha;
  const cached = await readFile(exe).catch(() => null);
  if (!cached || !valid(cached)) {
    await mkdir(dir, { recursive: true });
    const res = await fetch(
      "https://github.com/yt-dlp/yt-dlp/releases/download/" +
        release +
        "/" +
        file,
      { signal },
    );
    if (!res.ok) throw Error("Failed to fetch importer: " + res.status);
    const data = new Uint8Array(await res.arrayBuffer());
    if (!valid(data)) throw Error("Importer checksum mismatch");
    const temp = exe + "." + randomUUID();
    await writeFile(temp, data, { mode: 0o700 });
    await rename(temp, exe);
  }
  if (process.platform !== "win32") await chmod(exe, 0o700);
  return exe;
}
