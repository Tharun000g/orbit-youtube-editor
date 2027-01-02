// Run with a local Orbit server, Chrome, FFmpeg, and ffprobe installed:
// ORBIT_URL=http://127.0.0.1:5173 node tests/individual-download.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const folder = await mkdtemp(join(tmpdir(), "orbit-shorts-test-"));
const input = join(folder, "Color markers.mp4");
const ffmpeg = (...args) => execFileSync("ffmpeg", ["-v", "error", ...args]);

// Solid scenes with transitions at 4, 11, and 18 seconds give three equal
// motion peaks. Only the second highlight transitions from green to blue.
function makeSource() {
  const inputs = ["red:d=4", "lime:d=7", "blue:d=7", "white:d=4"].flatMap(
    (scene) => ["-f", "lavfi", "-i", "color=c=" + scene + ":s=320x180:r=30"],
  );
  ffmpeg(
    ...inputs,
    "-filter_complex",
    "concat=n=4:v=1:a=0",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    input,
  );
}

function checkExport(file, duration, transition, firstChannel, lastChannel) {
  const { streams, format } = JSON.parse(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "stream=width,height:format=duration",
      "-of",
      "json",
      file,
    ]),
  );
  assert.deepEqual(streams, [{ width: 720, height: 1280 }]);
  assert.ok(
    Math.abs(Number(format.duration) - duration) < 0.04,
    "Unexpected duration " + format.duration,
  );

  // Decode every frame. Tolerate one boundary frame and the Cinema color grade.
  const pixels = ffmpeg(
    "-i",
    file,
    "-vf",
    "crop=32:32,scale=2:2",
    "-pix_fmt",
    "rgb24",
    "-f",
    "rawvideo",
    "-",
  );
  const frames = pixels.length / 12;
  assert.equal(frames, duration * 30);
  for (let i = 0; i < frames; i++) {
    if (Math.abs(i - transition * 30) <= 1) continue;
    const rgb = Array.from(pixels.subarray(i * 12, i * 12 + 3));
    const channel = i < transition * 30 ? firstChannel : lastChannel;
    assert.ok(
      rgb[channel] >
        Math.max(...rgb.filter((_, index) => index !== channel)) + 60,
      "Unexpected footage in frame " + i + ": " + rgb,
    );
  }
  console.log("Verified", duration, "seconds,", frames, "frames, 720x1280.");
}

let browser;
try {
  makeSource();
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const downloads = [];
  page.on("download", (d) => downloads.push(d));
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const idle = async () => {
    await page.locator(".overlay").waitFor({ state: "hidden", timeout: 90000 });
    assert.deepEqual(await page.locator(".error").allTextContents(), []);
    assert.deepEqual(errors, []);
  };
  const download = async (
    number,
    duration,
    transition,
    firstChannel,
    lastChannel,
  ) => {
    const fileButton = page
      .locator(".dialog")
      .getByRole("button", { name: "Download Short " + number, exact: true });
    const target = (await page.locator(".dialog").count())
      ? fileButton
      : button("Download Short " + number);
    assert.ok(
      await target.isVisible(),
      "Missing individual download button on Short " + number,
    );
    const previous = downloads.length;
    const [d] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      target.click(),
    ]);
    await idle();
    assert.equal(
      downloads.length,
      previous + 1,
      "A single short must produce only one download",
    );
    console.log("Downloaded", d.suggestedFilename());
    assert.match(d.suggestedFilename(), /\.(mp4|webm)$/i);
    const file = join(folder, "download-" + previous);
    await d.saveAs(file);
    checkExport(file, duration, transition, firstChannel, lastChannel);
    return d.suggestedFilename();
  };

  await page.goto(process.env.ORBIT_URL || "http://127.0.0.1:5173/");
  await page.locator(".stage canvas").waitFor();
  await idle();
  await page.locator("input[type=file]").setInputFiles(input);
  await idle();
  await button("Auto Edit").click();
  await button("Gaming & sports").click();
  await page.locator(".dialog select").last().selectOption("5");
  await button("Create highlights").click();
  await idle();
  assert.equal(await page.locator(".segment").count(), 3);
  console.log("Highlights:", await page.locator(".cut").allTextContents());
  // Do not seek to the requested clip. This exposes stale playhead selection.
  const second = await download(2, 5, 2.75, 1, 2);
  const first = await download(1, 5, 2.75, 0, 1);
  assert.notEqual(
    first,
    second,
    "Individual shorts must have distinct file names",
  );

  // Change both boundaries of Short 2, select another clip, and try again.
  await button("Preview Short 2").click();
  await button("Trim selected clip").click();
  const start = page.getByLabel("In", { exact: true });
  const end = page.getByLabel("Out", { exact: true });
  assert.equal(await start.inputValue(), "8.25");
  await start.fill("9.25");
  await end.fill("12.25");
  await button("Trim selected clip").click();
  await button("Export").click();
  const scope = page.getByLabel("Export scope");
  assert.equal(await scope.inputValue(), "Short");
  // A previous whole-project export must not silently change a later short download.
  await scope.selectOption("Timeline");
  await button("Close").click();
  await button("Export").click();
  assert.equal(await scope.inputValue(), "Short");
  await download(2, 3, 1.75, 1, 2);
  await button("Preview Short 1").click();
  await download(2, 3, 1.75, 1, 2);
  console.log("Individual short downloads passed.");

  await page.locator(".shortsZip").click();
  assert.equal(await scope.inputValue(), "Shorts");
  const [zip] = await Promise.all([
    page.waitForEvent("download", { timeout: 90000 }),
    button("Download ZIP").click(),
  ]);
  await idle();
  assert.match(zip.suggestedFilename(), /-shorts\.zip$/);
  const chunks = [];
  for await (const chunk of await zip.createReadStream()) chunks.push(chunk);
  const entries = Object.entries(unzipSync(Buffer.concat(chunks))).sort(
    ([a], [b]) => a.localeCompare(b),
  );
  assert.equal(entries.length, 3);
  for (const [i, [name, bytes]] of entries.entries()) {
    assert.match(name, new RegExp("^Short-" + (i + 1) + "\\.(mp4|webm)$"));
    const file = join(folder, name);
    await writeFile(file, bytes);
    if (i === 0) checkExport(file, 5, 2.75, 0, 1);
    if (i === 1) checkExport(file, 3, 1.75, 1, 2);
    if (i === 2) assert.equal(probeDuration(file), 5);
  }
  console.log("Verified three shorts and no compilation in ZIP.");

  await button("Export").click();
  assert.equal(await scope.inputValue(), "Short");
  await scope.selectOption("Timeline");
  const [timeline] = await Promise.all([
    page.waitForEvent("download", { timeout: 90000 }),
    button("Export video").click(),
  ]);
  await idle();
  const full = join(folder, "timeline");
  await timeline.saveAs(full);
  assert.equal(probeDuration(full), 13);
  console.log("Full timeline contains only the three edits (13 seconds).");
} finally {
  await browser?.close();
  await rm(folder, { recursive: true, force: true });
}

function probeDuration(file) {
  return Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ])
      .toString()
      .trim(),
  );
}
