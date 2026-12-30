import { env, pipeline } from "@huggingface/transformers";
env.allowLocalModels = false;
let whisper;
self.onmessage = async ({ data }) => {
  try {
    whisper ??= await pipeline(
      "automatic-speech-recognition",
      "Xenova/whisper-tiny.en",
      { device: "wasm", dtype: "q8" },
    );
    const { chunks } = await whisper(data, {
      return_timestamps: true,
      chunk_length_s: 30,
      stride_length_s: 4,
    });
    self.postMessage({ chunks });
  } catch (e) {
    console.error(e);
    self.postMessage({ error: true });
  }
};
