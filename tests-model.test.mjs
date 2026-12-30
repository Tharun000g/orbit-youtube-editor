import { test } from "node:test";
import assert from "node:assert/strict";
import { srt, focusAt, rank, locate, lengthOf } from "../src/model.ts";
const cut = {
  a: 22,
  b: 28,
  cues: [
    { start: 21, end: 24, text: "A" },
    { start: 26, end: 30, text: "B" },
  ],
};
test("caption times clip to boundaries and follow reordering", () => {
  const before = { a: 10, b: 11.5, cues: [] };
  assert.equal(
    srt([before, cut]),
    "1\n00:00:01,500 --> 00:00:03,500\nA\n\n2\n00:00:05,500 --> 00:00:07,500\nB\n\n",
  );
  assert.equal(srt([cut, before]), srt([cut]));
  assert.equal(lengthOf([before, cut]), 7.5);
  assert.equal(locate([before, cut], 1.5).time, 22);
});
test("track interpolation respects manual framing", () => {
  const c = {
    path: [
      { t: 0, x: 0.2 },
      { t: 2, x: 0.8 },
    ],
    pan: 0,
  };
  assert.equal(focusAt(c, 1), 0.5);
  assert.equal(focusAt({ ...c, pan: 100 }, 2), 1);
});
test("action detection catches silent movement and avoids overlaps", () => {
  const c = { a: 100, b: 200, cues: [] };
  const points = Array.from({ length: 100 }, (_, i) => ({
    t: i + 100,
    motion: [6, 7, 80].includes(i) ? 1 : 0,
  }));
  const h = rank(c, [], points, true, 15);
  assert.equal(h.length, 2);
  assert.ok(h[0].a <= 106 && h[0].b >= 107 && h[0].b <= h[1].a);
  assert.deepEqual(rank(c, [], [], true, 15), []);
});
test("podcast suggestions include complete caption boundaries", () => {
  const c = {
    a: 0,
    b: 50,
    cues: [{ start: 9, end: 19, text: "The best decision I ever made!" }],
  };
  const h = rank(c, [], [], false, 8);
  assert.ok(h[0].a <= 9 && h[0].b >= 19);
});
