// Makes posts from data/trend-bank.json to look at. node trend-sample.mjs <outdir> <index,index>
// Run from the repo root (reads .env.local for the music).
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const { problems, trendSlides, trendVideo } = await import("../lib/trending.mjs");
const { posts } = JSON.parse(readFileSync(new URL("../data/trend-bank.json", import.meta.url), "utf8"));
posts.forEach((p, i) => { const bad = problems(p); if (bad.length) console.log(i, bad); });
const [out, which] = process.argv.slice(2);
for (const i of which.split(",").map(Number)) {
  const dir = resolve(join(out, String(i))); mkdirSync(dir, { recursive: true });
  const t = Date.now();
  const r = posts[i].format === "video" ? await trendVideo({ ...posts[i], id: `sample-${i}` }, dir) : await trendSlides({ ...posts[i], id: `sample-${i}` }, dir);
  console.log(i, r.seconds ? `${r.seconds}s video` : `${r.length} slides`, `made in ${Math.round((Date.now() - t) / 1000)}s`);
}
