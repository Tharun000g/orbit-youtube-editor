import { unzipSync } from "fflate";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(15000);
  page.on("response", (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 250));
  });
  page.on("pageerror", (err) => console.log(err.message));
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).first().click();
  const done = async () => {
    await page
      .locator(".overlay")
      .waitFor({ state: "hidden", timeout: 120000 });
    assert.equal(
      await page.locator(".error").count(),
      0,
      await page
        .locator(".error")
        .textContent({ timeout: 100 })
        .catch(() => ""),
    );
  };
  await page.goto("http://127.0.0.1:5173/");
  await page.waitForTimeout(2000);
  await done();
  await page.screenshot({ path: "/tmp/orbit-ui.png" });
  console.log((await page.locator("body").innerText()).slice(0, 250));
  await click("Play");
  await page.waitForTimeout(800);
  await click("Pause");
  await click("Split at playhead (S)");
  assert.equal(await page.locator(".segment").count(), 5);
  await click("Undo");
  await click("Cinema");
  await click("Auto Edit");
  await click("Create highlights");
  await done();
  console.log(await page.locator(".cut").count(), "highlights");
  await page.getByLabel("Aspect ratio").selectOption("9:16");
  await page.waitForTimeout(350);
  await page.screenshot({ path: "/tmp/orbit-shorts.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.screenshot({ path: "/tmp/orbit-laptop.png" });
  await click("Export");
  const scope = page.getByLabel("Export scope");
  assert.equal(await scope.inputValue(), "Short");
  await scope.selectOption("Bundle");
  const download = page.waitForEvent("download", { timeout: 120000 });
  await click("Download ZIP");
  await done();
  await (await download).saveAs("/tmp/orbit-export.zip");
  const bundle = unzipSync(await readFile("/tmp/orbit-export.zip"));
  const cuts = await page.locator(".cut").count();
  assert.ok(cuts > 1);
  assert.equal(Object.keys(bundle).length, cuts + 1);
  for (let i = 0; i <= cuts; i++) {
    const name = i === 0 ? "Compilation" : "Short-" + i;
    assert.ok((bundle[name + ".mp4"] ?? bundle[name + ".webm"])?.length > 0);
  }
  console.log("Verified compilation and", cuts, "shorts in bundle");
  await page.locator("input[type=file]").setInputFiles("public/shot0.mp4");
  await done();
  await click("Captions");
  await click("Auto captions");
  await click("Generate captions");
  await done();
  console.log(await page.locator("textarea").first().inputValue());
  await click("Media");
  await page.locator(".project").click();
  await click("Save project");
  await page.getByText("Saved", { exact: true }).waitFor();
  await click("Done");
  await page.reload();
  await page.getByText("Alpine Escape").waitFor();
  page.on("dialog", (dialog) => dialog.accept());
  await page.locator(".project").click();
  await click("Open saved");
  await done();
  assert.equal(await page.locator(".segment").count(), 1);
  console.log("project restored");
  await page.reload();
  await page.getByText("Alpine Escape").waitFor();
  await page.locator("input[type=file]").setInputFiles("/tmp/orbit-motion.mp4");
  await done();
  await click("Auto Edit");
  await click("Gaming & sports");
  await page.locator(".dialog select").last().selectOption("5");
  await click("Create highlights");
  await done();
  console.log("Motion highlights", await page.locator(".segment").count());
  assert.ok((await page.locator(".segment").count()) > 1);
  await click("Play");
  await page.waitForTimeout(5600);
  console.log(
    "Playback after cut",
    await page.locator(".transport time").innerText(),
  );
  assert.ok(
    (await page.locator(".transport time").innerText()).startsWith("00:00:05"),
  );
} finally {
  await browser.close();
}
