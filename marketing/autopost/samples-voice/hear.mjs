// Checks a video's voiceover by transcribing it (Whisper base, local), 10 s at a time.
// node samples-voice/hear.mjs <video.mp4>
import { pipeline } from "@huggingface/transformers";
import { spawnSync } from "node:child_process";
const pcm = spawnSync(process.env.FFMPEG_PATH, ["-v", "error", "-i", process.argv[2], "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], { maxBuffer: 1 << 28 }).stdout;
const audio = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.length));
const asr = await pipeline("automatic-speech-recognition", "onnx-community/whisper-base.en", { dtype: "q8" });
const step = 16000 * 10;
for (let s = 0; s < audio.length; s += step) {
  const out = await asr(audio.slice(s, s + step));
  console.log(`${s / 16000}s  ${out.text.trim()}`);
}
