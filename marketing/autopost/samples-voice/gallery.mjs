// Draws one post per idea with the template wording, to check the designs.
// node samples-voice/gallery.mjs <outdir> <carousel|single> <idea,idea,...>
import { mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { draw } from "../lib/layouts.mjs";
import { render } from "../lib/render.mjs";
const [out, format, ids] = process.argv.slice(2);
const bank = JSON.parse(readFileSync(new URL("../data/ideas.json", import.meta.url), "utf8"));
const fill = (s) => s?.replace(/\{topic\}/g, "marathon").replace(/\{Topic\}/g, "Marathon").replace(/\{angle\}/gi, "Long runs").replace(/\{event\}/gi, "Christmas").replace(/\{days\}/gi, "12") ?? "";
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
for (const [n, id] of ids.split(",").entries()) {
  const i = bank.ideas.find((x) => x.id === id); const v = n % i.hooks.length;
  const longest = i.hooks.reduce((a, h) => (fill(h).length > fill(a).length ? h : a));
  const post = { id: `2026-12-${20 + Math.floor(n / 3)}-${(n % 3) + 1}`, layout: i.layout, audience: i.audience, hook: fill(n % 2 ? longest : i.hooks[v]), sub: fill(i.sub?.[v % i.sub.length]), points: (i.points ?? []).map((p) => p.map(fill)), options: i.options?.[v % i.options.length], chat: i.chat, eyebrow: i.audience === "trainers" ? "For personal trainers" : "Training together", cta: bank.cta[i.audience][0], screen: i.screen && bank.screens[i.screen].file, stepScreens: (i.stepScreens ?? []).map((k) => bank.screens[k].file), days: 12, eventName: "Christmas" };
  const files = await render(draw(post, format), out);
  files.forEach((f, k) => renameSync(f, join(out, `${String(n).padStart(2, "0")}-${id}-${k + 1}.jpg`)));
}
