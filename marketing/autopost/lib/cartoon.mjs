// Animated posts (Connor, 23 Dec 2026: "maybe also look at making some
// animated content"). Our own hand-drawn cartoon, made with code, so it costs
// nothing and needs no licence. When the app is shown it is the real app: our
// recording plays on the phone the character is holding.
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const here = fileURLToPath(new URL("./", import.meta.url));
const src = (f) => pathToFileURL(join(here, f)).href;
// What each scene shows, for whoever writes the posts. best: seconds it needs.
export const DRAWINGS = {
  training: { shows: "the client squats and sweats while the coach nods along", best: 3.6 },
  buzz: { shows: "the coach's phone buzzes, they look, tap it and say 'done!'", best: 3.8 },
  bed: { shows: "the client wide awake in bed at 23:04, face lit by their phone", best: 3.6, dark: true },
  alarm: { shows: "a 6:00 alarm rings and the client shoots up in bed, shocked", best: 3.2 },
  run: { shows: "the client running flat out down the street with a gym bag", best: 3.4 },
  overwhelmed: { shows: "messages pile up around a worried coach: does 6 work? or 7? where's my plan?", best: 4.2 },
  highfive: { shows: "the coach and the client jump and high-five in the gym", best: 3.6 },
  sofa: { shows: "the client asleep on the sofa on a rest day, until their phone buzzes", best: 4 },
  chat: { shows: "a text chat between client ('them') and coach ('me'), one bubble at a time; needs lines, 2 to 5 of at most 42 characters", best: 5.5 },
};
export const FACES = ["happy", "grin", "flat", "smug", "shock", "wide", "worry", "effort", "asleep"];
// Where the screen is when a character holds the phone (see HOLE in cartoon-scenes.js).
// The picture is drawn 3% larger, so the wobbling ink never shows its edge.
export const HOLE = { x: 282, y: 578, w: 516, h: 1114 };
const STEP = 12.5; // drawn "on twos", like most hand-made animation

let lab;
export async function openCartoon() {
  if (lab) return lab;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  return (lab = { browser, page });
}
export async function closeCartoon() { await lab?.browser.close(); lab = null; }

// Draws a scene into a silent video (see-through where the screen goes).
export async function drawScene({ scene, secs, options = {}, dir, name }) {
  const { page } = await openCartoon();
  const file = join(dir, `${name}.html`), out = join(dir, `${name}.mkv`);
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Bricolage;src:url(${src("../../tiktok/source/bricolage.woff2")});font-weight:200 800}*{margin:0}html,body{width:1080px;height:1920px;overflow:hidden;background:transparent}svg{display:block}</style><body><p style="font:800 20px Bricolage">.</p><script>${readFileSync(join(here, "cartoon-scenes.js"), "utf8")}</script>`);
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.load("800 20px Bricolage"));
  const enc = spawn(process.env.FFMPEG_PATH || "ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-c:v", scene === "phone" ? "png" : "mjpeg", "-framerate", String(STEP), "-i", "-", ...(scene === "phone" ? ["-c:v", "ffv1", "-pix_fmt", "bgra"] : ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "8", "-pix_fmt", "yuv420p"]), out], { stdio: ["pipe", "inherit", "inherit"] });
  const ended = new Promise((ok, no) => enc.on("close", (c) => (c ? no(new Error("a drawing could not be saved")) : ok())));
  for (let k = 0; k < Math.ceil(secs * STEP) + 1; k++) {
    await page.evaluate(([s, t, d, o]) => window.draw(s, t, d, o), [scene, k / STEP, secs, options]);
    const shot = await page.screenshot(scene === "phone" ? { omitBackground: true } : { type: "jpeg", quality: 95 });
    if (!enc.stdin.write(shot)) await new Promise((ok) => enc.stdin.once("drain", ok));
  }
  enc.stdin.end();
  await ended;
  return out;
}
