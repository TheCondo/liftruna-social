// Sample: makes one post's video with the voiceover. node samples-voice/make.mjs <post.json> <outdir>
import { mkdirSync, readFileSync } from "node:fs";
import { makeReel } from "../lib/reel.mjs";
const post = JSON.parse(readFileSync(process.argv[2], "utf8"));
mkdirSync(process.argv[3], { recursive: true });
const t0 = Date.now();
console.log(await makeReel(post, process.argv[3]), `${Math.round((Date.now() - t0) / 1000)}s`);
