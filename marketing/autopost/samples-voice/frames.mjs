// Quick look at a video without recording it: stills every 2 s, no sound.
// node samples-voice/frames.mjs <post.json> <outdir>
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { reelHtml } from "../lib/reel.mjs";
const [file, out] = process.argv.slice(2);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
writeFileSync(join(out, "reel.html"), reelHtml(JSON.parse(readFileSync(file, "utf8"))));
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
p.on("pageerror", (e) => console.log("page error:", e.message));
await p.goto(pathToFileURL(resolve(out, "reel.html")).href); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1500);
const total = await p.evaluate(() => window.TOTAL); console.log("seconds", total);
for (const t of [0, .6, ...Array.from({ length: Math.floor(total / 2) }, (_, i) => 2 + i * 2)]) { if (t > total) break; await p.evaluate((s) => window.seek(s), t); await p.screenshot({ path: join(out, `f-${String(Math.round(t * 10)).padStart(4, "0")}.jpg`), type: "jpeg", quality: 80 }); }
await b.close();
