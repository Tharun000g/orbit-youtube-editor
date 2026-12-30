import { chromium } from "playwright";
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto("http://127.0.0.1:5173");
await page.waitForSelector(".stage canvas");
await page.getByLabel("Aspect ratio").selectOption("9:16");
await page.waitForTimeout(400);
console.log(
  await page.evaluate(() =>
    [".monitor", ".stage", ".stage canvas", ".transport"].map((s) => {
      let el = document.querySelector(s),
        css = getComputedStyle(el);
      return [
        s,
        el.getBoundingClientRect().toJSON(),
        css.gridTemplateRows,
        css.objectFit,
        css.minHeight,
        css.height,
      ];
    }),
  ),
);
await page.screenshot({ path: "/tmp/orbit-crop.png" });
await browser.close();
