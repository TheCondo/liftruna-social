// Finds the green phone screen in every frame of the phone clips and saves its
// corners in data/phone-tracks.json. Only needed when a phone clip is added:
//   node marketing/autopost/track-phones.mjs <phone> [<phone> ...]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { FPS, H, PHONES, W, frameFilter, reader } from "./lib/phone.mjs";

const here = fileURLToPath(new URL("./", import.meta.url));
const spillAt = (f, x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1) return 0;
  const at = (a, b) => { const i = (b * W + a) * 3; return f[i + 1] - Math.max(f[i], f[i + 2]); };
  const fx = x - xi, fy = y - yi;
  return (at(xi, yi) * (1 - fx) + at(xi + 1, yi) * fx) * (1 - fy) + (at(xi, yi + 1) * (1 - fx) + at(xi + 1, yi + 1) * fx) * fy;
};
const median = (a) => [...a].sort((p, q) => p - q)[a.length >> 1];
const fit = (ps) => { let n = ps.length, sx = 0, sy = 0, sxx = 0, sxy = 0; for (const [x, y] of ps) { sx += x; sy += y; sxx += x * x; sxy += x * y; } const b = (n * sxy - sx * sy) / (n * sxx - sx * sx); return [(sy - b * sx) / n, b]; };
// The straight edge most points agree on: fingers over the edge are ignored.
function edge(ps) {
  let best = [];
  for (let i = 0; i < ps.length; i++) for (let j = i + 4; j < ps.length; j++) {
    const b = (ps[j][1] - ps[i][1]) / (ps[j][0] - ps[i][0]), a = ps[i][1] - b * ps[i][0];
    if (Math.abs(b) > 0.35) continue;
    const near = ps.filter(([x, y]) => Math.abs(y - a - b * x) < 1.6);
    if (near.length > best.length) best = near;
  }
  return best.length > 5 ? { line: fit(best), share: best.length / ps.length } : null;
}
function find(f, phone) {
  // The court is dim; outdoors the leaves are green too.
  const [minSpill, minGreen] = phone === "court" ? [30, 80] : [55, 110], notch = PHONES[phone].tall > 2;
  const sp = [], gr = [], lo = [];
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  const rows = new Map(), cols = new Map();
  for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) {
    const i = (y * W + x) * 3, s = f[i + 1] - Math.max(f[i], f[i + 2]);
    if (s > minSpill && f[i + 1] > minGreen) { sp.push(s); gr.push(f[i + 1]); lo.push(Math.min(f[i], f[i + 2])); rows.set(y, (rows.get(y) ?? 0) + 1); cols.set(x, (cols.get(x) ?? 0) + 1); }
  }
  if (sp.length < 800) return null;
  for (const [y, n] of rows) if (n > 12) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (const [x, n] of cols) if (n > 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const s0 = median(sp), w = x1 - x0, h = y1 - y0;
  // Walks inwards until the green is half on, to a fraction of a pixel.
  const walk = (x, y, dx, dy, max) => {
    let before = 0;
    for (let k = 0; k < max; k++, x += dx, y += dy) { const s = spillAt(f, x, y); if (s >= s0 / 2) { const t = k ? (s0 / 2 - before) / (s - before) : 0; return [x - dx * (1 - t), y - dy * (1 - t)]; } before = s; }
    return null;
  };
  const L = [], R = [], T = [], B = [];
  for (let k = 0.12; k <= 0.88; k += 0.016) { const y = Math.round(y0 + h * k), l = walk(x0 - 30, y, 1, 0, w * 0.5), r = walk(x1 + 30, y, -1, 0, w * 0.5); if (l) L.push([y, l[0]]); if (r) R.push([y, r[0]]); }
  for (let k = 0.14; k <= 0.86; k += 0.01) { const x = Math.round(x0 + w * k), t = notch && k > 0.26 && k < 0.74 ? null : walk(x, y0 - 30, 0, 1, h * 0.3), b = walk(x, y1 + 30, 0, -1, h * 0.5); if (t) T.push([x, t[1]]); if (b) B.push([x, b[1]]); }
  const e = [L, R, T, B].map(edge);
  if (e.some((x) => !x)) return null;
  const [l, r, t, b] = e.map((x) => x.line);
  const meet = (v, z) => { const y = (z[0] + z[1] * v[0]) / (1 - z[1] * v[1]); return [v[0] + v[1] * y, y]; };
  return { q: [meet(l, t), meet(r, t), meet(r, b), meet(l, b)], ref: [s0, median(gr), median(lo)], share: Math.min(...e.map((x) => x.share)) };
}

const out = join(here, "data/phone-tracks.json"), all = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : {};
for (const phone of process.argv.slice(2)) {
  const src = reader(["-i", join(here, "footage", `phone-${phone}.mp4`), "-vf", `${frameFilter(phone)},trim=end_frame=300`], W * H * 3);
  const raw = [];
  for (let last = null; raw.length < 300;) { const f = await src.next(); if (!f || f === last) break; last = f; raw.push(find(f, phone)); }
  src.stop();
  const good = raw.filter(Boolean).length;
  // Fill any gap from its neighbours, throw out jumps, then smooth very lightly.
  const get = (k, i, j) => { for (let d = 0; d < raw.length; d++) for (const m of [k - d, k + d]) if (raw[m]) return raw[m].q[i][j]; };
  const flat = raw.map((_, k) => [0, 1, 2, 3].map((i) => [0, 1].map((j) => get(k, i, j))));
  const span = (k, n) => Array.from({ length: 2 * n + 1 }, (_, i) => Math.min(raw.length - 1, Math.max(0, k - n + i)));
  const med = flat.map((q, k) => q.map((p, i) => p.map((v, j) => { const m = median(span(k, 4).map((x) => flat[x][i][j])); return Math.abs(v - m) > 5 ? m : v; })));
  const g = [0.06, 0.24, 0.4, 0.24, 0.06];
  const soft = med.map((q, k) => q.map((p, i) => p.map((_, j) => Number(span(k, 2).reduce((a, x, n) => a + med[x][i][j] * g[n], 0).toFixed(2)))));
  let worst = 0; med.forEach((q, k) => q.forEach((p, i) => p.forEach((v, j) => { worst = Math.max(worst, Math.abs(v - soft[k][i][j])); })));
  const ref = [0, 1, 2].map((n) => median(raw.filter(Boolean).map((r) => r.ref[n])));
  all[phone] = soft.map((q) => ({ q, ref }));
  console.log(phone, `${raw.length} frames (${(raw.length / FPS).toFixed(1)}s), found in ${good}, thrown out ${flat.filter((q, k) => q.some((p, i) => p.some((v, j) => v !== med[k][i][j]))).length}, weakest edge ${Math.min(...raw.filter(Boolean).map((r) => r.share)).toFixed(2)}, smoothing moved a corner at most ${worst.toFixed(1)}px, colours ${ref}`);
}
writeFileSync(out, JSON.stringify(all));
