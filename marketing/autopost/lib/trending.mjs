// Trend-style posts (Connor, 23 Dec 2026): what breaks out in fitness on
// Instagram and TikTok is real gym footage with one plain caption, usually a
// kind joke between coach and client. No designed graphics. And every video is
// about LiftRuna (Connor, 23 Dec 2026): the app on a phone in a gym, or a real
// LiftRuna notification landing while someone trains.
//
// Every day a scheduled Claude task looks at what is breaking out (vidIQ),
// writes posts in those formats in our own words and leaves them with the
// Worker (trends-upload.mjs). The evening job turns them into videos and
// photo swipe posts here. When there is nothing fresh, data/trend-bank.json
// (same style, not tied to a day) is used.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { pickMusic } from "./music.mjs";
import { FPS, NOTICES, PHONES, SCREENS, usableSeconds, lockScreen, noticeCard, phoneShot, screenVideo } from "./phone.mjs";
import { DRAWINGS, FACES, HOLE, closeCartoon, drawScene } from "./cartoon.mjs";
import { instagramTags } from "./hashtags.mjs";
import { labels, choose } from "./results.mjs";
import { check } from "./safety.mjs";

const here = fileURLToPath(new URL("../", import.meta.url));
const read = (f) => JSON.parse(readFileSync(join(here, "data", f), "utf8"));
export const clips = () => read("clips.json").clips;
export const bankPosts = () => read("trend-bank.json").posts;
const W = 1080, H = 1920, SLIDE = 1350;
export const STYLES = ["box", "outline", "serif", "doodle"];
const ffmpeg = () => process.env.FFMPEG_PATH || "ffmpeg";
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]).replaceAll("\n", "<br>");

const COACH = new Set(["confirm", "plan", "invite", "trainer-home", "booking-request", "message-client"]);
const CLIENT = new Set(["booking", "join", "booking-confirmed", "message-trainer"]);

// What is wrong with a trend post, as a list (empty = fine).
// { format: "video"|"carousel", style, audience, beats, caption, inspiredBy }
// A beat is one of:
//   { text, clip, notice? }    real footage, with a notification dropping in
//   { text, phone, screen }    the app on a phone in real footage (lib/phone.mjs)
//   { text, phone, notice }    a notification on the phone's lock screen
//   { text, phone, notice, screen }   the notification, then the app opens
//   { text, draw }             a cartoon scene (lib/cartoon.mjs); draw "chat" also needs lines
//   { text, draw: "phone", who, screen and/or notice }   a character holding the real app
// A post is all real footage or all cartoon (style "doodle"), never a mix.
// Without text a beat keeps the words of the one before. secs and at (where a
// clip starts) are optional.
export function problems(p) {
  const out = [];
  const known = clips();
  if (!["video", "carousel"].includes(p?.format)) out.push("format must be video or carousel");
  if (!STYLES.includes(p?.style)) out.push(`style must be one of ${STYLES.join(", ")}`);
  if (!["trainers", "everyone"].includes(p?.audience)) out.push("audience must be trainers or everyone");
  const beats = Array.isArray(p?.beats) ? p.beats : [];
  const [min, max] = p?.format === "carousel" ? [3, 7] : [3, 5];
  if (beats.length < min || beats.length > max) out.push(`${p?.format} needs ${min} to ${max} beats`);
  let words = "";
  for (const b of beats) {
    if (b?.text === undefined && b !== beats[0] && p.format === "video") { /* keeps the words before */ }
    else if (typeof b?.text !== "string" || !b.text.trim() || b.text.length > 110) out.push(`beat text must be 1 to 110 characters: ${b?.text}`);
    if ([b?.clip, b?.phone, b?.draw].filter(Boolean).length !== 1) out.push("a beat needs one of clip, phone or draw");
    if (Boolean(b?.draw) !== (p.style === "doodle")) out.push("cartoon scenes and the doodle style go together, in every beat");
    if (b?.draw && p.format !== "video") out.push("cartoons are videos only");
    if (b?.draw && b.draw !== "phone" && !DRAWINGS[b.draw]) out.push(`unknown drawing: ${b.draw}`);
    if (b?.draw && b.text?.length > 70) out.push(`text over a cartoon must be at most 70 characters: ${b.text}`);
    words = b?.text ?? words;
    if (b?.draw === "phone" && words.length > 36) out.push(`text over a drawn phone (its own or carried on) must be at most 36 characters: ${words}`);
    if (b?.draw === "phone" && !["client", "coach"].includes(b.who)) out.push("a drawn phone needs who: client or coach");
    if (b?.draw && b.draw !== "phone" && (b.screen || b.notice)) out.push("a drawn scene shows the app only through draw: phone");
    if (b?.draw === "phone" && b.face && !FACES.includes(b.face)) out.push(`unknown face: ${b.face}`);
    if (b?.draw === "chat" && !(Array.isArray(b.lines) && b.lines.length >= 2 && b.lines.length <= 5 && b.lines.every((l) => ["me", "them"].includes(l?.[0]) && typeof l[1] === "string" && l[1].length > 0 && l[1].length <= 42))) out.push("a chat needs 2 to 5 lines of [me or them, at most 42 characters]");
    if (b?.draw === "chat" && b.moods?.some((m) => !FACES.includes(m))) out.push("a chat has an unknown mood");
    if (b?.clip && !known[b.clip]) out.push(`unknown clip: ${b.clip}`);
    if (b?.clip && b.screen) out.push("a screen needs a phone");
    if (b?.phone && b.text?.length > 60) out.push(`text over a phone must be at most 60 characters: ${b.text}`);
    if (b?.phone && !PHONES[b.phone]) out.push(`unknown phone: ${b.phone}`);
    if (b?.phone && p.format === "carousel" && PHONES[b.phone]?.slideY === undefined) out.push(`${b.phone} is for videos only`);
    if (b?.phone && (b.at ?? 0) + (b.secs ?? 0) > 7) out.push("a phone shot can use at most the first 7 seconds");
    if (b?.secs !== undefined && !(b.secs >= 2 && b.secs <= 7)) out.push("secs must be 2 to 7");
    if (b?.clip?.startsWith("phone-")) out.push("phone clips are used through phone, not clip");
    if (b?.screen && !SCREENS[b.screen]) out.push(`unknown app screen: ${b.screen}`);
    if (b?.notice && !NOTICES[b.notice]) out.push(`unknown notice: ${b.notice}`);
    if ((b?.phone || b?.draw === "phone") && !b.screen && !b.notice) out.push("a phone needs a screen or a notice");
    if (b?.clip === "wheelchair-press" && p.sincere !== true) out.push("wheelchair-press is for sincere posts only (sincere: true)");
  }
  for (const b of beats) {
    // Whose screen it is, and what a notification opens, as in the real app.
    if (b?.draw === "phone" && b.who === "client" && (COACH.has(b.screen) || COACH.has(b.notice))) out.push(`${b.screen ?? b.notice} is the coach's: who must be coach`);
    if (b?.draw === "phone" && b.who === "coach" && (CLIENT.has(b.screen) || CLIENT.has(b.notice))) out.push(`${b.screen ?? b.notice} is the client's: who must be client`);
    if (b?.screen && b?.notice && !(b.notice === "booking-request" && ["confirm", "trainer-home"].includes(b.screen))) out.push(`${b.notice} does not open ${b.screen}`);
  }
  if (/\b(track|log)(s|ging|ing)?\b[^.\n]{0,20}\b(training|workouts?|progress|sets|lifts)\b/i.test([p?.caption, ...beats.map((b) => b?.text)].join("\n"))) out.push("says members can track training, which is not open yet");
  if (!beats.some((b) => b?.screen || b?.notice)) out.push("every post must show the app: a screen or a notice");
  if (!/liftruna/i.test(p?.caption ?? "")) out.push("the caption must mention LiftRuna");
  if (typeof p?.caption !== "string" || p.caption.length < 20 || p.caption.length > 700) out.push("caption must be 20 to 700 characters");
  out.push(...check([p?.caption, ...beats.flatMap((b) => [b?.text, ...(Array.isArray(b?.lines) ? b.lines.map((l) => l?.[1]) : [])])].join("\n")));
  return out;
}

// A shot of the app on a phone, made once for each use.
async function phoneBeat(b, i, { date, dir, secs, from = b.at ?? 0 }) {
  const base = { file: await clipFile(`phone-${b.phone}`), phone: b.phone, screen: b.screen, secs, from, dir, name: `phone-${i}` };
  if (!b.notice) return phoneShot(base);
  // A photo behind the clock, like on anyone's phone.
  const wallpaper = join(dir, `wallpaper-${i}.jpg`);
  run(["-ss", "1", "-i", await clipFile("neon-gym"), "-frames:v", "1", "-q:v", "2", wallpaper]);
  const lock = lockScreen(date, dir, `lock-${i}`, b.time ?? "06:45", b.phone, wallpaper), card = noticeCard(b.notice, date, dir, `card-${i}`, 650);
  for (const x of [lock, card]) await shoot([x.item], { w: x.w, h: x.h, transparent: true });
  return phoneShot({ ...base, lock: lock.item.file, notice: card.item.file });
}

// A cartoon shot. When a character holds the phone, the real app plays behind
// the hole in the drawing.
async function drawnBeat(b, i, { date, dir, secs }) {
  const drawn = await drawScene({ scene: b.draw, secs, options: { lines: b.lines, moods: b.moods, who: b.who, face: b.face, night: b.night }, dir, name: `drawn-${i}` });
  if (b.draw !== "phone") return drawn;
  const inner = join(dir, `app-${i}.mkv`), out = join(dir, `drawn-app-${i}.mkv`), tall = HOLE.h / HOLE.w;
  let lock, notice;
  if (b.notice) {
    const wallpaper = join(dir, `wallpaper-${i}.jpg`);
    run(["-f", "lavfi", "-i", "gradients=s=720x1560:c0=0x4b35c9:c1=0xff8f7a:x0=0:y0=0:x1=720:y1=1560:d=1", "-frames:v", "1", "-q:v", "2", wallpaper]);
    const l = lockScreen(date, dir, `lock-${i}`, b.time ?? "06:45", "pov", wallpaper), c = noticeCard(b.notice, date, dir, `card-${i}`, 650);
    for (const x of [l, c]) await shoot([x.item], { w: x.w, h: x.h, transparent: true });
    lock = l.item.file; notice = c.item.file;
  }
  screenVideo({ screen: b.screen, lock, notice, tall }, secs, inner);
  run(["-i", drawn, "-i", inner, "-filter_complex", `color=black:s=${W}x${H}:r=${FPS}:d=${secs}[k];[1:v]scale=${HOLE.w}:${HOLE.h}:flags=lanczos,setsar=1[s];[k][s]overlay=${HOLE.x}:${HOLE.y}[a];[0:v]fps=${FPS}[d];[a][d]overlay=0:0,format=yuv420p[v]`, "-map", "[v]", "-t", String(secs), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "8", out]);
  return out;
}

async function clipFile(name) {
  const file = join(here, "footage", `${name}.mp4`);
  if (existsSync(file)) return file;
  mkdirSync(join(here, "footage"), { recursive: true });
  const res = await fetch(clips()[name].url);
  if (!res.ok) throw new Error(`clip ${name}: HTTP ${res.status}`);
  writeFileSync(`${file}.part`, Buffer.from(await res.arrayBuffer()));
  renameSync(`${file}.part`, file);
  return file;
}

// The caption the way people type it in the apps: a white label, white text
// with a black edge, or a plain serif. Kept clear of the apps' own buttons.
function textHtml(text, style, { w, h, top, photo, tag = true, dark = false }) {
  const size = text.length > 80 ? 52 : text.length > 45 ? 58 : 64;
  const looks = {
    box: `font:700 ${size}px/1.42 DMSans;color:#000;letter-spacing:-.01em`,
    outline: `font:800 ${size}px/1.22 DMSans;color:#fff;-webkit-text-stroke:${Math.round(size / 6)}px #000;paint-order:stroke fill;letter-spacing:-.005em`,
    doodle: `font:800 ${size + 26}px/1.08 Bricolage;letter-spacing:-.015em;paint-order:stroke fill;${dark ? "color:#fff;-webkit-text-stroke:14px #1b1a24" : "color:#1b1a24;-webkit-text-stroke:14px #fff"}`,
    serif: `font:500 ${size + 10}px/1.16 SourceSerif;color:#fff;letter-spacing:-.025em;text-shadow:0 2px 14px rgba(0,0,0,.6),0 0 3px rgba(0,0,0,.45)`,
  };
  const inner = style === "box" ? `<span style="background:#fff;border-radius:18px;padding:.13em .42em .17em;-webkit-box-decoration-break:clone;box-decoration-break:clone">${esc(text)}</span>` : esc(text);
  const src = (f) => pathToFileURL(join(here, f)).href;
  return `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:DMSans;src:url(${src("../tiktok/source/dmsans.woff2")});font-weight:100 1000}
@font-face{font-family:Bricolage;src:url(${src("../tiktok/source/bricolage.woff2")});font-weight:200 800}
@font-face{font-family:SourceSerif;src:url(${src("fonts/source-serif-4-latin-500-normal.woff2")});font-weight:500}
*{margin:0;box-sizing:border-box}html,body{width:${w}px;height:${h}px;overflow:hidden;background:${photo ? `#111 url(${photo}) center/cover` : "transparent"}}
p{position:absolute;left:90px;right:90px;top:${top}px;text-align:center;text-wrap:balance;${looks[style]}}
small{position:absolute;left:0;right:0;bottom:${photo ? 44 : 420}px;text-align:center;font:700 28px DMSans;color:rgba(255,255,255,.82);text-shadow:0 1px 6px rgba(0,0,0,.7)}
</style><p>${inner}</p>${tag ? "<small>LiftRuna</small>" : ""}`;
}

async function shoot(items, { w, h, transparent }) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    for (const { html, file, page: htmlFile } of items) {
      writeFileSync(htmlFile, html);
      await page.goto(pathToFileURL(htmlFile).href);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot(transparent ? { path: file, omitBackground: true } : { path: file, type: "jpeg", quality: 92 });
    }
  } finally {
    await browser.close();
  }
}

function run(args) {
  const r = spawnSync(ffmpeg(), ["-y", "-v", "error", ...args], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`FFmpeg failed: ${(r.stderr || String(r.error)).split("\n").slice(-6).join("\n")}`);
}

// Long enough to read and to watch what happens in the shot.
export const beatSeconds = (b) => b.secs ?? DRAWINGS[b.draw]?.best ?? (b.screen && b.notice ? 6.8 : b.screen ? 5.2 : Math.min(5, Math.max(b.notice ? 3.8 : 3.4, 1.6 + (b.text ?? "").split(/\s+/).length * 0.3)));

// The day a post is for: notifications carry real dates.
const dayOf = (post) => /^\d{4}-\d{2}-\d{2}/.exec(post.id ?? "")?.[0] ?? new Date().toISOString().slice(0, 10);

export async function trendVideo(post, dir) {
  const date = dayOf(post), n = post.beats.length;
  const secs = post.beats.map((b) => Math.round(FPS * Math.min(beatSeconds(b), b.phone ? usableSeconds(b.phone) - (b.at ?? 0) : 9)) / FPS);
  const total = secs.reduce((x, y) => x + y, 0);
  // The words of each beat, carried on where a beat has none of its own.
  let said = "";
  const texts = post.beats.map((b, i) => { said = b.text ?? said; const top = b.draw ? (b.draw === "phone" ? 110 : 230) : b.phone ? PHONES[b.phone].textTop : { low: 1080, top: 170 }[clips()[b.clip]?.textAt] ?? 330; return { html: textHtml(said, post.style, { w: W, h: H, top, tag: false, dark: Boolean(b.night || DRAWINGS[b.draw]?.dark) }), file: join(dir, `text-${i}.png`), page: join(dir, `text-${i}.html`) }; });
  await shoot(texts, { w: W, h: H, transparent: true });
  // Each shot is made on its own first (kept nearly lossless), which keeps the
  // memory low with 4K footage, then all are joined and saved once.
  const shots = [];
  for (const [i, b] of post.beats.entries()) {
    const file = join(dir, `shot-${i}.mkv`), t = String(secs[i]);
    const made = b.draw ? await drawnBeat(b, i, { date, dir, secs: secs[i] }) : b.phone ? await phoneBeat(b, i, { date, dir, secs: secs[i] }) : await clipFile(b.clip);
    const card = b.clip && b.notice ? noticeCard(b.notice, date, dir, `card-${i}`, 940) : null;
    if (card) await shoot([card.item], { w: card.w, h: card.h, transparent: true });
    const grade = b.phone ? PHONES[b.phone].grade ?? "null" : "null";
    run([...(b.phone || b.draw ? [] : ["-stream_loop", "-1", "-ss", String(b.at ?? clips()[b.clip].from ?? 0)]), "-t", t, "-i", made, "-i", texts[i].file, ...(card ? ["-loop", "1", "-t", t, "-i", card.item.file] : []), "-filter_complex",
      `[0:v]fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,${grade}${b.draw ? "" : ",noise=alls=3:allf=t"},format=yuv420p[c];[c][1:v]overlay=0:0${card ? `[t];[2:v]format=rgba,fade=in:st=0.8:d=0.2:alpha=1[k];[t][k]overlay=x=(W-w)/2:y='130-160*pow(max(0,1-(t-0.8)/0.35),2)'` : ""}[v]`,
      "-map", "[v]", "-frames:v", String(Math.round(secs[i] * FPS)), "-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "10", file]);
    shots.push(file);
  }
  await closeCartoon();
  const track = await pickMusic(post);
  const inputs = [...shots.flatMap((f) => ["-i", f]), ...(track ? ["-ss", String(track.start), "-stream_loop", "-1", "-i", track.file] : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"])];
  const parts = [`${shots.map((_, i) => `[${i}:v]`).join("")}concat=n=${n}:v=1:a=0[v]`, track
    ? `[${n}:a]aresample=44100,atrim=0:${total},loudnorm=I=-18:TP=-2,aresample=44100,afade=t=in:d=0.2,afade=t=out:st=${(total - 0.8).toFixed(2)}:d=0.8[a]`
    : `[${n}:a]atrim=0:${total}[a]`];
  const out = join(dir, "video.mp4");
  // Sharp, but under the 20 MB Telegram accepts from a link.
  run([...inputs, "-filter_complex", parts.join(";"), "-map", "[v]", "-map", "[a]", "-t", String(total), "-c:v", "libx264", "-profile:v", "high", "-preset", "medium", "-crf", "18", "-maxrate", "8M", "-bufsize", "16M", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]);
  const cover = join(dir, "slide-1.jpg");
  run(["-ss", "0.5", "-i", out, "-frames:v", "1", "-q:v", "2", cover]);
  return { file: out, seconds: Math.round(total), files: [cover] };
}

// A swipe post: real stills, one line on each.
export async function trendSlides(post, dir) {
  const items = [];
  for (const [i, b] of post.beats.entries()) {
    const photo = join(dir, `photo-${i + 1}.jpg`);
    // A later moment when a clip is used twice, so no two slides are the same.
    const used = b.clip ? post.beats.slice(0, i).filter((x) => x.clip === b.clip).length : 0;
    // For the app, "at" is the moment of its recording to show.
    const at = b.clip ? b.at ?? 2 + used * 3 : b.at ?? (b.screen ? 3 : 1.6);
    const from = b.clip ? await clipFile(b.clip) : await phoneBeat(b, i, { date: dayOf(post), dir, secs: at + 0.4, from: 0 });
    const y = b.phone ? PHONES[b.phone].slideY : clips()[b.clip].keep === "top" ? 0 : "(ih-oh)/2";
    run(["-ss", String(at), "-i", from, "-frames:v", "1", "-q:v", "2", "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},crop=${W}:${SLIDE}:0:${y}`, photo]);
    items.push({ html: textHtml(b.text, post.style, { w: W, h: SLIDE, top: b.clip ? { low: 860, top: 60 }[clips()[b.clip].textAt] ?? 130 : 50, tag: false, photo: pathToFileURL(photo).href }), file: join(dir, `slide-${i + 1}.jpg`), page: join(dir, `slide-${i + 1}.html`) });
  }
  await shoot(items, { w: W, h: SLIDE });
  return items.map((x) => x.file);
}

const credit = (p) => p.style === "doodle" ? "" : `🎥 ${[...new Set(p.beats.flatMap((b) => (b.clip ? [clips()[b.clip].by] : [clips()[`phone-${b.phone}`].by])))].join(", ")} / Pexels`;

// The day's posts: fresh ones from the trend check first, then the bank.
// Two videos and one swipe post where possible. Nothing used before.
export function trendPlan({ date, idPrefix = date, count = 3, fresh, written = [], history = [], results = null, similarity, log = () => {}, firstNumber = 1 }) {
  const age = fresh?.date ? (Date.parse(date) - Date.parse(fresh.date)) / 86_400_000 : Infinity;
  const isFresh = age >= 0 && age <= 3;
  if (fresh && !isFresh) log(`  trend check from ${fresh.date} is too old; using the bank`);
  const pool = [
    ...(isFresh ? (fresh.posts ?? []).map((p) => ({ ...p, source: `trending now: ${p.inspiredBy}` })) : []),
    ...written.map((p) => ({ ...p, source: `new idea: ${p.inspiredBy ?? "our own"}` })),
    ...read("trend-bank.json").posts.map((p) => ({ ...p, source: `trend style: ${p.inspiredBy}` })),
  ];
  // A good idea may come back after a month, nothing sooner.
  const used = history.filter((h) => !h.date || Date.parse(date) - Date.parse(h.date) < 30 * 86_400_000).map((h) => h.hook ?? "");
  const usable = pool.filter((p) => {
    const bad = problems(p);
    if (bad.length) { log(`  skipped "${p.beats?.[0]?.text}": ${bad.join("; ")}`); return false; }
    return true;
  });
  // What has worked so far decides the odds; the rest is trying new things
  // (lib/results.mjs). The day always mixes real footage, a cartoon and a swipe post.
  const chosen = [];
  const take = (fits) => {
    const open = usable.filter((x) => fits(x) && !chosen.includes(x) && ![...used, ...chosen.map(hookOf)].some((h) => similarity(h, hookOf(x)) >= 0.5));
    const p = choose(open, results, `${idPrefix}-${chosen.length}`);
    if (p) chosen.push(p);
    return Boolean(p);
  };
  const real = (p) => p.format === "video" && p.style !== "doodle", drawn = (p) => p.style === "doodle", swipe = (p) => p.format === "carousel";
  for (const f of [real, drawn, swipe, () => true].slice(0, count)) take(f);
  while (chosen.length < count && take(() => true));
  return chosen.map((p, i) => ({
    ...p, id: `${idPrefix}-${firstNumber + i}`, key: null, idea: "trend", layout: "trend", trend: true,
    hook: hookOf(p), sub: "", labels: labels(p),
    caption: [p.caption.trim(), credit(p), instagramTags(p, `${idPrefix}-${i}`).join(" ")].filter(Boolean).join("\n\n"),
  }));
}
const hookOf = (p) => p.beats.map((b) => b.text).filter(Boolean).join(" / ").slice(0, 240);
