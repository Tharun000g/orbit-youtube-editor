import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 768 },
  });
  page.on("pageerror", console.error);
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 180));
  });
  await page.goto("http://127.0.0.1:5173/");
  await page.waitForSelector(".stage canvas");
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const idle = async () => {
    await page
      .locator(".overlay")
      .waitFor({ state: "hidden", timeout: 150000 });
    if (await page.locator(".error").count())
      throw Error(await page.locator(".error").innerText());
  };
  await page
    .getByPlaceholder("Paste YouTube link")
    .fill("https://malformed.example/xyz");
  assert.ok(await button("Create shorts").isDisabled());
  await page
    .getByPlaceholder("Paste YouTube link")
    .fill("https://youtu.be/UhZ2DZC-Y5c?si=ignored");
  await page.getByLabel("Short duration").selectOption("5");
  await page.getByLabel("Footage type").selectOption("action");
  await page.screenshot({ path: "/tmp/orbit-link.png" });
  await button("Create shorts").click();
  await idle();
  console.log(
    "Cuts",
    await page.locator(".cut").count(),
    "Grade",
    await page.locator("output").allTextContents(),
  );
  assert.ok((await page.locator(".cut").count()) > 1);
  assert.equal(await page.getByLabel("Aspect ratio").inputValue(), "9:16");
  await page.screenshot({ path: "/tmp/orbit-result.png" });
  await button("Export").click();
  await page.locator(".dialog select").first().selectOption("Short");
  const download = page.waitForEvent("download", { timeout: 120000 });
  await page
    .locator(".dialog")
    .getByRole("button", { name: /^Download Short [0-9]+$/ })
    .click();
  await idle();
  await (await download).saveAs("/tmp/orbit-youtube-short.mp4");
  console.log("Exported");
} finally {
  await browser.close();
}
