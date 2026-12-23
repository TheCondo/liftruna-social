// Copies the MP3s in marketing/autopost/music to the Worker's private storage.
// Run from the project folder after adding a track:  node marketing/autopost/music-upload.mjs
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
process.loadEnvFile(".env.local");
const dir = fileURLToPath(new URL("./music/", import.meta.url));
const { tracks } = JSON.parse(readFileSync(join(dir, "tracks.json"), "utf8"));
for (const name of Object.keys(tracks)) {
  const res = await fetch(`${process.env.WORKER_URL}/music/${name}`, { method: "PUT", headers: { Authorization: `Bearer ${process.env.DRAFTS_SECRET}` }, body: readFileSync(join(dir, name)) });
  console.log(name, res.status);
  if (!res.ok) process.exitCode = 1;
}
