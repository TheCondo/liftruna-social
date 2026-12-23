// Background music for the post videos. The tracks may be used in videos but
// not shared as files (Pixabay licence), and this repository is public, so
// they are kept in the Worker's private storage and fetched with the shared
// secret when a video is made. tracks.json lists them.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const musicDir = process.env.REEL_MUSIC_DIR || fileURLToPath(new URL("../music/", import.meta.url));

// One track per video, chosen from the post id so it varies. Returns
// { file, start }, or null (the video then has sound effects only).
export async function pickMusic(post) {
  if (process.env.REEL_MUSIC === "off") return null;
  const list = join(musicDir, "tracks.json");
  if (!existsSync(list)) return null;
  const { tracks } = JSON.parse(readFileSync(list, "utf8"));
  const names = Object.keys(tracks).sort();
  if (!names.length) return null;
  let h = 0;
  for (const c of post.id ?? "") h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const name = names[h % names.length];
  const file = join(musicDir, name);
  if (!existsSync(file)) {
    try {
      const res = await fetch(`${process.env.WORKER_URL}/music/${name}`, { headers: { Authorization: `Bearer ${process.env.DRAFTS_SECRET}` } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    } catch (error) {
      console.log(`  music ${name} could not be fetched (${error.message}); sound effects only`);
      return null;
    }
  }
  return { file, start: Number(tracks[name] ?? 0) };
}
