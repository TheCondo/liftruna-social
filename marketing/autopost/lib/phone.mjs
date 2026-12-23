// A hand holding a phone in a gym, with the real LiftRuna app on its screen.
// The hand was filmed against a plain grey wall with a green phone screen
// (Pexels): the wall becomes a blurred gym clip, the green becomes the app.
// The app side is either one of our own recordings (marketing/footage/clips,
// demo accounts) or a lock screen with a notification worded exactly as the
// app sends it (FitConnect migration 20261113120000_phone_notifications.sql).
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL("../", import.meta.url));
const ffmpeg = () => process.env.FFMPEG_PATH || "ffmpeg";
const W = 1080, H = 1920, FPS = 25;
const SW = 585, SH = 1266; // the app's screen shape, at half the recording size
const src = (f) => pathToFileURL(join(here, f)).href;

// Recordings of the app: where to start and how fast to play them.
export const SCREENS = {
  confirm: { shows: "the trainer's calendar: two booking requests, the trainer taps Confirm", start: 0.4, speed: 1 },
  booking: { shows: "a client picks a free time and asks for the session", start: 0.3, speed: 1.4 },
  plan: { shows: "the trainer builds a plan and gives it to a client", start: 1, speed: 2.2 },
  invite: { shows: "the trainer makes an invite link for a new client", start: 0.4, speed: 1.2 },
  join: { shows: "a new client opens the invite and makes an account", start: 0, speed: 1.8 },
  feed: { shows: "a client posts about a 10k run in the feed", start: 0.5, speed: 1.8 },
  "trainer-home": { shows: "the trainer's home: the week, and what needs an answer", start: 0.2, speed: 1.4 },
  "trainer-page": { shows: "a trainer's public page", start: 0.2, speed: 1.2 },
};

// The only notifications LiftRuna sends today, in its own words.
const when = (date, days, time) => {
  const d = new Date(Date.parse(date) + days * 86_400_000);
  const part = (o) => d.toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
  return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" }).slice(0, 3)} at ${time}`;
};
export const NOTICES = {
  "booking-request": (date) => ["New booking request", `Sam Carter asked for ${when(date, 2, "07:00")}`],
  "booking-confirmed": (date) => ["Booking confirmed", `Reid Strength confirmed ${when(date, 1, "07:00")}`],
  "message-client": () => ["New message", "From Priya Shah"],
  "message-trainer": () => ["New message", "From Jordan Reid"],
};

const card = ([title, body], width) => `<div style="width:${width}px;display:flex;gap:${width * 0.032}px;align-items:center;padding:${width * 0.034}px;border-radius:${width * 0.06}px;background:rgba(246,246,250,.95);color:#111;box-shadow:0 ${width * 0.01}px ${width * 0.05}px rgba(0,0,0,.35)">
<img src="${src("data/app-icon.png")}" style="width:${width * 0.115}px;height:${width * 0.115}px;border-radius:${width * 0.027}px;flex:none"><div style="flex:1;min-width:0;font:500 ${width * 0.043}px/1.25 DMSans"><div style="display:flex;justify-content:space-between;gap:8px"><b style="font-weight:750">${title}</b><span style="color:#777;font-size:.82em">now</span></div>${body}<div style="color:#777;font-size:.82em">from LiftRuna</div></div></div>`;
const page = (body, w, h, bg) => `<!doctype html><meta charset="utf-8"><style>@font-face{font-family:DMSans;src:url(${src("../tiktok/source/dmsans.woff2")});font-weight:100 1000}*{margin:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;background:${bg}}</style>${body}`;

// Pictures this needs, for trending.mjs to photograph in one browser.
export function noticeCard(kind, date, dir, name, width) {
  const h = Math.round(width * 0.27);
  return { w: width + 60, h: h + 60, item: { html: page(`<div style="padding:30px">${card(NOTICES[kind](date), width)}</div>`, width + 60, h + 60, "transparent"), file: join(dir, `${name}.png`), page: join(dir, `${name}.html`) } };
}
export function lockScreen(date, dir, name, time) {
  const day = new Date(Date.parse(date)).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const html = page(`<div style="position:absolute;inset:0;background:radial-gradient(120% 60% at 50% 0,#6d3fd6 0,#2a1a5e 45%,#0a0a18 100%);text-align:center;color:#fff;padding-top:120px"><div style="font:600 30px DMSans;opacity:.9">${day}</div><div style="font:700 132px/1.05 DMSans;letter-spacing:-.02em">${time}</div></div>`, SW, SH, "#0a0a18");
  return { w: SW, h: SH, item: { html, file: join(dir, `${name}.png`), page: join(dir, `${name}.html`) } };
}

function run(args) {
  const r = spawnSync(ffmpeg(), ["-y", "-v", "error", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`FFmpeg failed: ${(r.stderr || String(r.error)).split("\n").slice(-6).join("\n")}`);
}

// What plays on the phone's screen. The recordings have no status bar, so the
// app sits just below the camera notch.
const BAR = 58;
function screenVideo({ screen, lock, notice }, secs, out) {
  const enc = ["-t", String(secs), "-r", String(FPS), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p", out];
  if (screen) {
    const s = SCREENS[screen];
    run(["-ss", String(s.start), "-i", join(here, "../footage/clips", `${screen}.mp4`), "-vf", `setpts=PTS/${s.speed},fps=${FPS},scale=${SW}:${SH - BAR},pad=${SW + 1}:${SH}:0:${BAR}:color=0x080912,crop=${SW - 1}:${SH}:0:0,tpad=stop_mode=clone:stop_duration=20`, ...enc]);
  } else {
    // The notification drops in after most of a second.
    run(["-loop", "1", "-t", String(secs), "-i", lock, "-loop", "1", "-t", String(secs), "-i", notice, "-filter_complex", `[1:v]format=rgba,fade=in:st=0.7:d=0.25:alpha=1[n];[0:v][n]overlay=x=(W-w)/2:y='400-70*pow(max(0,1-(t-0.7)/0.35),2)',scale=${SW - 1}:${SH},fps=${FPS}`, ...enc]);
  }
}

function reader(args, size) {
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

// The straight line through the points, as x = a + b*y (or y = a + b*x).
function line(points) {
  // Leave out the worst quarter (fingers or a reflection over the edge).
  const fit = (ps) => {
    let n = ps.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const [x, y] of ps) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    return [(sy - b * sx) / n, b];
  };
  const [a, b] = fit(points);
  return fit([...points].sort((p, q) => Math.abs(p[1] - a - b * p[0]) - Math.abs(q[1] - a - b * q[0])).slice(0, Math.ceil(points.length * 0.75)));
}

const isGreen = (f, i) => f[i + 1] > 110 && f[i + 1] - Math.max(f[i], f[i + 2]) > 60;

// The four corners of the green screen, from its straight edges.
function corners(f) {
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) if (isGreen(f, (y * W + x) * 3)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 - x0 < 100) return null;
  const w = x1 - x0, h = y1 - y0, L = [], R = [], T = [], B = [];
  const scan = (x, y, dx, dy, max) => { for (let k = 0; k < max; k++, x += dx, y += dy) if (x >= 0 && y >= 0 && x < W && y < H && isGreen(f, (y * W + x) * 3)) return [x, y]; return null; };
  for (let k = 0.15; k <= 0.85; k += 0.02) {
    const y = Math.round(y0 + h * k);
    const l = scan(x0 - 8, y, 1, 0, w >> 1), r = scan(x1 + 8, y, -1, 0, w >> 1);
    if (l) L.push([y, l[0]]); if (r) R.push([y, r[0] + 1]);
  }
  for (let k = 0.12; k <= 0.88; k += 0.02) {
    const x = Math.round(x0 + w * k);
    const b = scan(x, y1 + 8, 0, -1, h >> 2); if (b) B.push([x, b[1] + 1]);
    if (k < 0.2 || k > 0.8) { const t = scan(x, y0 - 8, 0, 1, h >> 2); if (t) T.push([x, t[1]]); }
  }
  const l = line(L), r = line(R), t = line(T), b = line(B);
  const meet = (v, z) => { const y = (z[0] + z[1] * v[0]) / (1 - z[1] * v[1]); return [v[0] + v[1] * y, y]; };
  return [meet(l, t), meet(r, t), meet(r, b), meet(l, b)];
}

// The map from the picture back to the app's screen (unit square).
function inverseMap([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  return [e - y0 * h, x0 * h - b, b * y0 - x0 * e, y0 * g - d, a - x0 * g, x0 * d - a * y0, d * h - e * g, b * g - a * h, a * e - b * d];
}

const ramp = (v, lo, hi) => (v <= lo ? 0 : v >= hi ? 1 : (v - lo) / (hi - lo));

// How much of each point is hand or phone (0 to 255) and not the wall. Skin is
// warmer than the wall and the phone is darker. Pale patches inside the hand
// are filled in: only wall that reaches the picture's left side counts.
const solid = new Uint8Array(W * H), wall = new Uint8Array(W * H), todo = new Int32Array(W * H);
function cutOut(f) {
  for (let p = 0, i = 0; p < solid.length; p++, i += 3) {
    const r = f[i], g = f[i + 1], b = f[i + 2], hi = Math.max(r, g, b);
    solid[p] = 255 * Math.max(ramp(r - b, 5, 18), ramp(g - Math.max(r, b), 12, 30), ramp(-hi, -118, -88));
    wall[p] = 0;
  }
  let n = 0;
  const add = (p) => { if (!wall[p] && solid[p] < 250) { wall[p] = 1; todo[n++] = p; } };
  for (let y = 0; y < H; y++) add(y * W);
  while (n) {
    const p = todo[--n], x = p % W;
    if (x) add(p - 1); if (x < W - 1) add(p + 1); if (p >= W) add(p - W); if (p < W * (H - 1)) add(p + W);
  }
  for (let p = 0; p < solid.length; p++) if (!wall[p]) solid[p] = 255;
}

// Makes the whole shot, as a silent video.
export async function phoneShot({ hand, room, screen, lock, notice, secs, dir, name, slide = false }) {
  const inner = join(dir, `${name}-screen.mp4`), out = join(dir, `${name}.mp4`);
  screenVideo({ screen, lock, notice }, secs, inner);
  const n = Math.round(secs * FPS), size = W * H * 3, sw = SW - 1;
  const front = reader(["-ss", "1", "-t", String(secs), "-i", hand, "-vf", `crop=${slide ? "1180:2098:450:770" : "880:1564:620:1080"},scale=${W}:${H},fps=${FPS}`], size);
  const back = reader(["-stream_loop", "-1", "-t", String(secs + 1), "-i", room, "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=11,eq=brightness=-0.04,fps=${FPS}`], size);
  const app = reader(["-i", inner], sw * SH * 3);
  const enc = spawn(ffmpeg(), ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-r", String(FPS), "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "15", "-pix_fmt", "yuv420p", out], { stdio: ["pipe", "inherit", "inherit"] });
  const ended = new Promise((ok, no) => enc.on("close", (c) => (c ? no(new Error("phone shot could not be saved")) : ok())));
  let quad = null;
  for (let k = 0; k < n; k++) {
    const [f, g, s] = [await front.next(), await back.next(), await app.next()];
    if (!f || !g || !s) throw new Error("phone shot: a clip had no pictures");
    const q = corners(f) ?? quad;
    if (!q) throw new Error("phone shot: no green screen found");
    // A little smoothing keeps the app steady on the phone.
    quad = quad ? quad.map((p, i) => p.map((v, j) => v * 0.45 + q[i][j] * 0.55)) : q;
    const m = inverseMap(quad), o = Buffer.allocUnsafe(size);
    cutOut(f);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 3) {
      const r = f[i], gr = f[i + 1], b = f[i + 2];
      const spill = gr - Math.max(r, b);
      const green = ramp(spill, 12, 60);
      const keep = solid[y * W + x] / 255;
      const cg = spill > 0 ? Math.max(r, b) : gr;
      let p0 = g[i] + (r - g[i]) * keep, p1 = g[i + 1] + (cg - g[i + 1]) * keep, p2 = g[i + 2] + (b - g[i + 2]) * keep;
      if (green > 0) {
        const z = m[6] * x + m[7] * y + m[8];
        let u = (m[0] * x + m[1] * y + m[2]) / z * sw - 0.5, v = (m[3] * x + m[4] * y + m[5]) / z * SH - 0.5;
        u = u < 0 ? 0 : u > sw - 1.01 ? sw - 1.01 : u; v = v < 0 ? 0 : v > SH - 1.01 ? SH - 1.01 : v;
        const ui = u | 0, vi = v | 0, fu = u - ui, fv = v - vi, j = (vi * sw + ui) * 3, jd = j + sw * 3;
        const at = (c) => (s[j + c] * (1 - fu) + s[j + 3 + c] * fu) * (1 - fv) + (s[jd + c] * (1 - fu) + s[jd + 3 + c] * fu) * fv;
        p0 += (at(0) - p0) * green; p1 += (at(1) - p1) * green; p2 += (at(2) - p2) * green;
      }
      o[i] = p0; o[i + 1] = p1; o[i + 2] = p2;
    }
    if (!enc.stdin.write(o)) await new Promise((ok) => enc.stdin.once("drain", ok));
  }
  enc.stdin.end(); front.stop(); back.stop(); app.stop();
  await ended;
  return out;
}
