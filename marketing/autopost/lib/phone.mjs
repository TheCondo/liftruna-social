// The real LiftRuna app on a phone in real footage. Each clip (Pexels) was
// filmed with a green phone screen in a real place, so the hands, the light
// and the background are genuine; only the screen is replaced. Where the
// screen is in every frame was worked out once (track-phones.mjs) and is kept
// in data/phone-tracks.json.
// The app side is either one of our own recordings (marketing/footage/clips,
// demo accounts) or a lock screen with a notification worded exactly as the
// app sends it (FitConnect migration 20261113120000_phone_notifications.sql).
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL("../", import.meta.url));
const ffmpeg = () => process.env.FFMPEG_PATH || "ffmpeg";
export const W = 1080, H = 1920, FPS = 25;
const SW = 720; // width the app is drawn at before it goes on the phone

// The clips: how each is framed upright, how tall its screen is for its width,
// how bright the app looks in that light, and the part a swipe picture uses.
export const PHONES = {
  court: { shows: "an athlete holding a phone on an indoor sports court, seen over the shoulder", frame: "crop=1215:2160:'max(0,1660-205*t)':0", tall: 16 / 9, light: 0.86, textTop: 70, grade: "eq=gamma=1.2:contrast=1.06" },
  pov: { shows: "looking down at your own phone and tapping it, sitting in jeans and a jumper", frame: "transpose=1,transpose=1,crop=1300:2311:365:330", tall: 2.164, light: 1, textTop: 150, slideY: 330, despill: true },
  road: { shows: "a phone held up on a path in a park", frame: "null", tall: 2.164, light: 1, textTop: 130, slideY: 110 },
};
export const frameFilter = (phone) => `fps=${FPS},${PHONES[phone].frame},scale=${W}:${H}:flags=lanczos,setsar=1`;
export const usableSeconds = (phone) => tracks()[phone].length / FPS;
let trackData;
const tracks = () => (trackData ??= JSON.parse(readFileSync(join(here, "data/phone-tracks.json"), "utf8")));
const src = (f) => pathToFileURL(join(here, f)).href;

// Recordings of the app: where to start and how fast to play them.
export const SCREENS = {
  confirm: { shows: "the trainer's calendar: two booking requests, the trainer taps Confirm", start: 0.4, speed: 1 },
  booking: { shows: "a client picks a free time and asks for the session", start: 1.95, speed: 0.9 },
  plan: { shows: "the trainer builds a plan and gives it to a client", start: 1, speed: 2.2 },
  invite: { shows: "the trainer makes an invite link for a new client", start: 0.4, speed: 1.2 },
  join: { shows: "a new client opens the invite and makes an account", start: 0, speed: 1.8 },
  feed: { shows: "a client posts about a 10k run in the feed", start: 0.5, speed: 1.8 },
  "trainer-home": { shows: "the trainer's home: the week, and what needs an answer", start: 0.2, speed: 1.4 },
  "trainer-page": { shows: "a trainer's public page", start: 0.2, speed: 1.2 },
};

// The only notifications LiftRuna sends today, in its own words.
const when = (date, days, time) => {
  let d = new Date(Date.parse(date) + days * 86_400_000);
  // Nobody books a 7am on Christmas Day, Boxing Day or New Year's Day.
  while (["12-25", "12-26", "01-01"].includes(d.toISOString().slice(5, 10))) d = new Date(d.getTime() + 86_400_000);
  const part = (o) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" }).slice(0, 3)} at ${time}`;
};
export const NOTICES = {
  "booking-request": (date) => ["New booking request", `Sam Carter asked for ${when(date, 2, "07:00")}`],
  "booking-confirmed": (date) => ["Booking confirmed", `Reid Strength confirmed ${when(date, 1, "07:00")}`],
  "message-client": () => ["New message", "From Priya Shah"],
  "message-trainer": () => ["New message", "From Jordan Reid"],
};

const card = ([title, body], width) => `<div style="width:${width}px;display:flex;gap:${width * 0.032}px;align-items:center;padding:${width * 0.034}px;border-radius:${width * 0.06}px;background:rgba(238,238,243,.9);color:#111;box-shadow:0 ${width * 0.01}px ${width * 0.05}px rgba(0,0,0,.35)">
<img src="${src("data/app-icon.png")}" style="width:${width * 0.115}px;height:${width * 0.115}px;border-radius:${width * 0.027}px;flex:none"><div style="flex:1;min-width:0;font:500 ${width * 0.043}px/1.25 DMSans"><div style="display:flex;justify-content:space-between;gap:8px"><b style="font-weight:750">${title}</b><span style="color:#777;font-size:.82em">now</span></div>${body}<div style="color:#777;font-size:.82em">from LiftRuna</div></div></div>`;
const page = (body, w, h, bg) => `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:DMSans;src:url(${src("../tiktok/source/dmsans.woff2")});font-weight:100 1000}*{margin:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;background:${bg}}</style>${body}`;

// Pictures this needs, for trending.mjs to photograph in one browser.
export function noticeCard(kind, date, dir, name, width) {
  const h = Math.round(width * 0.27);
  return { w: width + 60, h: h + 60, item: { html: page(`<div style="padding:30px">${card(NOTICES[kind](date), width)}</div>`, width + 60, h + 60, "transparent"), file: join(dir, `${name}.png`), page: join(dir, `${name}.html`) } };
}
export function lockScreen(date, dir, name, time, phone, wallpaper) {
  const SH = Math.round(SW * PHONES[phone].tall), k = SW / 585;
  const day = new Date(Date.parse(date)).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const html = page(`<div style="position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.25),rgba(0,0,0,.05) 40%,rgba(0,0,0,.35)),url(${pathToFileURL(wallpaper).href}) center/cover;text-align:center;color:#fff;padding-top:${Math.round(SH * 0.095)}px"><div style="font:600 ${30 * k}px DMSans;opacity:.9">${day}</div><div style="font:700 ${132 * k}px/1.05 DMSans;letter-spacing:-.02em">${time}</div></div>`, SW, SH, "#0a0a18");
  return { w: SW, h: SH, item: { html, file: join(dir, `${name}.png`), page: join(dir, `${name}.html`) } };
}

function run(args) {
  const r = spawnSync(ffmpeg(), ["-y", "-v", "error", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`FFmpeg failed: ${(r.stderr || String(r.error)).split("\n").slice(-6).join("\n")}`);
}

// What plays on the phone's screen. The recordings have no status bar, so on
// a phone with a notch the app sits just below it; on the older phone the
// bottom of the app is cut instead of squashing it.
export function screenVideo({ screen, lock, notice, tall }, secs, out) {
  const SH = Math.round(SW * tall / 2) * 2, bar = tall > 2 ? Math.round(SH * 0.045) : 0;
  const enc = ["-t", String(secs), "-r", String(FPS), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "8", "-pix_fmt", "yuv444p", out];
  if (screen && notice) {
    // The notification lands, then it is tapped and the app opens.
    const wait = 2.6, one = `${out}-lock.mkv`, two = `${out}-app.mkv`;
    screenVideo({ lock, notice, tall }, wait + 0.2, one); screenVideo({ screen, tall }, secs - wait, two);
    run(["-i", one, "-i", two, "-filter_complex", `xfade=transition=fade:duration=0.2:offset=${wait}`, ...enc]);
  } else if (screen) {
    const s = SCREENS[screen];
    const size = tall > 2 ? `scale=${SW}:${SH - bar}:flags=lanczos` : `scale=${SW}:-2:flags=lanczos,crop=${SW}:${SH}:0:0`;
    run(["-ss", String(s.start), "-i", join(here, "../footage/clips", `${screen}.mp4`), "-vf", `setpts=PTS/${s.speed},fps=${FPS},${size},pad=${SW}:${SH}:0:${bar}:color=0x080912,tpad=stop_mode=clone:stop_duration=20`, ...enc]);
  } else {
    // The notification drops in after a second.
    run(["-loop", "1", "-t", String(secs), "-i", lock, "-loop", "1", "-t", String(secs), "-i", notice, "-filter_complex", `[1:v]format=rgba,fade=in:st=1:d=0.2:alpha=1[n];[0:v]scale=${SW}:${SH}[l];[l][n]overlay=x=(W-w)/2:y='H*0.3-90*pow(max(0,1-(t-1)/0.35),2)',fps=${FPS}`, ...enc]);
  }
  return SH;
}

export function reader(args, size) {
  const p = spawn(ffmpeg(), ["-v", "error", ...args, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { stdio: ["ignore", "pipe", "ignore"] });
  const it = p.stdout[Symbol.asyncIterator]();
  let held = [], have = 0, last = null;
  return {
    async next() {
      while (have < size) {
        const { value, done } = await it.next();
        if (done) return last;
        held.push(value); have += value.length;
      }
      const all = Buffer.concat(held, have);
      last = all.subarray(0, size); held = [all.subarray(size)]; have -= size;
      return last;
    },
    stop() { p.stdout.destroy(); p.kill(); },
  };
}

// The map from the picture back to the app's screen (unit square).
function inverseMap([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return [e - y0 * h, x0 * h - b, b * y0 - x0 * e, y0 * g - d, a - x0 * g, x0 * d - a * y0, d * h - e * g, b * g - a * h, a * e - b * d];
}

const ramp = (v, lo, hi) => (v <= lo ? 0 : v >= hi ? 1 : (v - lo) / (hi - lo));

// Makes the whole shot, as a silent video.
export async function phoneShot({ file, phone, screen, lock, notice, secs, dir, name, from = 0 }) {
  const P = PHONES[phone], T = tracks()[phone], inner = join(dir, `${name}-screen.mkv`), out = join(dir, `${name}.mkv`);
  const SH = screenVideo({ screen, lock, notice, tall: P.tall }, secs, inner);
  const n = Math.round(secs * FPS), size = W * H * 3, first = Math.round(from * FPS);
  if (first + n > T.length) throw new Error(`phone shot: ${phone} has only ${(T.length / FPS).toFixed(1)}s`);
  const front = reader(["-i", file, "-vf", `${frameFilter(phone)},trim=start_frame=${first},setpts=PTS-STARTPTS`, "-frames:v", String(n)], size);
  const app = reader(["-i", inner], SW * SH * 3);
  const enc = spawn(ffmpeg(), ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "8", "-pix_fmt", "yuv420p", out], { stdio: ["pipe", "inherit", "inherit"] });
  const ended = new Promise((ok, no) => enc.on("close", (c) => (c ? no(new Error("phone shot could not be saved")) : ok())));
  for (let k = 0; k < n; k++) {
    const f = await front.next(), s = await app.next();
    if (!f || !s) throw new Error("phone shot: a clip had no pictures");
    const o = Buffer.from(f), { q, ref: [spill0, green0, low0] } = T[first + k], m = inverseMap(q);
    // The green screen lights up nearby fingers: take that tint out.
    if (P.despill) for (let i = 0; i < size; i += 3) { const most = (f[i] + f[i + 2]) / 2 + 3; if (f[i + 1] > most) o[i + 1] = most; }
    const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 8), x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)) + 8), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 8), y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)) + 8);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const z = m[6] * x + m[7] * y + m[8], uu = (m[0] * x + m[1] * y + m[2]) / z, vv = (m[3] * x + m[4] * y + m[5]) / z;
      if (uu < -0.015 || uu > 1.015 || vv < -0.01 || vv > 1.01) continue;
      const i = (y * W + x) * 3, r = f[i], g = f[i + 1], b = f[i + 2], hi = Math.max(r, b), spill = g - hi;
      if (spill <= 0) continue;
      const on = ramp(spill / spill0, 0.1, 0.5);
      // What is left of the hand or the phone's edge once the green is out.
      const e0 = r, e1 = P.despill ? (r + b) / 2 : hi, e2 = b;
      let u = uu * SW - 0.5, v = vv * SH - 0.5;
      u = u < 0 ? 0 : u > SW - 1.01 ? SW - 1.01 : u; v = v < 0 ? 0 : v > SH - 1.01 ? SH - 1.01 : v;
      const ui = u | 0, vi = v | 0, fu = u - ui, fv = v - vi, j = (vi * SW + ui) * 3, jd = j + SW * 3;
      // The glass: the room's light falling on it, and its reflections.
      const shade = Math.min(1.12, Math.max(0.7, g / green0)) * P.light, shine = Math.max(0, Math.min(r, b) - low0 - 4) * 0.8 + 7;
      for (let c = 0; c < 3; c++) {
        const px = (s[j + c] * (1 - fu) + s[j + 3 + c] * fu) * (1 - fv) + (s[jd + c] * (1 - fu) + s[jd + 3 + c] * fu) * fv;
        const e = c === 0 ? e0 : c === 1 ? e1 : e2;
        o[i + c] = Math.min(255, e * (1 - on) + (px * shade + shine) * on);
      }
    }
    if (!enc.stdin.write(o)) await new Promise((ok) => enc.stdin.once("drain", ok));
  }
  enc.stdin.end(); front.stop(); app.stop();
  await ended;
  return out;
}
