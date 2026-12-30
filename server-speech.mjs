import { pipeline, env } from "@huggingface/transformers";
env.cacheDir = process.cwd() + "/.models";
let model;
export async function transcribe(samples) {
  model ??= pipeline("automatic-speech-recognition", "Xenova/whisper-tiny.en", {
    dtype: "q8",
    device: "cpu",
  }).catch((e) => {
    model = null;
    throw e;
  });
  const result = await (
    await model
  )(samples, {
    return_timestamps: true,
    chunk_length_s: 30,
    stride_length_s: 4,
  });
  return result.chunks;
}
