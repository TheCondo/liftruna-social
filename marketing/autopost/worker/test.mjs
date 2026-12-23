// Tests the Worker's logic with every outside service faked (nothing is
// posted or sent). Run from the repo root:
//   npx wrangler@4 deploy --dry-run --outdir <dir> --config marketing/autopost/worker/wrangler.toml
//   node marketing/autopost/worker/test.mjs <dir>
import assert from "node:assert/strict";
import { copyFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
copyFileSync(join(process.argv[2], "index.js"), join(process.argv[2], "index.test.mjs"));
const { default: worker } = await import(pathToFileURL(resolve(process.argv[2], "index.test.mjs")).href);

const kv = new Map(), said = [], sent = [], deleted = [];
const now = Date.now(), ago = (d) => new Date(now - d * 86_400_000).toISOString();
const env = {
  POSTS: { get: async (k, type) => { const v = kv.get(k); return v === undefined ? null : type === "json" ? JSON.parse(v) : v; }, put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k), list: async ({ prefix }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) },
  TELEGRAM_CHAT_ID: "1", TELEGRAM_BOT_TOKEN: "t", WEBHOOK_SECRET: "w", DRAFTS_SECRET: "s", BUFFER_API_KEY: "b", BUFFER_ORG_ID: "o", BUFFER_CHANNEL_ID: "c", IG_TOKEN: "i", IG_USER_ID: "u", IG_API_VERSION: "v27.0", PUBLIC_ORIGIN: "https://x", IG_GRAPH_HOST: "graph.facebook.com",
};
const reply = (v, status = 200) => new Response(JSON.stringify(v), { status });
let captionPosted = "";
globalThis.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.includes("telegram")) { said.push(JSON.parse(o.body).text ?? JSON.parse(o.body).callback_query_id ?? ""); return reply({ ok: true, result: {} }); }
  if (url.includes("uploads.buffer")) return reply({ id: "asset" });
  if (url.includes("api.buffer")) {
    const { query, variables } = JSON.parse(o.body);
    if (query.includes("createPost")) { sent.push(variables.input); return reply({ data: { createPost: { post: { id: `buf${sent.length}`, dueAt: variables.input.dueAt } } } }); }
    if (query.includes("deletePost")) { deleted.push(variables.input.id); return reply({ data: { deletePost: { __typename: "DeletePostSuccess" } } }); }
    return reply({ data: { posts: { edges: Array.from({ length: 12 }, (_, i) => ({ node: { id: `old${i}`, sentAt: ago(3 + i), metrics: [{ type: "views", value: i < 6 ? 1200 : 300 }, { type: "averageTimeWatched", value: i < 6 ? 6.04 : 1.5 }, { type: "reactions", value: 2 }] } })) } } });
  }
  if (url.includes("/insights")) return reply({ error: { message: "(#10) no permission" } }, 400);
  if (url.includes("ids=")) return reply(Object.fromEntries(new URL(url).searchParams.get("ids").split(",").map((id) => [id, { like_count: 2, comments_count: 1 }])));
  if (url.includes("media_publish")) return reply({ id: "ig1" });
  if (url.includes("/media")) { captionPosted = new URLSearchParams(o.body).get("caption") ?? captionPosted; return reply({ id: "container" }); }
  return reply({ status_code: "FINISHED", username: "liftruna" });
};
const ask = (method, path, body) => worker.fetch(new Request(`https://x${path}`, { method, headers: { Authorization: "Bearer s", "X-Telegram-Bot-Api-Secret-Token": "w" }, body: body && JSON.stringify(body) }), env);
const tap = (data) => ask("POST", "/telegram", { callback_query: { id: "q", from: { id: 1 }, data } });
const draft = (id, extra = {}) => ({ id, date: "2026-01-01", format: "video", audience: "trainers", hook: `hook ${id}`, slides: 1, status: "draft", createdAt: ago(1), caption: "A line.\n\nLiftRuna is in closed beta.\n\n#one #two #three #four #five #six #seven", ...extra });
const read = (id) => JSON.parse(kv.get(`draft:${id}`));
for (const x of ["a", "b", "c", "d", "e"]) kv.set(`draft:${x}`, JSON.stringify(draft(x, x === "b" ? { style: "doodle", labels: { look: "animated" } } : {})));

// Approving gives each post its own TikTok time, all after the next wake-up.
for (const x of ["a", "b", "c", "d", "e"]) await tap(`a:${x}`);
const times = ["a", "b", "c", "d", "e"].map((x) => read(x).tiktokDueAt);
assert.equal(new Set(times).size, 5); assert.ok(times.every((t) => Date.parse(t) > now)); assert.deepEqual([...times].sort(), times);
// Approving twice keeps the time. Rejecting frees it for the next one.
await tap("a:a"); assert.equal(read("a").tiktokDueAt, times[0]);
await tap("r:c"); assert.equal(read("c").tiktokDueAt, undefined);
kv.set("draft:f", JSON.stringify(draft("f"))); await tap("a:f"); assert.equal(read("f").tiktokDueAt, times[2]);

// To Buffer: #fyp first, at most 5 hashtags, no Instagram ones, rejected post left out.
await ask("POST", "/buffer-topup");
assert.ok(sent.length >= 4 && sent.length <= 10, `sent ${sent.length}`);
for (const p of sent) { const tags = p.text.match(/#\w+/g); assert.equal(tags[0], "#fyp"); assert.equal(tags.length, 5); assert.ok(!p.text.includes("#one") && !/hook c/.test(p.text)); }
assert.ok(sent.some((p) => p.text.includes("#animation")));
assert.equal(read("c").tiktokBufferId, undefined);
// Rejected after it reached Buffer: taken back out.
const inBuffer = read("b").tiktokBufferId; await tap("r:b"); assert.deepEqual(deleted, [inBuffer]); assert.equal(read("b").tiktokBufferId, undefined);
// Caption changed after it reached Buffer: taken out, goes again with the new words.
const before = sent.length; await tap("e:a"); await ask("POST", "/telegram", { message: { from: { id: 1 }, text: "New words about LiftRuna" } });
assert.equal(read("a").tiktokBufferId, undefined); await ask("POST", "/buffer-topup"); assert.equal(sent.length, before + 1); assert.match(sent.at(-1).text, /^New words about LiftRuna\n\n#fyp /);

// Instagram: at most 5 hashtags; ours when the caption has none.
await ask("POST", "/post-now"); assert.match(captionPosted, /#LiftRuna #/); assert.equal(captionPosted.match(/#\w+/g).length, 5);
await ask("POST", "/post-now"); assert.equal(captionPosted.match(/#\w+/g).length, 5);

// #fyp typed into a caption: on TikTok once, never on Instagram.
kv.set("draft:0", JSON.stringify(draft("0", { status: "approved", createdAt: ago(9), caption: "Hi LiftRuna #fyp\n\n#fyp #gymlife #FYP" })));
await ask("POST", "/post-now"); assert.equal(captionPosted, "Hi LiftRuna\n\n#gymlife");

// Results: collected, kept, scored, and said in plain words.
for (let i = 0; i < 12; i++) kv.set(`draft:z${i}`, JSON.stringify(draft(`z${i}`, { status: "posted", tiktokBufferId: `old${i}`, tiktokBatchedAt: "x", igMediaId: `m${i}`, labels: { look: i < 6 ? "animated" : "real footage", format: "video", audience: "trainers" } })));
const got = await (await ask("POST", "/results")).json();
const z0 = got.rows.find((r) => r.id === "z0"); assert.deepEqual([z0.tiktok.views, z0.tiktok.watch, z0.tiktok.likes, z0.instagram.likes], [1200, 6, 2, 2]);
assert.match(got.notes.join(), /views and saves/);
assert.equal((await (await ask("GET", "/results")).json()).rows.length, got.rows.length);
await ask("POST", "/report"); assert.match(said.at(-1), /Making more: animated \(look\)/); assert.match(said.at(-1), /Making less: real footage/);
assert.equal((await worker.fetch(new Request("https://x/results"), env)).status, 404);
console.log("All Worker checks passed.");
