import test from "node:test";
import assert from "node:assert/strict";
import { youtubeId } from "../src/youtube.mjs";
import { youtubeMiddleware } from "../server/youtube.mjs";
import { Readable } from "node:stream";
const id = "A-b_5678901";
test("URL parsing isolates one YouTube ID and strips tracking or playlist data", () => {
  for (const link of [
    "youtu.be/" + id + "?si=xyz",
    "https://www.youtube.com/watch?v=" + id + "&list=123",
    "https://m.youtube.com/shorts/" + id,
    "https://youtube.com/live/" + id,
    "https://www.youtube-nocookie.com/embed/" + id,
  ])
    assert.equal(youtubeId(link), id);
});
test("non-video and unrelated URLs cannot reach the downloader", () => {
  for (const link of [
    "https://youtu.be/" + id + "/more",
    "https://youtube.com.invalid/watch?v=" + id,
    "https://youtube.com@evil.org/watch?v=" + id,
    "https://youtube.com/playlist?list=" + id,
    "https://youtu.be/abc",
    "http://127.0.0.1",
    "file:///etc/hosts",
    null,
  ])
    assert.equal(youtubeId(link), null);
});
test("endpoint rejects cross-origin and invalid link requests before preparing the importer", async () => {
  const middleware = youtubeMiddleware(() =>
    assert.fail("unexpected downloader invocation"),
  );
  for (const [site, expected] of [
    ["cross-site", 403],
    ["same-origin", 400],
  ]) {
    const req = Readable.from(['{"url":"https://example.org"}']);
    req.headers = {
      "content-type": "application/json",
      "sec-fetch-site": site,
    };
    req.method = "POST";
    let status;
    await middleware(req, {
      setHeader() {},
      writeHead(s) {
        status = s;
        return this;
      },
      end() {},
    });
    assert.equal(status, expected);
  }
});
