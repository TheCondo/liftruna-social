// Swaps the Instagram key for a new one, safely. Started by
// new-instagram-key.ps1, which asks for the key without showing it. The new
// key must be able to post, read likes and read views and saves; only then
// does it replace the old one here and in the Worker. Never prints a key.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
const token = process.env.NEW_IG_TOKEN?.trim();
delete process.env.NEW_IG_TOKEN;
const stop = (why) => { console.log(`\nNothing was changed. ${why}`); process.exit(1); };
if (!token) stop("No key was pasted.");
if (/\s/.test(token) || token.length < 50) stop("That doesn't look like a whole key. Copy it again with Meta's Copy button.");
const get = async (path) => (await fetch(`https://graph.facebook.com/v27.0/${path}`, { headers: { Authorization: `Bearer ${token}` } })).json();

const { data: accounts, error } = await get("me/assigned_instagram_accounts?fields=id,username");
if (error) stop(`Meta did not accept the key: ${error.message}`);
const account = accounts?.find((a) => a.username === "liftruna");
if (!account) stop("The key works, but @liftruna isn't ticked on it. Make it again and choose the liftruna account.");
console.log("OK  the key reaches @liftruna");
const granted = ((await get("me/permissions")).data ?? []).filter((p) => p.status === "granted").map((p) => p.permission);
const missing = ["instagram_basic", "instagram_content_publish", "instagram_manage_insights"].filter((p) => !granted.includes(p));
if (missing.length) stop(`The key is missing: ${missing.join(", ")}. Tick it in Meta and make the key again.`);
console.log("OK  it may post and read insights");
const media = (await get(`${account.id}/media?fields=id&limit=1`)).data?.[0];
const seen = await get(`${media?.id}/insights?metric=views,reach,saved,shares`);
if (seen.error) stop(`It still can't read views and saves: ${seen.error.message}`);
console.log(`OK  your latest post: ${seen.data.map((m) => `${m.name} ${m.values?.[0]?.value}`).join(", ")}`);

const before = readFileSync(".env.local", "utf8");
if (!/^IG_TOKEN=.*$/m.test(before)) stop("IG_TOKEN is not in .env.local.");
writeFileSync(".env.local", before.replace(/^IG_TOKEN=.*$/m, () => `IG_TOKEN=${token}`));
const env = { ...process.env };
delete env.IG_TOKEN;
const run = spawnSync(process.execPath, ["marketing/autopost/instagram-setup.mjs"], { env, stdio: "inherit" });
if (run.status !== 0) { writeFileSync(".env.local", before); console.log("\nThe posting service could not be updated, so the old key was put back on this computer. Tell Claude."); process.exit(1); }
console.log("\nAll done. Tell Claude: key added.");
