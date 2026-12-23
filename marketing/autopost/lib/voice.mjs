// Voiceover for the post videos (13 Dec 2026). Kokoro (Apache-2.0, free for
// business use) runs on this computer or the GitHub job, no account or key.
// The model (about 90 MB) is downloaded from Hugging Face on first use and
// cached. Each scene's line is read separately, so the video can give every
// scene exactly the time its line needs. VOICE=off turns it off.
import { writeFileSync } from "node:fs";
import { join } from "node:path";

export const VOICE = process.env.REEL_VOICE || "bf_emma"; // British, the best-rated UK voice
let tts;

// Words the voice would read wrongly.
export function speakable(text) {
  return String(text ?? "")
    .replace(/liftruna\.com/gi, "Lift-roona dot com")
    .replace(/LiftRuna/gi, "Lift-roona")
    .replace(/\bDMs?\b/g, (m) => (m === "DMs" ? "D.M.s" : "D.M."))
    .replace(/\bBETA\b/g, "beta")
    .replace(/\bPT\b/g, "P.T.")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\s.,!?'’:;%£-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

// The lines read over each scene, in the order the video shows them.
export function voiceLines(post, scenes, beats) {
  const sub = (post.sub || "").trim();
  const lines = {
    hook: post.hook,
    countdown: post.days != null && post.eventName ? `${post.days} days to ${post.eventName}.` : "",
    sub,
    scenes: scenes.map((s) => `${s.title}. ${s.line}.`),
    beats: beats.map((b) => b),
    options: post.options ? `Which one are you? A, ${post.options[0]}. Or B, ${post.options[1]}. Comment below.` : "",
    end: post.audience === "trainers" ? "Trainers, D.M. us the word: beta. Lift-roona dot com." : "Want in? D.M. us the word: beta. Lift-roona dot com.",
  };
  return lines;
}

async function speak(text, file) {
  if (!tts) {
    const { KokoroTTS } = await import("kokoro-js");
    tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
  }
  const audio = await tts.generate(speakable(text), { voice: VOICE, speed: 1.15 });
  await audio.save(file);
  return Number((audio.audio.length / audio.sampling_rate).toFixed(2));
}

// Reads every line; returns the same shape with { file, seconds } (or null).
export async function makeVoice(lines, dir) {
  if (process.env.REEL_VOICE_ON !== "true") return null; // parked (13 Dec 2026): Connor found the free voice too artificial
  const one = async (text, name) => (text && speakable(text) ? { file: join(dir, `voice-${name}.wav`), seconds: await speak(text, join(dir, `voice-${name}.wav`)) } : null);
  const out = {};
  for (const [k, v] of Object.entries(lines)) {
    if (!Array.isArray(v)) out[k] = await one(v, k);
    else {
      out[k] = [];
      for (const [i, t] of v.entries()) out[k].push(await one(t, `${k}-${i}`)); // one at a time
    }
  }
  writeFileSync(join(dir, "voice.json"), JSON.stringify({ voice: VOICE, lines, out }, null, 2));
  return out;
}
