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
import { NOTICES, SCREENS, lockScreen, noticeCard, phoneShot } from "./phone.mjs";
import { check } from "./safety.mjs";

const here = fileURLToPath(new URL("../", import.meta.url));
const read = (f) => JSON.parse(readFileSync(join(here, "data", f), "utf8"));
export const clips = () => read("clips.json").clips;
export const STYLES = ["box", "outline", "serif"];
const ffmpeg = () => process.env.FFMPEG_PATH || "ffmpeg";
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]).replaceAll("\n", "<br>");

// What is wrong with a trend post, as a list (empty = fine).
// { format: "video"|"carousel", style, audience, beats, caption, inspiredBy }
// A beat is one of:
//   { text, clip, notice? }    real footage, with a notification dropping in
//   { text, screen, room }     the app on a phone, held up in a gym (room = clip)
//   { text, notice, room }     a notification on the phone's lock screen
export function problems(p) {
  const out = [];
  const known = clips();
  if (!["video", "carousel"].includes(p?.format)) out.push("format must be video or carousel");
  if (!STYLES.includes(p?.style)) out.push(`style must be one of ${STYLES.join(", ")}`);
  if (!["trainers", "everyone"].includes(p?.audience)) out.push("audience must be trainers or everyone");
  const beats = Array.isArray(p?.beats) ? p.beats : [];
  const [min, max] = p?.format === "carousel" ? [3, 7] : [1, 3];
  if (beats.length < min || beats.length > max) out.push(`${p?.format} needs ${min} to ${max} beats`);
  for (const b of beats) {
    if (typeof b?.text !== "string" || !b.text.trim() || b.text.length > 110) out.push(`beat text must be 1 to 110 characters: ${b?.text}`);
    if (!known[b?.clip ?? b?.room]) out.push(`unknown clip or room: ${b?.clip ?? b?.room}`);
    if (b?.room && b.text?.length > 48) out.push(`text beside the phone must be at most 48 characters: ${b.text}`);
    if ([b?.clip, b?.room].includes("hand-phone")) out.push("hand-phone is not a clip or a room");
    if (b?.screen && !SCREENS[b.screen]) out.push(`unknown app screen: ${b.screen}`);
    if (b?.notice && !NOTICES[b.notice]) out.push(`unknown notice: ${b.notice}`);
    if (b?.room && !b.screen && !b.notice) out.push("a room needs a screen or a notice");
    if (b?.clip === "wheelchair-press" && p.sincere !== true) out.push("wheelchair-press is for sincere posts only (sincere: true)");
  }
  if (!beats.some((b) => b?.screen || b?.notice)) out.push("every post must show the app: a screen or a notice");
  if (!/liftruna/i.test(p?.caption ?? "")) out.push("the caption must mention LiftRuna");
  if (typeof p?.caption !== "string" || p.caption.length < 20 || p.caption.length > 700) out.push("caption must be 20 to 700 characters");
  out.push(...check([p?.caption, ...beats.map((b) => b?.text)].join("\n")));
  return out;
}

// A shot of the app on a phone, made once for each use.
async function phoneBeat(b, i, { date, dir, secs, slide }) {
  const base = { hand: await clipFile("hand-phone"), room: await clipFile(b.room), secs, dir, slide, name: `phone-${i}` };
  if (b.screen) return phoneShot({ ...base, screen: b.screen });
  const lock = lockScreen(date, dir, `lock-${i}`, b.time ?? "06:45"), card = noticeCard(b.notice, date, dir, `card-${i}`, 520);
  for (const x of [lock, card]) await shoot([x.item], { w: x.w, h: x.h, transparent: true });
  return phoneShot({ ...base, lock: lock.item.file, notice: card.item.file });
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
function textHtml(text, style, { w, h, top, photo, tag = true }) {
  const size = text.length > 80 ? 58 : text.length > 45 ? 66 : 76;
  const looks = {
    box: `font:700 ${size}px/1.42 DMSans;color:#000;letter-spacing:-.01em`,
    outline: `font:800 ${size}px/1.22 DMSans;color:#fff;-webkit-text-stroke:${Math.round(size / 6)}px #000;paint-order:stroke fill;letter-spacing:-.005em`,
    serif: `font:500 ${size + 10}px/1.16 SourceSerif;color:#fff;letter-spacing:-.025em;text-shadow:0 2px 14px rgba(0,0,0,.6),0 0 3px rgba(0,0,0,.45)`,
  };
  const inner = style === "box" ? `<span style="background:#fff;border-radius:18px;padding:.13em .42em .17em;-webkit-box-decoration-break:clone;box-decoration-break:clone">${esc(text)}</span>` : esc(text);
  const src = (f) => pathToFileURL(join(here, f)).href;
  return `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:DMSans;src:url(${src("../tiktok/source/dmsans.woff2")});font-weight:100 1000}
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

// Long enough to read twice, so people watch it round again.
export const beatSeconds = (text, only) => Math.min(only ? 9 : 5, Math.max(only ? 6.5 : 2.8, 1.4 + text.split(/\s+/).length * 0.34));
// The day a post is for: notifications carry real dates.
const dayOf = (post) => /^\d{4}-\d{2}-\d{2}/.exec(post.id ?? "")?.[0] ?? new Date().toISOString().slice(0, 10);

export async function trendVideo(post, dir) {
  const W = 1080, H = 1920;
  const place = (b) => (b.clip ? { low: 1080, top: 170 }[clips()[b.clip].textAt] ?? 400 : 130);
  const texts = post.beats.map((b, i) => ({ html: textHtml(b.text, post.style, { w: W, h: H, top: place(b), tag: Boolean(b.clip) }), file: join(dir, `text-${i}.png`), page: join(dir, `text-${i}.html`) }));
  await shoot(texts, { w: W, h: H, transparent: true });
  const secs = post.beats.map((b) => Math.round(25 * Math.max(b.screen ? 4.4 : 0, b.notice ? 3.4 : 0, beatSeconds(b.text, post.beats.length === 1))) / 25);
  // A notification over footage: wide, near the top like on a real phone.
  const cards = [];
  for (const [i, b] of post.beats.entries()) if (b.clip && b.notice) { const c = noticeCard(b.notice, dayOf(post), dir, `card-${i}`, 940); await shoot([c.item], { w: c.w, h: c.h, transparent: true }); cards.push({ i, file: c.item.file }); }
  const files = [];
  for (const [i, b] of post.beats.entries()) files.push(b.clip ? await clipFile(b.clip) : await phoneBeat(b, i, { date: dayOf(post), dir, secs: secs[i] }));
  const total = secs.reduce((a, b) => a + b, 0);
  const track = await pickMusic(post);
  const n = post.beats.length;
  const inputs = [
    ...files.flatMap((f, i) => ["-stream_loop", "-1", ...(clips()[post.beats[i].clip]?.from ? ["-ss", String(clips()[post.beats[i].clip].from)] : []), "-t", String(secs[i]), "-i", f]),
    ...texts.flatMap((t) => ["-i", t.file]),
    ...(track ? ["-ss", String(track.start), "-stream_loop", "-1", "-i", track.file] : ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]),
    ...cards.flatMap((c) => ["-loop", "1", "-t", String(secs[c.i]), "-i", c.file]),
  ];
  const cardOn = (i) => { const k = cards.findIndex((c) => c.i === i); return k < 0 ? `[t${i}]` : `[t${i}k];[${2 * n + 1 + k}:v]format=rgba,fade=in:st=0.8:d=0.2:alpha=1,setpts=PTS-STARTPTS[k${i}];[t${i}k][k${i}]overlay=x=(W-w)/2:y='130-160*pow(max(0,1-(t-0.8)/0.35),2)':eof_action=pass[t${i}]`; };
  const parts = files.map((_, i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=30,setsar=1,format=yuv420p[c${i}];[c${i}][${n + i}:v]overlay=0:0${cardOn(i)};[t${i}]trim=0:${secs[i]},setpts=PTS-STARTPTS[v${i}]`);
  parts.push(`${files.map((_, i) => `[v${i}]`).join("")}concat=n=${n}:v=1:a=0[v]`);
  parts.push(track
    ? `[${2 * n}:a]aresample=44100,atrim=0:${total},loudnorm=I=-18:TP=-2,aresample=44100,afade=t=in:d=0.2,afade=t=out:st=${(total - 0.6).toFixed(2)}:d=0.6[a]`
    : `[${2 * n}:a]atrim=0:${total}[a]`);
  const out = join(dir, "video.mp4");
  run([...inputs, "-filter_complex", parts.join(";"), "-map", "[v]", "-map", "[a]", "-t", String(total), "-c:v", "libx264", "-profile:v", "high", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out]);
  const cover = join(dir, "slide-1.jpg");
  run(["-ss", "0.5", "-i", out, "-frames:v", "1", "-q:v", "3", cover]);
  return { file: out, seconds: Math.round(total), files: [cover] };
}

// A swipe post: real stills, one line on each.
export async function trendSlides(post, dir) {
  const W = 1080, H = 1350;
  const items = [];
  for (const [i, b] of post.beats.entries()) {
    const photo = join(dir, `photo-${i + 1}.jpg`);
    // A later moment when a clip is used twice, so no two slides are the same.
    const used = b.clip ? post.beats.slice(0, i).filter((x) => x.clip === b.clip).length : 0;
    // The app's own action is over by the end of the recording.
    const at = b.clip ? 2 + used * 3 : b.at ?? (b.screen ? 3 : 1.5);
    const from = b.clip ? await clipFile(b.clip) : await phoneBeat(b, i, { date: dayOf(post), dir, secs: at + 0.4, slide: true });
    run(["-ss", String(at), "-i", from, "-frames:v", "1", "-q:v", "2", "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}${clips()[b.clip]?.keep === "top" ? ":0:0" : ""}`, photo]);
    items.push({ html: textHtml(b.text, post.style, { w: W, h: H, top: b.clip ? { low: 860, top: 60 }[clips()[b.clip].textAt] ?? 130 : 60, tag: Boolean(b.clip), photo: pathToFileURL(photo).href }), file: join(dir, `slide-${i + 1}.jpg`), page: join(dir, `slide-${i + 1}.html`) });
  }
  await shoot(items, { w: W, h: H });
  return items.map((x) => x.file);
}

const credit = (p) => `🎥 ${[...new Set(p.beats.flatMap((b) => (b.clip ? [clips()[b.clip].by] : [clips()["hand-phone"].by, clips()[b.room].by])))].join(", ")} / Pexels`;

// The day's posts: fresh ones from the trend check first, then the bank.
// Two videos and one swipe post where possible. Nothing used before.
export function trendPlan({ date, idPrefix = date, count = 3, fresh, history = [], similarity, log = () => {}, firstNumber = 1 }) {
  const age = fresh?.date ? (Date.parse(date) - Date.parse(fresh.date)) / 86_400_000 : Infinity;
  const isFresh = age >= 0 && age <= 3;
  if (fresh && !isFresh) log(`  trend check from ${fresh.date} is too old; using the bank`);
  const pool = [
    ...(isFresh ? (fresh.posts ?? []).map((p) => ({ ...p, source: `trending now: ${p.inspiredBy}` })) : []),
    ...read("trend-bank.json").posts.map((p) => ({ ...p, source: `trend style: ${p.inspiredBy}` })),
  ];
  const used = history.map((h) => h.hook ?? "");
  const usable = pool.filter((p) => {
    const bad = problems(p);
    if (bad.length) { log(`  skipped "${p.beats?.[0]?.text}": ${bad.join("; ")}`); return false; }
    return true;
  });
  const chosen = [];
  const take = (format) => {
    const p = usable.find((x) => !chosen.includes(x) && (!format || x.format === format) && ![...used, ...chosen.map(hookOf)].some((h) => similarity(h, hookOf(x)) >= 0.5));
    if (p) chosen.push(p);
  };
  for (const f of ["video", "carousel", "video"].slice(0, count)) take(f);
  while (chosen.length < count) { const before = chosen.length; take(); if (chosen.length === before) break; }
  return chosen.map((p, i) => ({
    ...p, id: `${idPrefix}-${firstNumber + i}`, key: null, idea: "trend", layout: "trend", trend: true,
    hook: hookOf(p), sub: "", caption: `${p.caption.trim()}\n\n${credit(p)}`,
  }));
}
const hookOf = (p) => p.beats.map((b) => b.text).join(" / ").slice(0, 240);
