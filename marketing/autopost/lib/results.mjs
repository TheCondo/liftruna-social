// What works and what doesn't (Connor, 23 Dec 2026: "I want them tracked to
// see which ones work and don't work, then adjusted accordingly"). Used by the
// Worker, which collects the figures, and by the post maker, which leans
// towards what does well. No figures about people, only totals per post.

// What a post is made of, so posts can be compared.
export function labels(p) {
  const beats = p.beats ?? [];
  const shows = [...new Set(beats.flatMap((b) => [b.screen, b.notice]).filter(Boolean))];
  const text = beats.map((b) => b.text ?? "").join(" ").toLowerCase();
  return {
    look: p.style === "doodle" ? "animated" : p.beats ? "real footage" : "older design",
    format: p.format,
    audience: p.audience,
    words: p.style ?? "design",
    joke: /\bpov\b/.test(text) ? "pov" : beats.some((b) => b.draw === "chat") ? "text chat" : /old way|before|used to/.test(text) ? "old way, new way" : /\b(me|my trainer|my client|them|also me)\b[^.]{0,30}:/.test(text) ? "me and my trainer" : "story",
    app: shows.some((s) => /plan/.test(s)) ? "plans" : shows.some((s) => /booking|confirm/.test(s)) ? "bookings" : shows.some((s) => /message/.test(s)) ? "messages" : shows.some((s) => /feed/.test(s)) ? "feed" : shows.length ? "invites and pages" : "older design",
  };
}
export const NAMES = { look: "Look", format: "Type", audience: "Made for", words: "Caption style", joke: "Kind of story", app: "Part of the app" };

const median = (xs) => { const s = xs.filter((x) => x > 0).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const ratio = (x, m) => (m > 0 ? Math.max(-2, Math.min(2, Math.log2(Math.max(x, m / 8) / m))) : 0);

// Posts at least two days old, each scored against the account's own usual:
// 0 is normal, +1 is about twice as good. Watching counts most, then how many
// people it was shown to, then likes, comments, shares and saves.
export function scored(rows, now = Date.now()) {
  const old = rows.filter((r) => r.tiktok?.views > 0 && now - Date.parse(r.tiktok.sentAt) >= 2 * 86_400_000);
  const views = median(old.map((r) => r.tiktok.views));
  const watch = {};
  for (const r of old) (watch[r.labels?.format] ??= []).push(r.tiktok.watch);
  const act = (r) => ((r.tiktok.likes ?? 0) + 3 * (r.tiktok.comments ?? 0) + 4 * (r.tiktok.shares ?? 0) + 4 * (r.instagram?.saved ?? 0) + 4 * (r.instagram?.shares ?? 0)) / r.tiktok.views * 100;
  return old.map((r) => ({ ...r, score: 0.5 * ratio(r.tiktok.watch, median(watch[r.labels?.format])) + 0.3 * ratio(r.tiktok.views, views) + 0.2 * Math.min(2, act(r)) }));
}

// How each kind of post does. With few posts the figure stays near 0, so one
// lucky post does not decide anything. sure: enough posts to say so aloud.
const SURE = 5;
export function groups(rows, now) {
  const posts = scored(rows, now), usual = posts.length ? posts.reduce((a, p) => a + p.score, 0) / posts.length : 0;
  const out = {};
  for (const p of posts) for (const [k, v] of Object.entries(p.labels ?? {})) ((out[k] ??= {})[v] ??= []).push(p);
  for (const k in out) for (const v in out[k]) {
    const g = out[k][v];
    out[k][v] = { n: g.length, score: g.reduce((a, p) => a + p.score - usual, 0) / (g.length + 4), views: Math.round(g.reduce((a, p) => a + p.tiktok.views, 0) / g.length), watch: Math.round(g.reduce((a, p) => a + p.tiktok.watch, 0) / g.length * 10) / 10, sure: g.length >= SURE };
  }
  return out;
}

function random(seed) {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 2 ** 32; };
}
// Picks one post: the better its kind has done the likelier, but kinds with
// few posts so far get a wide spread, so new things keep being tried.
export function choose(posts, by, seed) {
  const r = random(seed), bell = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  let best = null, top = -Infinity;
  for (const p of posts) {
    const all = Object.entries(labels(p)).map(([k, v]) => by?.[k]?.[v] ?? { n: 0, score: 0 });
    // Posts from today's trends start a little ahead, and the quick free ideas
    // behind: they fill in once the better ones have been used.
    const value = all.reduce((a, g) => a + g.score + (bell() * 0.5) / Math.sqrt(g.n + 1), 0) + (/^trending now/.test(p.source ?? "") ? 0.4 : /^new idea/.test(p.source ?? "") ? -0.8 : 0);
    if (value > top) { top = value; best = p; }
  }
  return best;
}

// The same in plain words, for Connor and for whoever writes the posts.
export function report(rows, now = Date.now()) {
  const posts = scored(rows, now), by = groups(rows, now);
  if (posts.length < 3) return `Only ${posts.length} posts have figures old enough to compare. More to come.`;
  const line = (p) => `• ${Math.round(p.tiktok.views)} views, watched ${p.tiktok.watch}s: ${p.hook.slice(0, 70)}`;
  const order = [...posts].sort((a, b) => b.score - a.score);
  const out = [`${posts.length} TikToks compared (each at least 2 days old).`, "", "Best:", ...order.slice(0, 3).map(line), "", "Weakest:", ...order.slice(-3).reverse().map(line), ""];
  for (const [k, vs] of Object.entries(by)) {
    const list = Object.entries(vs).sort((a, b) => b[1].score - a[1].score);
    if (list.length > 1) out.push(`${NAMES[k] ?? k}: ${list.map(([v, g]) => `${v} (${g.n} posts, ${g.views} views, ${g.watch}s)`).join("; ")}`);
  }
  const sure = Object.entries(by).flatMap(([k, vs]) => Object.entries(vs).filter(([, g]) => g.sure && Math.abs(g.score) >= 0.12).map(([v, g]) => [k, v, g]));
  const up = sure.filter(([, , g]) => g.score > 0).map(([k, v]) => `${v} (${(NAMES[k] ?? k).toLowerCase()})`), down = sure.filter(([, , g]) => g.score < 0).map(([k, v]) => `${v} (${(NAMES[k] ?? k).toLowerCase()})`);
  out.push("", up.length || down.length ? [up.length ? `Making more: ${up.join(", ")}.` : "", down.length ? `Making less: ${down.join(", ")}.` : ""].filter(Boolean).join("\n") : "No clear winner yet, so the mix stays wide.");
  return out.join("\n");
}

// One or two lines for the writer: what does well and what does not.
export function learned(by) {
  const all = Object.entries(by ?? {}).flatMap(([k, vs]) => Object.entries(vs).filter(([, g]) => g.sure).map(([v, g]) => ({ v: `${v} (${NAMES[k] ?? k})`, s: g.score }))).sort((a, b) => b.s - a.s);
  const up = all.filter((x) => x.s >= 0.12).slice(0, 4).map((x) => x.v), down = all.filter((x) => x.s <= -0.12).slice(-4).map((x) => x.v);
  return [up.length ? `Doing well on our account: ${up.join(", ")}.` : "", down.length ? `Doing poorly: ${down.join(", ")}.` : ""].filter(Boolean).join(" ");
}
