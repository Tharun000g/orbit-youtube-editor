import { youtubeId } from "./youtube.mjs";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Clapperboard,
  Settings2,
  FolderOpen,
  Plus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowUpFromLine,
  Undo2,
  Redo2,
  Sparkles,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Maximize,
  Volume2,
  VolumeX,
  Scissors,
  Copy,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Check,
  Grid2x2,
  List,
  X,
  Video,
  AudioLines,
  Captions,
  Frame,
  Palette,
  LoaderCircle,
  ScanFace,
  MousePointer2,
  Save,
  Expand,
  MoveHorizontal,
  Upload,
} from "lucide-react";
import {
  clamp,
  defaults,
  draw,
  duration,
  filters,
  initial,
  lengthOf,
  locate,
  looks,
  rank,
  srt,
  visibleCues,
  type Clip,
  type Project,
  type Cue,
} from "./model.ts";
import {
  gradeShort,
  needsWideShot,
  load,
  clip,
  render,
  scan,
  speech,
  download,
  waveform,
  type Asset,
} from "./media.ts";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import { snapshot, saveSnapshot } from "./storage.ts";
const names = ["Summit.mp4", "Trail.mp4", "Valley.mp4", "Alpine Lake.mp4"];
const captions = [
  "We reached the summit just as the sun rose above the clouds.",
  "Every step of the climb had led to this moment.",
  "Far below, the road wound its way through the valley.",
  "And by sunset we had the whole lake to ourselves.",
];
const uid = () => crypto.randomUUID();
const fmt = (t: number) =>
  [
    Math.floor(t / 3600),
    Math.floor(t / 60) % 60,
    Math.floor(t) % 60,
    Math.floor(t * 30 + 0.0001) % 30,
  ]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
const short = (t: number) => fmt(t).slice(t >= 3600 ? 0 : 3, 8);
const resetClip = (c: Clip) => ({ ...c, id: uid() });
const secondsLabel = (n: number) => Number(n.toFixed(2)) + "s";
const preciseTime = (n: number) => {
  const ticks = Math.round(n * 100);
  return (
    short(ticks / 100) +
    (ticks % 100 ? "." + String(ticks % 100).padStart(2, "0") : "")
  );
};
type ExportMode = "Short" | "Timeline" | "Bundle" | "Shorts";
function TrimField({
  label,
  value,
  commit,
}: {
  label: string;
  value: number;
  commit: (v: number) => void;
}) {
  const [draft, edit] = useState<string | null>(null);
  return (
    <label>
      {label}{" "}
      <input
        type="number"
        step="0.01"
        value={draft ?? Number(value.toFixed(2))}
        onChange={(e) => edit(e.target.value)}
        onBlur={() => {
          if (draft !== null && draft.trim() && Number.isFinite(Number(draft)))
            commit(Number(draft));
          edit(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            edit(null);
            e.stopPropagation();
          }
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
function Btn({
  title,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" title={title} aria-label={title} {...props}>
      {children}
    </button>
  );
}
function Slider({
  name,
  value,
  set,
  min = -100,
  max = 100,
  color,
  base = 0,
}: {
  name: string;
  value: number;
  set: (v: number) => void;
  min?: number;
  max?: number;
  color?: string;
  base?: number;
}) {
  const pt = (v: number) => ((v - min) / (max - min)) * 100 + "%";
  return (
    <label className="slider" onDoubleClick={() => set(base)}>
      <span>{name}</span>
      <input
        type="range"
        aria-label={name}
        value={value}
        min={min}
        max={max}
        onChange={(e) => set(+e.target.value)}
        style={{
          background:
            color ||
            "linear-gradient(to right,#41414b " +
              pt(Math.min(base, value)) +
              ",#aea0ff " +
              pt(Math.min(base, value)) +
              ",#aea0ff " +
              pt(Math.max(base, value)) +
              ",#41414b " +
              pt(Math.max(base, value)) +
              ")",
        }}
      />
      <output>
        {value > 0 && min < 0 ? "+" : ""}
        {value}
      </output>
    </label>
  );
}
function Wave({ m, c }: { m: Asset; c: Clip }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      ctx = canvas.getContext("2d")!;
    const ro = new ResizeObserver(() => {
      canvas.width = canvas.clientWidth * 2;
      canvas.height = 76;
      ctx.fillStyle = "#60cdbd";
      for (let x = 0; x < canvas.width; x += 5) {
        const from =
          ((c.a + (x / canvas.width) * duration(c)) / m.len) * m.wave.length;
        const to =
          from + (((5 / canvas.width) * duration(c)) / m.len) * m.wave.length;
        let h = 0;
        for (let k = Math.floor(from); k < to; k++)
          h = Math.max(h, m.wave[k] || 0);
        h = clamp((h * c.volume) / 100) * 68 + 2;
        ctx.fillRect(x, 38 - h / 2, 3, h);
      }
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [m, c]);
  return <canvas ref={ref} />;
}
function App() {
  const [assets, media] = useState<Asset[]>([]),
    [p, state] = useState<Project>(initial),
    [title, name] = useState("Alpine Escape"),
    [tab, panel] = useState("Media"),
    [inspect, tool] = useState("Color"),
    [t, time] = useState(0),
    [playing, play] = useState(false),
    [zoom, magnify] = useState(1),
    [grid, layout] = useState(true),
    [dialog, modal] = useState(""),
    [busy, progress] = useState("Opening sample…"),
    [error, warn] = useState(""),
    [action, mode] = useState(false),
    [target, seconds] = useState(30),
    [quality, resolution] = useState(720),
    [format, output] = useState<ExportMode>("Timeline"),
    [trim, editing] = useState(false),
    [group, scope] = useState("Timeline"),
    [link, setLink] = useState("");
  const sourceId = youtubeId(link);
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      if (
        busy ||
        dialog ||
        /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)
      )
        return;
      const url = e.clipboardData?.getData("text/plain")?.trim() || "";
      if (youtubeId(url)) {
        e.preventDefault();
        setLink(url);
        panel("Media");
        play(false);
        document.querySelector(".library")?.scrollTo(0, 0);
      }
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [busy, dialog]);
  const input = useRef<HTMLInputElement>(null),
    screen = useRef<HTMLCanvasElement>(null),
    stage = useRef<HTMLDivElement>(null),
    strip = useRef<HTMLDivElement>(null),
    cancel = useRef<AbortController | null>(null);
  const history = useRef<Project[]>([]),
    future = useRef<Project[]>([]),
    lastEdit = useRef(0);
  const { clips } = p,
    total = lengthOf(clips),
    current = locate(clips, t),
    c = current?.c,
    m = assets.find((a) => a.id === c?.source),
    at = current?.at || 0,
    idx = current?.i ?? 0;
  const save = (q: Partial<Project>, merge = false) => {
    if (!merge || Date.now() - lastEdit.current > 350) {
      history.current = [...history.current.slice(-69), p];
    }
    lastEdit.current = merge ? Date.now() : 0;
    future.current = [];
    state({ ...p, ...q });
  };
  const change = (patch: Partial<Clip>, merge = false) =>
    save(
      { clips: clips.map((k) => (k === c ? { ...k, ...patch } : k)) },
      merge,
    );
  const seek = (v: number) => {
    play(false);
    time(clamp(v, 0, total));
  };
  function undo(redo = false) {
    const [from, to] = redo ? [future, history] : [history, future];
    const q = from.current.pop();
    if (!q) return;
    to.current.push(p);
    state(q);
    play(false);
    time(Math.min(t, lengthOf(q.clips)));
    lastEdit.current = 0;
  }
  const jump = (i: number) => seek(lengthOf(clips.slice(0, i)) + 0.00001);
  function add(a: Asset) {
    save({ clips: [...clips, clip(a)] });
    seek(total);
    panel("Media");
  }
  function remove() {
    if (!c) return;
    save({ clips: clips.filter((k) => k !== c) });
    seek(Math.min(at, Math.max(0, total - duration(c) - 0.01)));
  }
  function split() {
    if (
      !c ||
      !current ||
      current.time - c.a < 0.05 ||
      c.b - current.time < 0.05
    )
      return;
    const next = clips.slice();
    next.splice(
      idx,
      1,
      { ...c, b: current.time },
      { ...resetClip(c), a: current.time },
    );
    save({ clips: next });
    play(false);
  }
  function duplicate() {
    if (c) {
      const list = clips.slice();
      list.splice(idx + 1, 0, resetClip(c));
      save({ clips: list });
      seek(at + duration(c) + 0.00001);
    }
  }
  function toggle() {
    if (!total) return;
    if (t >= total - 0.01) time(0);
    play(!playing);
  }
  function open(v: string) {
    play(false);
    modal(v);
  }
  async function work(fn: (signal: AbortSignal) => Promise<void>) {
    if (cancel.current) return;
    play(false);
    modal("");
    warn("");
    progress("Preparing…");
    const control = (cancel.current = new AbortController());
    try {
      await fn(control.signal);
    } catch (e) {
      if (!control.signal.aborted && (e as Error).name !== "AbortError")
        warn((e as Error).message);
    } finally {
      progress("");
      cancel.current = null;
    }
  }
  const waves = async (items: Asset[]) => {
    for (const a of items) {
      const wave = await waveform(a).catch(() => []);
      media((ms) => ms.map((x) => (x.id === a.id ? { ...a, wave } : x)));
    }
  };
  useEffect(() => {
    work(async () => {
      progress("Opening sample…");
      const ms = await Promise.all(
        names.map(async (n, i) =>
          load(await (await fetch("/shot" + i + ".mp4")).blob(), n, "demo" + i),
        ),
      );
      media(ms);
      state({
        ...initial,
        clips: ms.map((a, i) => ({
          ...clip(a),
          cues: [{ text: captions[i], start: 0.6, end: 3.75 }],
        })),
      });
      time(0.35);
      waves(ms);
    });
  }, []);
  function saveLocal() {
    work(async () => {
      progress("Saving project on this device…");
      if (
        (await snapshot()) &&
        !window.confirm("Replace the previously saved project on this browser?")
      )
        return;
      await saveSnapshot(title, p, assets);
      modal("Saved");
    });
  }
  function restore() {
    work(async (signal) => {
      progress("Opening saved project…");
      const saved = await snapshot();
      if (!saved) throw Error("There is no project saved in this browser yet.");
      if (
        !window.confirm(
          "Open " + saved.title + "? Unsaved changes in this tab will be lost.",
        )
      )
        return;
      const ms = await Promise.all(
        saved.files.map((f) => load(f.file, f.name, f.id)),
      );
      signal.throwIfAborted();
      history.current = [];
      future.current = [];
      name(saved.title);
      media(ms);
      state(saved.project);
      panel("Media");
      seek(0);
      waves(ms);
    });
  }
  function ingest(files: File[]) {
    if (!files.length || busy) return;
    work(async (signal) => {
      const ms: Asset[] = [];
      for (const f of files) {
        progress("Importing " + f.name);
        ms.push(await load(f, f.name));
        signal.throwIfAborted();
      }
      const fresh = assets.every((a) => a.id.startsWith("demo"));
      if (fresh) {
        history.current = [];
        future.current = [];
        name(ms[0].name.replace(/\.[^.]+$/, ""));
        media(ms);
        state({ ...initial, clips: ms.map(clip) });
        seek(0);
      } else {
        media([...assets, ...ms]);
        save({ clips: [...clips, ...ms.map(clip)] });
        seek(total);
      }
      waves(ms);
      panel("Media");
    });
  }
  useEffect(() => {
    const v = m?.video,
      canvas = screen.current;
    if (!v || !canvas || !c || !current) return;
    const ctx = canvas.getContext("2d")!;
    const paint = () => {
      if (v.readyState >= 2)
        draw(ctx, v, v.videoWidth, v.videoHeight, c, p, v.currentTime);
    };
    const frame = current.time;
    v.volume = c.volume / 100;
    v.muted = p.muted;
    if (!playing || v.paused) {
      if (Math.abs(v.currentTime - frame) > 0.001)
        v.currentTime = Math.min(frame, m.len - 0.002);
    }
    if (playing) {
      if (v.paused)
        v.play().catch((e) => {
          if (e.name !== "AbortError") {
            play(false);
            warn(e.message);
          }
        });
    } else v.pause();
    paint();
    v.addEventListener("seeked", paint);
    let id = 0;
    function loop() {
      if (!v || !c) return;
      if (!v.seeking) {
        if (v.ended || v.currentTime >= c.b - 0.001) {
          v.pause();
          const next = at + duration(c);
          if (next >= total - 0.001) {
            play(false);
            time(total);
          } else time(next + 0.00001);
          return;
        }
        time(at + clamp(v.currentTime - c.a, 0, duration(c)));
        paint();
      }
      id = requestAnimationFrame(loop);
    }
    if (playing) id = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(id);
      v.removeEventListener("seeked", paint);
    };
  }, [m, c, p, playing, playing ? null : t]);
  useEffect(() => {
    const v = m?.video;
    return () => v?.pause();
  }, [m?.video, c?.id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        modal("");
        warn("");
        return;
      }
      if (
        dialog ||
        busy ||
        /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      } else if (e.key === "ArrowRight" || e.key === "ArrowLeft")
        seek(t + (e.key === "ArrowRight" ? 1 : -1) / 30);
      else if (e.key === "Delete" || e.key === "Backspace") remove();
      else if (e.key.toLowerCase() === "s") split();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function importLink() {
    if (!sourceId || busy) return;
    work(async (signal) => {
      progress("Retrieving video from YouTube…");
      const response = await fetch("/api/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link.trim() }),
        signal,
      });
      if (!response.ok)
        throw Error(
          (await response.json().catch(() => null))?.error ||
            "Could not connect to the YouTube importer.",
        );
      const fileName = decodeURIComponent(
        response.headers.get("X-Orbit-Title") || "YouTube " + sourceId,
      );
      progress("Preparing source video…");
      const blob = await response.blob();
      signal.throwIfAborted();
      const a = await load(blob, fileName + ".mp4");
      try {
        await runAnalysis("Auto Edit", signal, a);
      } catch (err) {
        a.video.pause();
        a.input.dispose();
        URL.revokeObjectURL(a.url);
        throw err;
      }
      setLink("");
    });
  }
  function analyze(kind: string) {
    work((signal) => runAnalysis(kind, signal));
  }
  async function runAnalysis(
    kind: string,
    signal: AbortSignal,
    imported?: Asset,
  ) {
    const sources = imported ? [imported] : assets;
    const targets = imported
      ? [clip(imported)]
      : group === "Selected clip" || kind === "Track"
        ? [c!]
        : clips;
    signal.throwIfAborted();
    const results: { cut: Clip; score: number }[] = [];
    const next = clips.slice();
    for (const item of targets) {
      const a = sources.find((x) => x.id === item.source)!;
      if (kind === "Track") {
        const path = await scan(a, item, action, progress, signal);
        signal.throwIfAborted();
        save({
          ratio: "9:16",
          clips: clips.map((x) =>
            x === item
              ? { ...x, path, fit: action && needsWideShot(path), pan: 0 }
              : x,
          ),
        });
        tool("Frame");
        return;
      }
      const { cues, energy } = await speech(a, item, progress, signal);
      const sub = {
        ...item,
        cues:
          kind !== "Captions" && item.cues.length
            ? item.cues
            : cues.length
              ? cues
              : item.cues,
      };
      if (!imported) next[clips.indexOf(item)] = sub;
      if (kind === "Captions") continue;
      const scanPath = await scan(a, item, action, progress, signal, true);
      for (const h of rank(sub, energy, scanPath, action, target)) {
        results.push({
          cut: {
            ...resetClip(sub),
            a: h.a,
            b: h.b,
            look: sub.look === "Original" ? "Cinema" : sub.look,
          },
          score: h.score,
        });
      }
    }
    signal.throwIfAborted();
    if (kind === "Captions") {
      if (!next.some((x) => x.cues.length))
        throw Error(
          "No speech found. Try another clip or add captions manually.",
        );
      save({ clips: next, show: true });
      panel("Captions");
      return;
    }
    const chosen = results
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.cut);
    if (!chosen.length)
      throw Error(
        "No speech or motion peaks found. Your timeline is unchanged.",
      );
    for (const cut of chosen) {
      cut.cues = visibleCues(cut);
      const a = sources.find((x) => x.id === cut.source)!;
      cut.path = await scan(a, cut, action, progress, signal);
      cut.fit = action && needsWideShot(cut.path);
      if (imported) cut.grade = gradeShort(cut.path);
    }
    signal.throwIfAborted();
    if (imported) {
      const demo = assets.every((a) => a.id.startsWith("demo"));
      if (demo) {
        history.current = [{ ...initial, clips: [clip(imported)] }];
        future.current = [];
        state({ ...initial, clips: chosen, ratio: "9:16" });
      } else save({ ...initial, clips: chosen, ratio: "9:16" });
      media(demo ? [imported] : [...assets, imported]);
      waves([imported]);
      name(imported.name.slice(0, -4));
      tool("Color");
      magnify(1);
    } else if (group === "Selected clip") {
      const updated = clips.slice();
      updated.splice(idx, 1, ...chosen);
      save({ clips: updated, show: true });
      jump(idx);
      panel("Highlights");
      return;
    } else save({ clips: chosen, show: true, ratio: "16:9" });
    seek(0);
    panel("Highlights");
  }
  function openExport(request?: ExportMode) {
    const hasTrim = c && m && (c.a > 0 || c.b < m.len);
    output(
      request ??
        (tab === "Highlights" || hasTrim || trim ? "Short" : "Timeline"),
    );
    open("Export");
  }
  function exportFiles(mode: ExportMode, selected: Clip) {
    // Capture the requested clip before rendering, independent of playhead or modal state.
    const number = clips.findIndex((k) => k.id === selected.id) + 1;
    if (!number || busy) return;
    const base =
      title
        .trim()
        .replace(/[\\/:*?"<>|]/g, "_")
        .slice(0, 100) || "Orbit";
    const singleName = base + "-short-" + String(number).padStart(2, "0");
    work(async (signal) => {
      const files: Record<string, Uint8Array> = {};
      if (mode === "Timeline" || mode === "Bundle") {
        const { blob, ext, saved } = await render(
          { ...p, ratio: mode === "Bundle" ? "16:9" : p.ratio },
          assets,
          quality,
          progress,
          signal,
          mode === "Timeline" && total > 120 ? base : undefined,
        );
        if (saved) {
          modal("Exported");
          return;
        }
        signal.throwIfAborted();
        if (mode === "Timeline") {
          download(blob, base + "." + ext);
          return;
        }
        files["Compilation." + ext] = new Uint8Array(await blob.arrayBuffer());
      }
      const list = mode === "Short" ? [selected] : clips;
      for (const [i, cut] of list.entries()) {
        signal.throwIfAborted();
        const label =
          mode === "Short"
            ? "Short " + number
            : "Short " + (i + 1) + " of " + list.length;
        progress(label + " · " + secondsLabel(duration(cut)));
        const { blob, ext, saved } = await render(
          { ...p, clips: [cut], ratio: "9:16" },
          assets,
          quality,
          (msg) => progress(label + " · " + msg),
          signal,
          mode === "Short" && duration(cut) > 120 ? singleName : undefined,
        );
        if (saved) {
          modal("Exported");
          return;
        }
        signal.throwIfAborted();
        if (mode === "Short") {
          download(blob, singleName + "." + ext);
          return;
        }
        files["Short-" + (i + 1) + "." + ext] = new Uint8Array(
          await blob.arrayBuffer(),
        );
      }
      const { zipSync } = await import("fflate");
      signal.throwIfAborted();
      download(
        new Blob([new Uint8Array(zipSync(files, { level: 0 }))], {
          type: "application/zip",
        }),
        base + (mode === "Bundle" ? "-bundle" : "-shorts") + ".zip",
      );
    });
  }
  const ratio =
    p.ratio === "16:9"
      ? [1280, 720]
      : p.ratio === "9:16"
        ? [720, 1280]
        : [720, 720];
  const iconTabs = [
    ["Media", FolderOpen],
    ["Captions", Captions],
    ["Highlights", Clapperboard],
  ] as const;
  const openAI = (kind: string) => {
    scope(kind === "Track" ? "Selected clip" : "Timeline");
    open(kind);
  };
  const range = (side: "a" | "b", v: number) => {
    if (!c || !m) return;
    change(
      {
        [side]:
          side === "a" ? clamp(v, 0, c.b - 0.05) : clamp(v, c.a + 0.05, m.len),
      },
      true,
    );
    seek(at + 0.00001);
  };
  const cueEdit = (cue: Cue, patch: Partial<Cue>) => {
    if (c)
      change(
        { cues: c.cues.map((k) => (k === cue ? { ...k, ...patch } : k)) },
        true,
      );
  };
  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        ingest(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        hidden
        ref={input}
        type="file"
        accept="video/*"
        multiple
        onChange={(e) => {
          ingest(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <header>
        <div className="brand">
          <svg viewBox="0 0 36 36">
            <circle
              cx="18"
              cy="18"
              r="11"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
            />
            <ellipse
              cx="18"
              cy="18"
              rx="19"
              ry="6"
              transform="rotate(-40 18 18)"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>
          Orbit
        </div>
        <i />
        <Btn
          title="Project settings"
          className="project"
          onClick={() => open("Project")}
        >
          {title}
          <ChevronDown />
        </Btn>
        <div className="spacer" />
        <Btn
          title="Undo"
          disabled={!history.current.length}
          onClick={() => undo()}
        >
          <Undo2 />
        </Btn>
        <Btn
          title="Redo"
          disabled={!future.current.length}
          onClick={() => undo(true)}
        >
          <Redo2 />
        </Btn>
        <i />
        <Btn
          className="magic"
          disabled={!c}
          onClick={() => openAI("Auto Edit")}
        >
          <Sparkles /> Auto Edit
        </Btn>
        <Btn className="primary" disabled={!c} onClick={() => openExport()}>
          <ArrowUpFromLine />
          Export
        </Btn>
      </header>
      <main>
        <nav>
          {iconTabs.map(([l, I]) => (
            <Btn
              key={l}
              className={tab === l ? "active" : ""}
              onClick={() => panel(l)}
            >
              <I />
              {l}
            </Btn>
          ))}
          <div className="spacer" />
          <Btn title="Project settings" onClick={() => open("Project")}>
            <Settings2 />
            Project
          </Btn>
        </nav>
        <aside className="library">
          <div className="row heading">
            <strong>{tab === "Media" ? "Media bin" : tab}</strong>
            {tab === "Media" && (
              <>
                <small>{assets.length}</small>
                <div className="spacer" />
                <Btn
                  title="Grid"
                  className={grid ? "chosen" : ""}
                  onClick={() => layout(true)}
                >
                  <Grid2x2 />
                </Btn>
                <Btn
                  title="List"
                  className={!grid ? "chosen" : ""}
                  onClick={() => layout(false)}
                >
                  <List />
                </Btn>
              </>
            )}
          </div>
          {tab === "Media" ? (
            <>
              <form
                className="linkBox"
                onSubmit={(e) => {
                  e.preventDefault();
                  importLink();
                }}
              >
                <label htmlFor="yt-url">
                  <svg viewBox="0 0 24 18" aria-hidden="true">
                    <rect width="24" height="18" rx="5" fill="#ff414e" />
                    <path fill="white" d="M10 5L17 9L10 13Z" />
                  </svg>{" "}
                  YouTube to Shorts
                </label>
                <input
                  id="yt-url"
                  type="text"
                  placeholder="Paste YouTube link"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
                {link.trim() && !sourceId && (
                  <p role="alert">
                    Paste a single YouTube video or Shorts URL.
                  </p>
                )}
                {sourceId && (
                  <>
                    <div className="row">
                      <select
                        aria-label="Footage type"
                        value={action ? "action" : "talk"}
                        onChange={(e) => mode(e.target.value === "action")}
                      >
                        <option value="talk">Podcast</option>
                        <option value="action">Gaming / sports</option>
                      </select>
                      <select
                        aria-label="Short duration"
                        value={target}
                        onChange={(e) => seconds(+e.target.value)}
                      >
                        {[5, 15, 30, 60, 90].map((n) => (
                          <option key={n} value={n}>
                            {n}s
                          </option>
                        ))}
                      </select>
                    </div>
                    <p>
                      The server temporarily retrieves the linked video for up
                      to 6 graded shorts. Only use videos you’re allowed to
                      download and edit, with no protected music.
                    </p>
                  </>
                )}
                <button type="submit" className="primary" disabled={!sourceId}>
                  <Sparkles />
                  Create shorts
                </button>
              </form>
              <Btn className="import" onClick={() => input.current?.click()}>
                <Plus />
                Import media
              </Btn>
              <div className={grid ? "grid" : "list"}>
                {assets.map((a) => (
                  <div
                    key={a.id}
                    className={"tile " + (m?.id === a.id ? "selected" : "")}
                  >
                    <button
                      title={"Go to " + a.name}
                      onClick={() => {
                        const n = clips.findIndex((x) => x.source === a.id);
                        if (n < 0) add(a);
                        else jump(n);
                      }}
                    >
                      <div
                        className="still"
                        style={{ backgroundImage: "url(" + a.thumbs[0] + ")" }}
                      >
                        <b>{short(a.len)}</b>
                      </div>
                      <span>{a.name}</span>
                    </button>
                    <Btn title="Append clip" onClick={() => add(a)}>
                      <Plus />
                    </Btn>
                  </div>
                ))}
              </div>
              <div className="hint">
                {assets[0]?.id.startsWith("demo")
                  ? "Sample project · Import to start your own"
                  : "Paste another link or import a file"}
              </div>
            </>
          ) : tab === "Highlights" ? (
            <>
              <Btn
                className="import"
                disabled={!c}
                onClick={() => openAI("Auto Edit")}
              >
                <Sparkles />
                Find highlights
              </Btn>
              <p>
                Select a short to preview it. Use its download button for just
                that clip.
              </p>
              <Btn
                className="all shortsZip"
                disabled={!c}
                onClick={() => openExport("Shorts")}
              >
                <Download />
                Export all shorts · ZIP
              </Btn>
              {clips.map((k, i) => (
                <div
                  key={k.id}
                  className={"cut " + (c === k ? "selected" : "")}
                >
                  <button
                    className="cutPreview"
                    aria-label={"Preview Short " + (i + 1)}
                    aria-pressed={c === k}
                    onClick={() => jump(i)}
                  >
                    <img
                      alt=""
                      src={(() => {
                        const a = assets.find((a) => a.id === k.source)!;
                        return a.thumbs[
                          Math.floor((k.a / a.len) * a.thumbs.length)
                        ];
                      })()}
                    />
                    <span>
                      Short {i + 1}
                      {k.fit ? " · Fit" : ""}
                      <small>{secondsLabel(duration(k))} · 9:16</small>
                    </span>
                  </button>
                  <Btn
                    className="cutDownload"
                    title={"Download Short " + (i + 1)}
                    onClick={() => exportFiles("Short", k)}
                  >
                    <Download />
                  </Btn>
                </div>
              ))}
            </>
          ) : (
            <>
              <Btn
                className="import"
                disabled={!c}
                onClick={() => openAI("Captions")}
              >
                <Captions />
                Auto captions
              </Btn>
              <div className="row">
                <Btn
                  disabled={!c}
                  onClick={() => {
                    if (!current || !c) return;
                    let start = Math.max(
                      c.a,
                      Math.min(c.b - 0.1, current.time),
                    );
                    for (const s of visibleCues(c)) {
                      if (s.start <= start && s.end > start) start = s.end;
                    }
                    const end = Math.min(
                      start + 2,
                      c.b,
                      ...visibleCues(c)
                        .filter((s) => s.start > start)
                        .map((s) => s.start),
                    );
                    if (end - start < 0.05) {
                      warn("Move the playhead to a gap between captions.");
                      return;
                    }
                    change({
                      cues: [
                        ...c.cues,
                        { text: "New caption", start, end },
                      ].sort((a, b) => a.start - b.start),
                    });
                  }}
                >
                  <Plus />
                  Add
                </Btn>
                <Btn
                  disabled={!srt(clips)}
                  onClick={() =>
                    download(new Blob([srt(clips)]), title + ".srt")
                  }
                >
                  <Download />
                  Timeline SRT
                </Btn>
              </div>
              <select
                value={p.captionStyle}
                onChange={(e) => save({ captionStyle: e.target.value })}
              >
                {["Classic", "Outline", "Box"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <Slider
                name="Size"
                min={60}
                max={170}
                base={100}
                value={p.captionSize}
                set={(v) => save({ captionSize: v }, true)}
              />
              <Slider
                name="Position"
                min={10}
                max={92}
                base={82}
                value={p.captionPosition}
                set={(v) => save({ captionPosition: v }, true)}
              />
              <label className="row">
                Text color
                <input
                  type="color"
                  value={p.captionColor}
                  onChange={(e) => save({ captionColor: e.target.value }, true)}
                />
              </label>
              <h4>Selected clip · source seconds</h4>
              {c &&
                visibleCues(c).map((cue, i) => (
                  <div className="cue" key={i}>
                    <div className="row">
                      <Btn
                        title="Preview line"
                        onClick={() =>
                          seek(at + Math.max(cue.start - c.a, 0) + 0.01)
                        }
                      >
                        <Play />
                      </Btn>
                      <input
                        aria-label="Caption start"
                        type="number"
                        step=".1"
                        value={+cue.start.toFixed(2)}
                        onChange={(e) =>
                          cueEdit(cue, {
                            start: clamp(
                              +e.target.value,
                              Math.max(c.a, visibleCues(c)[i - 1]?.end ?? 0),
                              cue.end - 0.05,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label="Caption end"
                        type="number"
                        step=".1"
                        value={+cue.end.toFixed(2)}
                        onChange={(e) =>
                          cueEdit(cue, {
                            end: clamp(
                              +e.target.value,
                              cue.start + 0.05,
                              Math.min(
                                c.b,
                                visibleCues(c)[i + 1]?.start ?? c.b,
                              ),
                            ),
                          })
                        }
                      />
                      <Btn
                        title="Remove caption"
                        onClick={() =>
                          change({ cues: c.cues.filter((k) => k !== cue) })
                        }
                      >
                        <X />
                      </Btn>
                    </div>
                    <textarea
                      value={cue.text}
                      onChange={(e) => cueEdit(cue, { text: e.target.value })}
                    />
                  </div>
                ))}
            </>
          )}
        </aside>
        <section className="monitor">
          <div className="row">
            <strong>Preview</strong>
            <div className="spacer" />
            <label className="aspect">
              <Frame />
              <select
                aria-label="Aspect ratio"
                value={p.ratio}
                onChange={(e) => save({ ratio: e.target.value })}
              >
                <option>16:9</option>
                <option>9:16</option>
                <option>1:1</option>
              </select>
            </label>
            <Btn
              title="Full screen"
              onClick={() => stage.current?.requestFullscreen()}
            >
              <Maximize />
            </Btn>
          </div>
          <div ref={stage} className="stage" onClick={toggle}>
            {c ? (
              <canvas ref={screen} width={ratio[0]} height={ratio[1]} />
            ) : (
              <Btn className="import" onClick={() => input.current?.click()}>
                <Upload />
                Import a video
              </Btn>
            )}
          </div>
          <div className="transport">
            <time>
              {fmt(t)} <em>/ {fmt(total)}</em>
            </time>
            <div className="row">
              <Btn
                title="Previous clip"
                onClick={() => jump(t > at + 0.1 ? idx : Math.max(0, idx - 1))}
              >
                <SkipBack />
              </Btn>
              <Btn
                title={playing ? "Pause" : "Play"}
                className="play"
                onClick={toggle}
              >
                {playing ? <Pause /> : <Play />}
              </Btn>
              <Btn title="Next clip" onClick={() => jump(idx + 1)}>
                <SkipForward />
              </Btn>
            </div>
            <div className="row">
              <Btn
                title="Toggle captions"
                className={p.show ? "accent" : ""}
                onClick={() => save({ show: !p.show })}
              >
                <Captions />
              </Btn>
              <Btn
                title="Toggle sound"
                onClick={() => save({ muted: !p.muted })}
              >
                {p.muted ? <VolumeX /> : <Volume2 />}
              </Btn>
            </div>
          </div>
        </section>
        <aside className="inspector">
          <div className="tabs">
            {(
              [
                ["Color", Palette],
                ["Frame", Frame],
                ["Audio", AudioLines],
              ] as const
            ).map(([l, I]) => (
              <Btn
                key={l}
                className={inspect === l ? "selected" : ""}
                onClick={() => tool(l)}
              >
                <I />
                {l}
              </Btn>
            ))}
          </div>
          {!c ? (
            <p>Select a clip to edit.</p>
          ) : inspect === "Color" ? (
            <>
              <div className="row heading">
                <strong>Color presets</strong>
                <div className="spacer" />
                <Btn
                  title="Previous presets"
                  onClick={() =>
                    strip.current?.scrollBy({
                      left: -strip.current.clientWidth,
                      behavior: "smooth",
                    })
                  }
                >
                  <ChevronLeft />
                </Btn>
                <Btn
                  title="More presets"
                  onClick={() =>
                    strip.current?.scrollBy({
                      left: strip.current.clientWidth,
                      behavior: "smooth",
                    })
                  }
                >
                  <ChevronRight />
                </Btn>
              </div>
              <div className="looks" ref={strip}>
                {Object.keys(looks).map((l) => (
                  <button
                    key={l}
                    className={l === c.look ? "selected" : ""}
                    onClick={() => change({ look: l })}
                  >
                    <div
                      style={{
                        backgroundImage: "url(" + m?.thumbs[0] + ")",
                        filter: looks[l],
                      }}
                    >
                      {l === c.look && <Check />}
                    </div>
                    {l}
                  </button>
                ))}
              </div>
              <hr />
              <div className="row heading">
                <strong>Adjustments</strong>
                <div className="spacer" />
                <Btn
                  title="Reset color"
                  onClick={() =>
                    change({ grade: { ...defaults }, look: "Original" })
                  }
                >
                  <RotateCcw />
                </Btn>
              </div>
              {(Object.keys(defaults) as (keyof typeof defaults)[]).map((k) => (
                <Slider
                  key={k}
                  name={k}
                  min={k === "Fade" ? 0 : -100}
                  color={
                    k === "Temperature"
                      ? "linear-gradient(90deg,#6c99fa,#f5be70)"
                      : k === "Tint"
                        ? "linear-gradient(90deg,#76d5a5,#de83db)"
                        : k === "Saturation"
                          ? "linear-gradient(90deg,#5c5b66,#bf89fa)"
                          : undefined
                  }
                  value={c.grade[k]}
                  set={(v) => change({ grade: { ...c.grade, [k]: v } }, true)}
                />
              ))}
              <Btn
                className="all"
                onClick={() =>
                  save({
                    clips: clips.map((k) => ({
                      ...k,
                      grade: c.grade,
                      look: c.look,
                    })),
                  })
                }
              >
                <Copy />
                Apply to all clips
              </Btn>
            </>
          ) : inspect === "Frame" ? (
            <>
              <h3>Smart reframing</h3>
              <p>
                Track a speaker or follow the action in a vertical short. Wide
                action may use the full frame. Check the crop before export.
              </p>
              <Btn className="import" onClick={() => openAI("Track")}>
                <ScanFace />
                Track subject
              </Btn>
              <Slider
                name="Horizontal"
                value={c.pan}
                set={(v) => change({ pan: v, fit: false }, true)}
              />
              <Slider
                name="Zoom"
                min={100}
                max={240}
                base={100}
                value={c.zoom}
                set={(v) => change({ zoom: v }, true)}
              />
              <label>
                <input
                  type="checkbox"
                  checked={c.fit}
                  onChange={() => change({ fit: !c.fit, zoom: 100 })}
                />{" "}
                Fit entire frame
              </label>
              <Btn
                className="all"
                onClick={() =>
                  change({ path: [], pan: 0, zoom: 100, fit: false })
                }
              >
                <RotateCcw />
                Reset framing
              </Btn>
            </>
          ) : (
            <>
              <h3>Clip audio</h3>
              <Slider
                name="Volume"
                min={0}
                max={100}
                base={100}
                value={c.volume}
                set={(v) => change({ volume: v }, true)}
              />
              <Btn
                className="all"
                onClick={() => change({ volume: c.volume ? 0 : 100 })}
              >
                {c.volume ? "Mute clip" : "Restore sound"}
              </Btn>
            </>
          )}
        </aside>
      </main>
      <section className="timeline">
        <div className="bar row">
          <Btn
            title="Select"
            className={trim ? "" : "chosen"}
            onClick={() => editing(false)}
          >
            <MousePointer2 />
          </Btn>
          <i />
          <Btn title="Split at playhead (S)" onClick={split} disabled={!c}>
            <Scissors />
          </Btn>
          <Btn
            title="Trim selected clip"
            className={trim ? "chosen" : ""}
            disabled={!c}
            onClick={() => editing(!trim)}
          >
            <MoveHorizontal />
            {trim ? "Done" : "Trim"}
          </Btn>
          <Btn title="Duplicate" disabled={!c} onClick={duplicate}>
            <Copy />
          </Btn>
          <Btn title="Delete" disabled={!c} onClick={remove}>
            <Trash2 />
          </Btn>
          {trim && c && m && (
            <React.Fragment key={c.id}>
              <TrimField label="In" value={c.a} commit={(v) => range("a", v)} />
              <TrimField
                label="Out"
                value={c.b}
                commit={(v) => range("b", v)}
              />
            </React.Fragment>
          )}
          <div className="spacer" />
          <Btn
            title="Zoom out"
            onClick={() => magnify(Math.max(1, zoom - 0.5))}
          >
            <ZoomOut />
          </Btn>
          <input
            aria-label="Timeline zoom"
            type="range"
            min={1}
            max={8}
            step={0.1}
            value={zoom}
            onChange={(e) => magnify(+e.target.value)}
          />
          <Btn title="Zoom in" onClick={() => magnify(Math.min(8, zoom + 0.5))}>
            <ZoomIn />
          </Btn>
          <i />
          <Btn title="Fit timeline" onClick={() => magnify(1)}>
            <Expand />
          </Btn>
        </div>
        <div className="tracks">
          <div className="labels">
            <time>{fmt(t)}</time>
            <Btn onClick={() => panel("Captions")}>
              <Captions />
              Captions
            </Btn>
            <Btn onClick={() => panel("Media")}>
              <Video />
              Video
            </Btn>
            <Btn onClick={() => tool("Audio")}>
              <AudioLines />
              Audio
            </Btn>
          </div>
          <div className="scroll">
            <div
              className="lane"
              style={{ width: zoom * 100 + "%" }}
              onPointerDown={(e) => {
                const el = e.currentTarget;
                if (e.clientY - el.getBoundingClientRect().top < 32)
                  el.setPointerCapture(e.pointerId);
                seek(
                  ((e.clientX - el.getBoundingClientRect().left) /
                    el.clientWidth) *
                    total,
                );
              }}
              onPointerMove={(e) => {
                const el = e.currentTarget;
                if (el.hasPointerCapture(e.pointerId))
                  seek(
                    ((e.clientX - el.getBoundingClientRect().left) /
                      el.clientWidth) *
                      total,
                  );
              }}
            >
              <div className="ruler">
                {Array.from({ length: Math.ceil(10 * zoom) }, (_, i) => (
                  <div key={i}>{short((i * total) / Math.ceil(10 * zoom))}</div>
                ))}
              </div>
              <div className="film">
                {clips.map((k, i) => {
                  const a = assets.find((v) => v.id === k.source)!;
                  return (
                    <div
                      key={k.id}
                      className={"segment " + (k === c ? "selected" : "")}
                      style={{ width: (duration(k) / total) * 100 + "%" }}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData("text/orbit", String(i))
                      }
                      onDrop={(e) => {
                        const from = e.dataTransfer.getData("text/orbit");
                        if (from === "") return;
                        e.stopPropagation();
                        e.preventDefault();
                        const next = clips.slice();
                        next.splice(i, 0, next.splice(+from, 1)[0]);
                        save({ clips: next });
                        seek(lengthOf(next.slice(0, i)) + 0.001);
                      }}
                    >
                      <div
                        className="subs"
                        style={{ opacity: p.show ? 1 : 0.35 }}
                        onClick={() => panel("Captions")}
                      >
                        {visibleCues(k).map((s, j) => (
                          <div
                            key={j}
                            style={{
                              left:
                                (Math.max(0, s.start - k.a) / duration(k)) *
                                  100 +
                                "%",
                              width:
                                ((Math.min(s.end, k.b) -
                                  Math.max(s.start, k.a)) /
                                  duration(k)) *
                                  100 +
                                "%",
                            }}
                          >
                            {s.text}
                          </div>
                        ))}
                      </div>
                      <div className="frames" style={{ filter: filters(k) }}>
                        <span>{a.name}</span>
                        {Array.from(
                          {
                            length: Math.max(
                              1,
                              Math.ceil((duration(k) / total) * zoom * 15),
                            ),
                          },
                          (_, j) => {
                            const count = Math.ceil(
                              (duration(k) / total) * zoom * 15,
                            );
                            return (
                              <div
                                key={j}
                                style={{
                                  backgroundImage:
                                    "url(" +
                                    a.thumbs[
                                      Math.floor(
                                        ((k.a + (duration(k) * j) / count) /
                                          a.len) *
                                          a.thumbs.length,
                                      )
                                    ] +
                                    ")",
                                }}
                              />
                            );
                          },
                        )}
                      </div>
                      <div
                        className="wave"
                        style={{ opacity: p.muted ? 0.35 : 1 }}
                      >
                        <Wave m={a} c={k} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                className="head"
                style={{ left: clamp(t / (total || 1)) * 100 + "%" }}
              />
            </div>
          </div>
        </div>
      </section>
      {error && (
        <div className="error">
          {error}
          <Btn onClick={() => warn("")}>
            <X />
          </Btn>
        </div>
      )}
      {(dialog || busy) && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) modal("");
          }}
        >
          <section className="dialog" role="dialog">
            {busy ? (
              <>
                <LoaderCircle className="spin" />
                <h3>{busy}</h3>
                {cancel.current && (
                  <Btn onClick={() => cancel.current?.abort()}>Cancel</Btn>
                )}
              </>
            ) : (
              <>
                <div className="row">
                  <h2>{dialog}</h2>
                  <div className="spacer" />
                  <Btn title="Close" onClick={() => modal("")}>
                    <X />
                  </Btn>
                </div>
                {dialog === "Saved" || dialog === "Exported" ? (
                  <>
                    <p>
                      {dialog === "Saved"
                        ? "Project saved in this browser. Use Project → Open saved to return to it."
                        : "Your video has been written to disk."}
                    </p>
                    <Btn className="primary" onClick={() => modal("")}>
                      Done
                    </Btn>
                  </>
                ) : dialog === "Project" ? (
                  <>
                    <p>Project name</p>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => name(e.target.value)}
                    />
                    <p>
                      Save one project, including a local copy of the source
                      videos, in this browser. Unsaved edits disappear when you
                      close the tab. Importing a video replaces the sample.
                    </p>
                    <div className="row">
                      <Btn onClick={saveLocal}>
                        <Save />
                        Save project
                      </Btn>
                      <Btn onClick={restore}>
                        <FolderOpen />
                        Open saved
                      </Btn>
                    </div>
                    <Btn className="primary" onClick={() => modal("")}>
                      Done
                    </Btn>
                  </>
                ) : dialog === "Export" ? (
                  <>
                    <p>Choose your output</p>
                    <select
                      aria-label="Export scope"
                      value={format}
                      onChange={(e) => output(e.target.value as ExportMode)}
                    >
                      <option value="Short">Short {idx + 1} only · 9:16</option>
                      <option value="Timeline">
                        Full timeline · {p.ratio}
                      </option>
                      <option value="Shorts">
                        All {clips.length} shorts only · ZIP
                      </option>
                      <option value="Bundle">
                        Compilation + {clips.length} shorts · ZIP
                      </option>
                    </select>
                    <div className="summary">
                      {format === "Short" && c ? (
                        <>
                          <strong>
                            Short {idx + 1} · {secondsLabel(duration(c))}
                          </strong>
                          <span>{m?.name}</span>
                          <span>
                            Source {preciseTime(c.a)} – {preciseTime(c.b)}
                          </span>
                        </>
                      ) : format === "Timeline" ? (
                        <strong>One video · {secondsLabel(total)}</strong>
                      ) : (
                        <strong>
                          {clips.length} vertical clips
                          {format === "Bundle"
                            ? " + landscape compilation"
                            : ""}
                        </strong>
                      )}
                    </div>
                    <p>Resolution</p>
                    <select
                      value={quality}
                      onChange={(e) => resolution(+e.target.value)}
                    >
                      <option value={720}>720p · 30 fps</option>
                      <option value={1080}>1080p · 30 fps</option>
                    </select>
                    <p>
                      Renders locally to MP4, or WebM if MP4 encoding is
                      unavailable. Keep this tab open. Large exports need extra
                      memory.
                    </p>
                    <Btn
                      className="primary"
                      onClick={() => c && exportFiles(format, c)}
                    >
                      <Download />
                      {format === "Short"
                        ? "Download Short " + (idx + 1)
                        : format === "Timeline"
                          ? "Export video"
                          : "Download ZIP"}
                    </Btn>
                  </>
                ) : (
                  <>
                    {dialog !== "Captions" && (
                      <>
                        <p>Footage type</p>
                        <div className="row options">
                          <Btn
                            className={!action ? "chosen" : ""}
                            onClick={() => mode(false)}
                          >
                            Podcast & interview
                          </Btn>
                          <Btn
                            className={action ? "chosen" : ""}
                            onClick={() => mode(true)}
                          >
                            Gaming & sports
                          </Btn>
                        </div>
                      </>
                    )}
                    {dialog !== "Track" && (
                      <>
                        <p>Analyze</p>
                        <select
                          value={group}
                          onChange={(e) => scope(e.target.value)}
                        >
                          <option>Timeline</option>
                          <option>Selected clip</option>
                        </select>
                      </>
                    )}
                    {dialog === "Auto Edit" && (
                      <>
                        <p>Target length per highlight</p>
                        <select
                          value={target}
                          onChange={(e) => seconds(+e.target.value)}
                        >
                          {[5, 15, 30, 60, 90].map((n) => (
                            <option key={n} value={n}>
                              {n} seconds
                            </option>
                          ))}
                        </select>
                        <p>
                          Build a new cut with up to six ranked highlights,
                          automatic color, captions and tracked vertical crops.
                          Undo restores the previous timeline.
                        </p>
                      </>
                    )}
                    <p>
                      {dialog === "Track"
                        ? "Track this clip locally and switch to a vertical preview. Use Fit entire frame if important details fall outside the crop."
                        : "English captions run in this browser. The first use downloads Whisper and its runtime."}
                    </p>
                    {dialog !== "Captions" && !action && (
                      <p>
                        Speaker tracking runs locally. MediaPipe may send usage
                        and performance metrics to Google.
                      </p>
                    )}
                    <Btn className="primary" onClick={() => analyze(dialog)}>
                      <Sparkles />
                      {dialog === "Auto Edit"
                        ? "Create highlights"
                        : dialog === "Track"
                          ? "Start tracking"
                          : "Generate captions"}
                    </Btn>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
