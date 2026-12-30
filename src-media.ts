import { transcribe } from "./whisper";
import {
  ALL_FORMATS,
  BlobSource,
  Input,
  CanvasSink,
  AudioBufferSink,
  Output,
  StreamTarget,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  Mp4OutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
} from "mediabunny";
import {
  clamp,
  draw,
  duration,
  lengthOf,
  defaults,
  type Project,
  type Clip,
  type Cue,
  type Point,
} from "./model.ts";
export type Asset = {
  file: Blob;
  id: string;
  name: string;
  url: string;
  video: HTMLVideoElement;
  input: Input;
  len: number;
  thumbs: string[];
  wave: number[];
  audio: boolean;
};
export type Progress = (msg: string) => void;
export async function load(
  file: Blob,
  name: string,
  id = crypto.randomUUID() as string,
): Promise<Asset> {
  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(file),
  });
  const track = await input.getPrimaryVideoTrack(),
    audio = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode()))
    throw Error("Cannot decode " + name + ". Try H.264 MP4 in Chrome or Edge.");
  if (audio && !(await audio.canDecode()))
    throw Error("Unsupported audio in " + name + ". Try AAC audio.");
  const url = URL.createObjectURL(file),
    video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  await new Promise<void>((ok, no) => {
    video.onloadeddata = () => ok();
    video.onerror = () => no(Error("Cannot play " + name));
  });
  const len = Number.isFinite(video.duration)
    ? video.duration
    : await input.computeDuration();
  if (!Number.isFinite(len) || len <= 0)
    throw Error("Cannot determine video length.");
  const sink = new CanvasSink(track, { width: 320 }),
    thumbs: string[] = [];
  const temp = document.createElement("canvas");
  const stamps = Array.from(
    { length: id.startsWith("demo") ? 1 : 10 },
    (_, i) => (len * (i + 0.1)) / 10,
  );
  for await (const f of sink.canvasesAtTimestamps(stamps)) {
    if (f) {
      temp.width = f.canvas.width;
      temp.height = f.canvas.height;
      temp.getContext("2d")!.drawImage(f.canvas, 0, 0);
      thumbs.push(temp.toDataURL("image/jpeg", 0.82));
    }
  }
  return {
    file,
    id,
    name,
    url,
    video,
    input,
    len,
    thumbs,
    wave: [],
    audio: !!audio,
  };
}
export function clip(asset: Asset): Clip {
  return {
    id: crypto.randomUUID(),
    source: asset.id,
    a: 0,
    b: asset.len,
    cues: [],
    grade: { ...defaults },
    look: "Original",
    volume: 100,
    pan: 0,
    zoom: 100,
    path: [],
    fit: false,
  };
}
export async function waveform(asset: Asset) {
  const track = await asset.input.getPrimaryAudioTrack();
  if (!track) return [];
  const n = Math.min(6000, Math.ceil(asset.len * 90)),
    wave = new Array(n).fill(0);
  for await (const { buffer, timestamp } of new AudioBufferSink(
    track,
  ).buffers()) {
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 12) {
      const j = Math.floor(
        ((timestamp + i / buffer.sampleRate) / asset.len) * n,
      );
      if (j >= 0 && j < n) wave[j] = Math.max(wave[j], Math.abs(data[i]));
    }
  }
  return wave.map((v) => Math.min(1, v ** 0.78 * 1.05));
}
// Copy only the requested source interval. Fill holes in the source with silence.
async function pcm(
  asset: Asset,
  a: number,
  b: number,
  rate: number,
  channels: number,
) {
  const out = new AudioBuffer({
    sampleRate: rate,
    length: Math.max(1, Math.round((b - a) * rate)),
    numberOfChannels: channels,
  });
  const track = await asset.input.getPrimaryAudioTrack();
  if (!track) return out;
  const target = Array.from({ length: channels }, (_, i) =>
    out.getChannelData(i),
  );
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(
    Math.max(0, a - 0.25),
    b,
  )) {
    const left = buffer.getChannelData(0),
      right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
    const offset = Math.round((timestamp - a) * rate);
    const ratio = buffer.sampleRate / rate;
    for (
      let i = Math.max(0, -offset);
      i + offset < out.length && Math.floor(i * ratio) < left.length;
      i++
    ) {
      const idx = Math.floor(i * ratio);
      target[0][offset + i] =
        channels === 1 ? (left[idx] + right[idx]) / 2 : left[idx];
      if (channels === 2) target[1][offset + i] = right[idx];
    }
  }
  return out;
}
export async function speech(
  asset: Asset,
  c: Clip,
  report: Progress,
  signal: AbortSignal,
) {
  const cues: Cue[] = [],
    energy: number[] = [];
  if (!asset.audio) return { cues, energy };
  for (let a = c.a; a < c.b; a += 110) {
    signal.throwIfAborted();
    const b = Math.min(a + 110, c.b);
    report(
      "Transcribing " +
        asset.name +
        " · " +
        Math.round(((a - c.a) / duration(c)) * 100) +
        "%",
    );
    const raw = (await pcm(asset, a, b, 16000, 1)).getChannelData(0);
    signal.throwIfAborted();

    let max = 0;
    raw.forEach((v, i) => {
      max = Math.max(max, Math.abs(v));
      const j = Math.floor(a + i / 16000);
      energy[j] = (energy[j] || 0) + (v * v) / 16000;
    });
    if (max < 0.003) continue;
    for (const s of await transcribe(raw, signal)) {
      const start = a + (s.timestamp[0] ?? 0),
        end = Math.min(b, a + (s.timestamp[1] ?? b - a));
      const text = s.text.trim();
      if (text && end > start && !/^\[.*\]$/.test(text))
        cues.push({ text, start, end });
    }
  }
  return { cues, energy: energy.map((v) => Math.min(1, Math.sqrt(v) * 6)) };
}
async function faceModel() {
  const { FaceLandmarker, FilesetResolver } =
    await import("@mediapipe/tasks-vision");
  return FaceLandmarker.createFromOptions(
    await FilesetResolver.forVisionTasks("/vision"),
    {
      baseOptions: { modelAssetPath: "/vision/face.task" },
      runningMode: "IMAGE",
      numFaces: 4,
      minFaceDetectionConfidence: 0.45,
    },
  );
}
let faces: Awaited<ReturnType<typeof faceModel>> | undefined;
export async function scan(
  asset: Asset,
  c: Clip,
  action: boolean,
  report: Progress,
  signal: AbortSignal,
  quick = false,
) {
  const track = await asset.input.getPrimaryVideoTrack();
  const sink = new CanvasSink(track!, { width: 384 });
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 54;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const path: Point[] = [];
  let prev: Uint8ClampedArray | undefined,
    focus = 0.5;
  if (!quick && !action) faces ??= await faceModel();
  const step = quick ? 1 : action ? 0.25 : 0.35;
  const times = Array.from(
    { length: Math.ceil(duration(c) / step) },
    (_, i) => c.a + i * step,
  );
  let i = 0;
  for await (const f of sink.canvasesAtTimestamps(times)) {
    signal.throwIfAborted();
    const t = times[i++];
    if (i % 5 === 1)
      report(
        (quick ? "Finding action" : "Tracking framing") +
          " · " +
          Math.round((i / times.length) * 100) +
          "%",
      );
    if (!f) continue;
    ctx.drawImage(f.canvas, 0, 0, 96, 54);
    const pixels = ctx.getImageData(0, 0, 96, 54).data;
    let mass = 0,
      moment = 0,
      left = 0,
      right = 0;
    if (prev)
      for (let k = 0; k < pixels.length; k += 4) {
        const d = Math.max(0, Math.abs(pixels[k + 1] - prev[k + 1]) - 12);
        const col = (k / 4) % 96;
        mass += d;
        moment += (d * col) / 96;
        if (col < 24) left += d;
        if (col > 71) right += d;
      }
    prev = pixels;
    let dest = mass > 1200 ? moment / mass : focus;
    if (!quick && !action && faces) {
      const found = faces.detect(f.canvas as HTMLCanvasElement).faceLandmarks;
      const best = found
        .map((l) => ({
          x: l[1].x,
          score:
            Math.abs(l[13].y - l[14].y) +
            0.025 * Math.abs(l[10].y - l[152].y) +
            (Math.abs(l[1].x - focus) < 0.1 ? 0.002 : 0),
        }))
        .sort((a, b) => b.score - a.score)[0];
      if (best) dest = best.x;
    }
    focus = i === 1 ? dest : focus + (dest - focus) * (action ? 0.6 : 0.48);
    let sum = 0,
      squares = 0,
      chroma = 0;
    if (!quick)
      for (let k = 0; k < pixels.length; k += 16) {
        const r = pixels[k],
          g = pixels[k + 1],
          b = pixels[k + 2];
        const l = r * 0.2126 + g * 0.7152 + b * 0.0722;
        sum += l;
        squares += l * l;
        chroma += Math.max(r, g, b) - Math.min(r, g, b);
      }
    const count = pixels.length / 16,
      light = sum / count;
    path.push({
      light,
      spread: Math.sqrt(Math.max(0, squares / count - light * light)),
      chroma: chroma / count,
      t,
      x: focus,
      wide: mass > 6000 && Math.min(left, right) > 0.16 * mass,
      motion: clamp(mass / (96 * 54 * 48)),
    });
  }
  return path;
}
// Hold a wide crop for the whole play when motion repeatedly spans both edges.
export function needsWideShot(points: Point[]) {
  return (
    points.length > 0 &&
    points.filter((p) => p.wide).length / points.length > 0.35
  );
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export async function render(
  p: Project,
  assets: Asset[],
  height: number,
  report: Progress,
  signal: AbortSignal,
  diskName?: string,
) {
  const canvas = document.createElement("canvas");
  const w = Math.round((height * 16) / 9);
  canvas.width = p.ratio === "16:9" ? w : height;
  canvas.height = p.ratio === "9:16" ? w : height;
  const ctx = canvas.getContext("2d")!;
  const hasAudio =
    !p.muted &&
    p.clips.some(
      (c) => assets.find((a) => a.id === c.source)?.audio && c.volume > 0,
    );
  const mp4 =
    (await canEncodeVideo("avc", {
      width: canvas.width,
      height: canvas.height,
    })) &&
    (!hasAudio ||
      (await canEncodeAudio("aac", {
        sampleRate: 48000,
        numberOfChannels: 2,
      })));
  const picker = (
    window as Window & {
      showSaveFilePicker?: (options: {
        suggestedName: string;
      }) => Promise<FileSystemFileHandle>;
    }
  ).showSaveFilePicker;
  const handle =
    diskName && picker
      ? await picker.call(window, {
          suggestedName: diskName + (mp4 ? ".mp4" : ".webm"),
        })
      : null;
  const target = handle
    ? new StreamTarget(await handle.createWritable(), { chunked: true })
    : new BufferTarget();
  const out = new Output({
    target,
    format: mp4 ? new Mp4OutputFormat() : new WebMOutputFormat(),
  });
  const video = new CanvasSource(canvas, {
    codec: mp4 ? "avc" : "vp9",
    bitrate: height >= 1080 ? 9000000 : 4500000,
  });
  const audio = hasAudio
    ? new AudioBufferSource({ codec: mp4 ? "aac" : "opus", bitrate: 160000 })
    : null;
  out.addVideoTrack(video, { frameRate: 30 });
  if (audio) out.addAudioTrack(audio);
  await out.start();
  let elapsed = 0,
    index = 0;
  const total = lengthOf(p.clips);
  try {
    for (const c of p.clips) {
      const asset = assets.find((m) => m.id === c.source)!;
      const sink = new CanvasSink((await asset.input.getPrimaryVideoTrack())!, {
        poolSize: 3,
      });
      const times = function* () {
        for (let j = index; j / 30 < elapsed + duration(c); j++)
          yield c.a + j / 30 - elapsed;
      };
      let audioUntil = c.a;
      for await (const f of sink.canvasesAtTimestamps(times())) {
        signal.throwIfAborted();
        const time = index / 30 - elapsed + c.a;
        if (audio && audioUntil < c.b && time >= audioUntil - 0.00001) {
          const end = c.b - audioUntil <= 1.04 ? c.b : audioUntil + 1;
          const buffer = await pcm(asset, audioUntil, end, 48000, 2);
          for (let ch = 0; ch < 2; ch++) {
            const data = buffer.getChannelData(ch);
            for (let k = 0; k < data.length; k++) data[k] *= c.volume / 100;
          }
          await audio.add(buffer);
          audioUntil = end;
        }
        if (f) draw(ctx, f.canvas, f.canvas.width, f.canvas.height, c, p, time);
        else {
          ctx.fillStyle = "black";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        await video.add(index / 30, 1 / 30);
        index++;
        if (index % 10 === 0)
          report(
            "Rendering " +
              Math.min(100, Math.round((index / 30 / total) * 100)) +
              "%",
          );
      }
      elapsed += duration(c);
    }
    await out.finalize();
    return {
      saved: !!handle,
      blob: new Blob(target instanceof BufferTarget ? [target.buffer!] : [], {
        type: mp4 ? "video/mp4" : "video/webm",
      }),
      ext: mp4 ? "mp4" : "webm",
    };
  } catch (err) {
    await out.cancel().catch(() => {});
    throw err;
  }
}

// Bound corrections so that a night scene retains its original character.
export function gradeShort(path: Point[]) {
  if (!path.length) return { ...defaults };
  const mean = (field: "light" | "spread" | "chroma") =>
    path.reduce((acc, k) => acc + (k[field] ?? 0), 0) / path.length;
  return {
    ...defaults,
    Exposure: Math.round(clamp((118 - mean("light")) * 0.28, -14, 18)),
    Contrast: Math.round(clamp((50 - mean("spread")) * 0.42, -12, 16)),
    Saturation: Math.round(clamp((57 - mean("chroma")) * 0.42, -10, 22)),
  };
}
