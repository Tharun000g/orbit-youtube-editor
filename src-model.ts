export type Cue = { start: number; end: number; text: string };
export type Point = {
  t: number;
  x: number;
  motion: number;
  wide?: boolean;
  light?: number;
  spread?: number;
  chroma?: number;
};
export const defaults = {
  Exposure: 0,
  Contrast: 0,
  Saturation: 0,
  Temperature: 0,
  Tint: 0,
  Fade: 0,
};
export type Grade = typeof defaults;
export type Clip = {
  id: string;
  source: string;
  a: number;
  b: number;
  cues: Cue[];
  grade: Grade;
  look: string;
  volume: number;
  pan: number;
  zoom: number;
  path: Point[];
  fit: boolean;
};
export type Project = {
  clips: Clip[];
  ratio: string;
  captionColor: string;
  captionSize: number;
  captionPosition: number;
  captionStyle: string;
  show: boolean;
  muted: boolean;
};
export const initial: Project = {
  clips: [],
  ratio: "16:9",
  captionColor: "#ffffff",
  captionSize: 100,
  captionPosition: 82,
  captionStyle: "Classic",
  show: true,
  muted: false,
};
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const duration = (c: Clip) => c.b - c.a;
export const lengthOf = (clips: Clip[]) =>
  clips.reduce((s, c) => s + duration(c), 0);
export const locate = (clips: Clip[], t: number) => {
  let at = 0;
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    if (t < at + duration(c) || i === clips.length - 1)
      return { c, i, at, time: clamp(t - at + c.a, c.a, c.b) };
    at += duration(c);
  }
};
export const visibleCues = (c: Clip) =>
  c.cues.filter((s) => s.start < c.b && s.end > c.a);
export function srt(clips: Clip[]) {
  let offset = 0,
    count = 0,
    lines = "";
  const stamp = (t: number) =>
    new Date(Math.round(t * 1000))
      .toISOString()
      .slice(11, 23)
      .replace(".", ",");
  for (const c of clips) {
    for (const cue of visibleCues(c)) {
      lines +=
        ++count +
        "\n" +
        stamp(offset + Math.max(cue.start - c.a, 0)) +
        " --> " +
        stamp(offset + Math.min(cue.end, c.b) - c.a) +
        "\n" +
        cue.text +
        "\n\n";
    }
    offset += duration(c);
  }
  return lines;
}
export const looks: Record<string, string> = {
  Original: "",
  Cinema: "contrast(1.16) saturate(.86) sepia(.17)",
  Vivid: "saturate(1.55) contrast(1.08)",
  Noir: "grayscale(1) contrast(1.24)",
  Vintage: "sepia(.52) saturate(.87) contrast(.87)",
  Arctic: "sepia(.24) hue-rotate(152deg) saturate(1.28)",
};
export function filters(c: Clip) {
  const g = c.grade;
  return (
    [
      looks[c.look],
      g.Exposure && "brightness(" + 2 ** (g.Exposure / 80) + ")",
      g.Contrast && "contrast(" + (1 + g.Contrast / 110) + ")",
      g.Saturation && "saturate(" + (1 + g.Saturation / 100) + ")",
      g.Fade &&
        "contrast(" +
          (1 - g.Fade / 250) +
          ") brightness(" +
          (1 + g.Fade / 480) +
          ")",
    ]
      .filter(Boolean)
      .join(" ") || "none"
  );
}
export function focusAt(c: Clip, t: number) {
  const next = c.path.findIndex((k) => k.t > t);
  const a = c.path[next < 0 ? c.path.length - 1 : Math.max(0, next - 1)],
    b = c.path[next];
  const x =
    a && b && b.t > a.t
      ? a.x + (b.x - a.x) * clamp((t - a.t) / (b.t - a.t))
      : (a?.x ?? 0.5);
  return clamp(x + c.pan / 200);
}
export function draw(
  ctx: CanvasRenderingContext2D,
  frame: CanvasImageSource,
  w: number,
  h: number,
  c: Clip,
  p: Project,
  t: number,
) {
  const { width: W, height: H } = ctx.canvas;
  ctx.fillStyle = "#060607";
  ctx.fillRect(0, 0, W, H);
  const scale = ((c.fit ? Math.min : Math.max)(W / w, H / h) * c.zoom) / 100;
  const dw = w * scale,
    dh = h * scale;
  const x =
    dw > W ? clamp(W / 2 - dw * focusAt(c, t), W - dw, 0) : (W - dw) / 2;
  ctx.save();
  ctx.filter = filters(c);
  ctx.drawImage(frame, x, (H - dh) / 2, dw, dh);
  ctx.filter = "none";
  const { Temperature, Tint } = c.grade;
  ctx.globalCompositeOperation = "overlay";
  for (const [v, color] of [
    [Temperature, Temperature > 0 ? "#ffae43" : "#409aff"],
    [Tint, Tint > 0 ? "#ff66de" : "#52e489"],
  ] as const) {
    if (v) {
      ctx.globalAlpha = Math.abs(v) / 225;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
    }
  }
  ctx.restore();
  const cue = p.show && c.cues.find((s) => s.start <= t && s.end > t);
  if (!cue) return;
  const size = (Math.min(W, H) * 0.054 * p.captionSize) / 100;
  ctx.font = "750 " + size + 'px "Inter Variable", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines: string[] = [];
  let line = "";
  for (const word of cue.text.split(/\s+/)) {
    if (line && ctx.measureText(line + " " + word).width > W * 0.88) {
      lines.push(line);
      line = "";
    }
    line += (line ? " " : "") + word;
  }
  lines.push(line);
  const y0 = clamp(
    (H * p.captionPosition) / 100 - (lines.length - 1) * size * 0.62,
    size,
    H - size - (lines.length - 1) * size * 1.24,
  );
  lines.forEach((text, i) => {
    const y = y0 + i * size * 1.24,
      tw = Math.min(ctx.measureText(text).width, W * 0.9);
    if (p.captionStyle === "Box") {
      ctx.fillStyle = "#080810dc";
      ctx.fillRect(
        (W - tw) / 2 - size * 0.26,
        y - size * 0.63,
        tw + size * 0.52,
        size * 1.25,
      );
    }
    ctx.lineJoin = "round";
    ctx.lineWidth = size * (p.captionStyle === "Outline" ? 0.16 : 0.075);
    ctx.strokeStyle = "#08080bc9";
    ctx.strokeText(text, W / 2, y, W * 0.9);
    ctx.fillStyle = p.captionColor;
    ctx.fillText(text, W / 2, y, W * 0.9);
  });
}
export function rank(
  c: Clip,
  energy: number[],
  points: Point[],
  action: boolean,
  target: number,
) {
  let pointIndex = 0;
  const peaks = Array.from({ length: Math.ceil(duration(c)) }, (_, i) => {
    const t = c.a + i;
    const loud = energy[Math.floor(t)] || 0;
    while (pointIndex < points.length && points[pointIndex].t < t) pointIndex++;
    const motion = points[pointIndex]?.motion || 0;
    const text = c.cues
      .filter((s) => s.start < t + 3 && s.end > t - 2)
      .map((s) => s.text)
      .join(" ");
    const hook =
      /\b(secret|why|mistake|best|never|first|learned|actually|imagine|changed|win|goal|incredible|amazing|finally)\b|[?!]/i.test(
        text,
      );
    return {
      t,
      score: action
        ? motion * 4 + loud * 2 + (hook ? 0.3 : 0)
        : loud + (hook ? 1 : 0) + Math.min(1, text.length / 90) + motion * 0.15,
    };
  }).sort((a, b) => b.score - a.score);
  const results: { a: number; b: number; score: number }[] = [];
  for (const { t, score } of peaks) {
    if (score < 0.001) continue;
    let a = Math.max(c.a, Math.min(t - target * 0.55, c.b - target)),
      b = Math.min(a + target, c.b);
    if (!action)
      for (const s of c.cues) {
        if (s.start < a && s.end > a) a = Math.max(c.a, s.start - 0.15);
        if (s.start < b && s.end > b) b = Math.min(c.b, s.end + 0.15);
      }
    if (results.every((r) => a >= r.b || b <= r.a))
      results.push({ a, b, score });
    if (results.length >= 6) break;
  }
  return results;
}
