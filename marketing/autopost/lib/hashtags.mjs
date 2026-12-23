// The hashtags on every post, for the post maker and the Worker. Instagram
// and TikTok are reported to allow at most 5 on a post (checked 23 Dec 2026),
// so each gets 5 that fit it. #fyp is first on every TikTok (Connor, 23 Dec 2026).
export const LIMIT = 5;
// Never on Instagram or Facebook (Connor, 23 Dec 2026), even when typed into a caption.
const TIKTOK_ONLY = /^#(fyp|foryou|foryoupage)$/i;
const POOL = {
  instagram: {
    trainers: ["#personaltrainer", "#onlinecoach", "#fitnesscoach", "#personaltraineruk", "#ptlife", "#strengthcoach"],
    everyone: ["#gymlife", "#personaltrainer", "#fitnesscommunity", "#ukfitness", "#gymhumour", "#workoutmotivation"],
  },
  tiktok: {
    trainers: ["#personaltrainer", "#gymtok", "#fitnesscoach", "#ptlife", "#onlinecoach"],
    everyone: ["#gymtok", "#gymhumour", "#fitnesstok", "#gymlife", "#personaltrainer"],
  },
};
const animated = (p) => p.style === "doodle" || p.labels?.look === "animated";

// The first of each pool always; the others take turns, so posts are not all alike.
function pick(pool, n, seed) {
  let h = 0;
  for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const rest = pool.slice(1);
  return [pool[0], ...rest.map((_, i) => rest[(i + h) % rest.length])].slice(0, n);
}
const forPost = (where, p, fixed, seed) => {
  const own = [...fixed, ...(animated(p) ? ["#animation"] : [])];
  return [...own, ...pick(POOL[where][p.audience === "trainers" ? "trainers" : "everyone"], LIMIT - own.length, seed)];
};
export const instagramTags = (p, seed = p.id) => forPost("instagram", p, ["#LiftRuna"], seed);
export const tiktokTags = (p, seed = p.id) => forPost("tiktok", p, ["#fyp", "#liftruna"], seed);

const isTag = (l) => l.trim().startsWith("#");
export const withoutTags = (caption) => String(caption).split("\n").filter((l) => !isTag(l)).join("\n").replace(/#(fyp|foryou|foryoupage)\b/gi, "").replace(/#(\w+)/g, "$1").trim();
// The captions as they are posted. Instagram and Facebook keep the caption's
// own hashtags (at most 5), or get ours when it has none.
export function instagramCaption(p) {
  const own = [...new Set(String(p.caption).match(/#\w+/g) ?? [])].filter((t) => !TIKTOK_ONLY.test(t)).slice(0, LIMIT);
  return `${withoutTags(p.caption)}\n\n${(own.length ? own : instagramTags(p)).join(" ")}`;
}
export const tiktokCaption = (p) => `${withoutTags(p.caption)}\n\n${tiktokTags(p).join(" ")}`;
