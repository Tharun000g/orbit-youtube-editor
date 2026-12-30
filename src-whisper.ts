let worker: Worker | undefined;
export function transcribe(raw: Float32Array, signal: AbortSignal) {
  return new Promise<{ timestamp: number[]; text: string }[]>((ok, no) => {
    const w = (worker ??= new Worker(
      new URL("./whisper.worker.js", import.meta.url),
      { type: "module" },
    ));
    function abort() {
      w.terminate();
      worker = undefined;
      no(
        signal.reason ??
          new Error(
            "Cannot start Whisper. Check your internet connection and allow model downloads from Hugging Face and jsDelivr.",
          ),
      );
    }
    signal.addEventListener("abort", abort, { once: true });
    w.onerror = () => {
      signal.removeEventListener("abort", abort);
      abort();
    };
    w.onmessage = ({ data }) => {
      signal.removeEventListener("abort", abort);
      if (data.error) abort();
      else ok(data.chunks);
    };
    w.postMessage(raw);
  });
}
