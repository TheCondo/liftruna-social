// The daily trend check (a scheduled Claude task) leaves its posts with the
// Worker here. Run from the repo root:
//   node marketing/autopost/trends-upload.mjs --recent          recent posts, so nothing is repeated
//   node marketing/autopost/trends-upload.mjs --results         what has worked and what has not
//   node marketing/autopost/trends-upload.mjs <file.json>       check and upload
//   node marketing/autopost/trends-upload.mjs <file.json> --check   check only
// File: { "date": "YYYY-MM-DD" (today), "trends": ["what is trending", ...], "posts": [see lib/trending.mjs] }
import { readFileSync } from "node:fs";
import { problems } from "./lib/trending.mjs";
import { report } from "./lib/results.mjs";
import { similarity } from "./lib/writer.mjs";
process.loadEnvFile(".env.local");
const call = async (method, path, body) => {
  const res = await fetch(`${process.env.WORKER_URL.replace(/\/$/, "")}${path}`, { method, headers: { Authorization: `Bearer ${process.env.DRAFTS_SECRET}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`Worker ${path}: HTTP ${res.status}`);
  return res.json();
};
const args = process.argv.slice(2);
if (args[0] === "--results") { console.log(report((await call("GET", "/results")).rows)); process.exit(0); }
const { drafts } = await call("GET", "/state");
const recent = drafts.slice(-45);
if (args[0] === "--recent") {
  for (const d of recent) console.log(`${d.date} ${d.format} ${d.status} | ${d.hook}`);
} else {
  const t = JSON.parse(readFileSync(args[0], "utf8"));
  if (t.date !== new Date().toISOString().slice(0, 10)) throw new Error("date must be today (UTC)");
  let bad = 0;
  t.posts.forEach((p, i) => {
    const text = (p.beats ?? []).map((b) => b.text).join(" / ");
    const list = problems(p);
    if (!p.inspiredBy) list.push("inspiredBy is missing");
    const same = recent.find((d) => similarity(d.hook ?? "", text) >= 0.5);
    if (same) list.push(`too like an earlier post: ${same.hook}`);
    if (list.length) { bad++; console.log(`Post ${i + 1}: ${list.join("; ")}`); }
  });
  if (t.posts.filter((p) => p.format === "video").length < 2 || !t.posts.some((p) => p.format === "carousel")) { bad++; console.log("Needs at least 2 videos and 1 carousel"); }
  if (bad) { console.log("Not uploaded. Fix the points above and run again."); process.exitCode = 1; }
  else if (args.includes("--check")) console.log("All fine (not uploaded).");
  else { await call("PUT", "/trends", t); console.log(`Uploaded ${t.posts.length} posts for the next drafts.`); }
}
