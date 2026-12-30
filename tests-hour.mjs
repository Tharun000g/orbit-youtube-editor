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
  await page.locator("input[type=file]").setInputFiles("/tmp/orbit-hour.mp4");
  await done();
  console.log("Duration", await page.locator(".transport time").innerText());
  await click("Auto Edit");
  await click("Gaming & sports");
  await page.locator(".dialog select").last().selectOption("30");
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
