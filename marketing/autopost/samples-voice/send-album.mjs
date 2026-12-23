// Sends sample pictures to Connor's Telegram as one album (up to 10).
// Run from the repo root: node send-album.mjs <caption> <picture> <picture> ...
import { readFileSync } from "node:fs";
process.loadEnvFile(".env.local");
const [caption, ...files] = process.argv.slice(2);
const form = new FormData();
form.append("chat_id", process.env.TELEGRAM_CHAT_ID);
form.append("media", JSON.stringify(files.map((_, i) => ({ type: "photo", media: `attach://p${i}`, ...(i ? {} : { caption }) }))));
files.forEach((f, i) => form.append(`p${i}`, new Blob([readFileSync(f)], { type: "image/jpeg" }), `p${i}.jpg`));
const r = await (await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMediaGroup`, { method: "POST", body: form })).json();
console.log(r.ok ? "sent" : r.description);
