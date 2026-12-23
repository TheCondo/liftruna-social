// Sends a sample video to Connor's Telegram. node send.mjs <video> <caption>
import { readFileSync } from "node:fs";
process.loadEnvFile(".env.local");
const form = new FormData();
form.append("chat_id", process.env.TELEGRAM_CHAT_ID);
form.append("caption", process.argv[3]);
form.append("supports_streaming", "true");
form.append("video", new Blob([readFileSync(process.argv[2])], { type: "video/mp4" }), "sample.mp4");
const r = await (await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendVideo`, { method: "POST", body: form })).json();
console.log(r.ok ? "sent" : r.description);
