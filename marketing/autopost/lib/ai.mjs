// Fresh wording with Google's free Gemini allowance (D86, Connor 25 Nov 2026).
// The templates still choose each post's idea, layout, screens and format;
// Gemini rewrites the words (hook, sub-line, points, A/B options, caption
// body) so 28 drafts a week stay fresh and use that week's trends.
// Everything it writes must still pass: length limits, the safety check,
// the repeat check and Connor's approval. Anything that fails, or any error,
// keeps the template wording. No key (GEMINI_API_KEY) means templates only.
// Posts carry no personal data, so the free tier's data use is acceptable.
import { readFileSync } from "node:fs";
import { DRAWINGS, FACES } from "./cartoon.mjs";
import { SCREENS } from "./phone.mjs";
import { check } from "./safety.mjs";

const MODEL = () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const FEATURES = [
  "trainer workspaces with a week-at-a-glance home",
  "invite links for clients (one use, last 7 days)",
  "client list with private labels and colours",
  "plans/programmes that trainers assign and clients follow",
  "bookings: clients request sessions, trainers confirm, reminders and phone notifications",
  "private messages between trainer and client",
  "a community feed: posts, photos, likes, comments, following",
  "public trainer pages (services, gyms, videos) and a UK trainer directory",
];

const prompt = (posts, ctx) => `You write social media posts for LiftRuna, a UK app for personal trainers and their clients (closed beta).
Voice: confident, warm, punchy, British English, no hype, no emojis in hooks, no hashtags (they are added separately).
Rewrite the words of each post below so it is fresh and scroll-stopping. Keep each post's purpose, audience and structure:
same number of points (each point: a short bold line and a short explanation) and options if present.
This week's topical context: ${ctx.context || "nothing special"}.
Use that context ONLY in posts that are already about it (their "about" field names it); never drag it into other posts.
Never say a sport or trend is booming, exploding or growing unless the context above says it is getting more attention.
Hooks already used recently (do NOT reuse or closely echo): ${ctx.recentHooks.slice(-40).map((h) => JSON.stringify(h)).join(", ")}.
Only mention these real features: ${FEATURES.join("; ")}.
Never: weight-loss numbers or promises, diets, fasting, body-shaming, before/after, medical or health claims, guaranteed results,
supplements or steroids, anything aimed at under-18s (no school or exam themes), invented statistics, testimonials or user numbers,
promises that a trainer's business, followers, income or clients will grow, or claims about how secure the app is.
LiftRuna has NO workout logging or personal bests for members yet, NO payments, invoices, nutrition or food tracking, habit tracking, check-ins, AI, wearables or video calls: never mention them.
Limits: hook at most 60 characters; sub at most 110; point title at most 32; point detail at most 55; option at most 22; body at most 300.
Return ONLY JSON: {"posts":[{"i":<index>,"hook":"","sub":"","points":[["",""]],"options":["",""],"body":""}]}.
"body" is the caption text before the call to action (2-4 short lines).
Posts:
${JSON.stringify(posts.map((p, i) => ({ i, audience: p.audience, layout: p.layout, idea: p.idea, about: p.source, hook: p.hook, sub: p.sub, points: p.points, options: p.options })))}`;

// Finds the model's text in either of Google's response shapes.
function textOf(out) {
  const found = [];
  const walk = (v) => {
    if (!v || typeof v !== "object") return;
    if (typeof v.text === "string") found.push(v.text);
    for (const x of Object.values(v)) walk(x);
  };
  walk(out);
  return found.join("\n");
}

// Free-tier models to try in turn (Google's pricing page, 25 Nov 2026).
const MODELS = () => [...new Set([MODEL(), "gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-4-hydrogen"])];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function askModel(model, text) {
  const key = process.env.GEMINI_API_KEY;
  const headers = { "Content-Type": "application/json", "x-goog-api-key": key };
  const base = "https://generativelanguage.googleapis.com/v1beta";
  // generateContent first; the newer Interactions API as a fallback.
  let res = await fetch(`${base}/models/${model}:generateContent`, {
    method: "POST",
    headers,
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text }] }], generationConfig: { responseMimeType: "application/json", temperature: 1 } }),
  });
  if (!res.ok && res.status !== 429 && res.status !== 503) {
    res = await fetch(`${base}/interactions`, {
      method: "POST",
      headers: { ...headers, "Api-Revision": "2026-05-20" },
      body: JSON.stringify({ model, input: text, response_format: { type: "text", mime_type: "application/json" } }),
    });
  }
  if (!res.ok) {
    const error = new Error(`Gemini ${model} ${res.status}: ${(await res.text()).slice(0, 160)}`);
    error.busy = res.status === 429 || res.status === 503;
    throw error;
  }
  const raw = textOf(await res.json());
  const json = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  return JSON.parse(json);
}

// Busy or rate-limited: wait and retry, then try the next free model.
async function ask(text, log) {
  let last;
  for (const model of MODELS()) {
    for (const wait of [0, 8000, 20000]) {
      if (wait) await sleep(wait);
      try {
        return { answer: await askModel(model, text), model };
      } catch (error) {
        last = error;
        if (!error.busy) break;
      }
    }
    log(`  ${model} unavailable, trying another`);
  }
  throw last;
}

const short = (s, n) => typeof s === "string" && s.trim().length > 0 && s.trim().length <= n;

export const aiEnabled = () => Boolean(process.env.GEMINI_API_KEY);

// Rewrites a day's posts in place where the new wording passes every check.
export async function rewrite(posts, { recentHooks, context, similarity, log = () => {} }) {
  if (!aiEnabled() || !posts.length) return posts;
  let answer;
  try {
    const got = await ask(prompt(posts, { recentHooks, context }), log);
    answer = got.answer;
    log(`  written by ${got.model}`);
  } catch (error) {
    log(`  AI writing unavailable (${error.message}); using templates`);
    return posts;
  }
  const seen = [...recentHooks];
  return posts.map((p, i) => {
    const a = (answer.posts ?? []).find((x) => x.i === i);
    if (!a) return p;
    const points = p.points?.length ? a.points : [];
    const ok =
      short(a.hook, 60) &&
      (!p.sub || short(a.sub, 110)) &&
      short(a.body, 320) &&
      (!p.points?.length || (Array.isArray(points) && points.length === p.points.length && points.every((x) => short(x?.[0], 32) && short(x?.[1], 55)))) &&
      (!p.options || (Array.isArray(a.options) && a.options.length === 2 && a.options.every((o) => short(o, 22))));
    if (!ok) {
      log(`  AI wording for ${p.id} broke a length rule; template kept`);
      return p;
    }
    const tags = p.caption.split("\n").filter((l) => l.trim().startsWith("#")).join(" ");
    const caption = `${a.body.trim()}\n\n${p.cta}\n\n${tags}`;
    const all = [a.hook, a.sub, ...points.flat(), ...(a.options ?? []), caption].join("\n");
    const problems = check(all);
    if (problems.length) {
      log(`  AI wording for ${p.id} failed the safety check (${problems.join(", ")}); template kept`);
      return p;
    }
    if (seen.some((h) => similarity(h, a.hook) >= 0.5)) {
      log(`  AI hook for ${p.id} too like an earlier one; template kept`);
      return p;
    }
    seen.push(a.hook);
    return { ...p, hook: a.hook.trim(), sub: p.sub ? a.sub.trim() : "", points: p.points?.length ? points : p.points, options: p.options ? a.options : p.options, caption, writtenBy: "ai" };
  });
}

// New posts in the trending formats (lib/trending.mjs), written by the free
// Gemini model on GitHub, so new ideas do not depend on Connor's computer.
// Everything is checked by problems(); anything that fails is left out.
export async function writeTrendPosts({ examples, recentHooks, learned, problems, log = () => {} }) {
  const clips = Object.entries(JSON.parse(readFileSync(new URL("../data/clips.json", import.meta.url), "utf8")).clips).filter(([k]) => !k.startsWith("phone-") && k !== "wheelchair-press");
  const list = (o) => Object.entries(o).map(([k, v]) => `  ${k}: ${v.shows}`).join("\n");
  const text = `You write short social videos for LiftRuna, a UK app for personal trainers and their clients (closed beta).
What works in fitness now: one small, kind, relatable joke between a coach and a client, a few plain lines on screen, then a pay-off. The app is part of the story. Lower case is fine. British English. The first line must hook with no context.
${learned}
Write 6 posts: 3 real-footage videos, 2 cartoon videos (style "doodle") and 1 carousel. At least 3 for trainers. Each a different idea.
Return ONLY JSON {"posts":[...]} with posts shaped exactly like these examples:
${JSON.stringify([examples[0], examples[1], examples.find((p) => p.format === "carousel"), ...examples.filter((p) => p.style === "doodle").slice(0, 2)])}
Rules for beats:
- Videos: 3 or 4 beats telling one story. Carousels: 4 or 5 beats, each with text and at most 60 characters.
- Real footage beats use "clip" OR "phone" (court, pov or road, each at most once per video; court not in carousels) with "screen" and/or "notice". Text over a phone: at most 60 characters.
- Cartoon beats use "draw" only. draw "phone" needs "who" (client or coach) and a "screen" and/or "notice". draw "chat" needs "lines" and "moods". Text at most 70 characters, and at most 36 on a draw "phone" beat.
- The words must match exactly what the clip, drawing or screen shows. Never mix cartoon and real footage. Every post shows the app at least once.
Clips:
${list(Object.fromEntries(clips))}
Drawings (moods and face can be ${FACES.join(", ")}):
${list(DRAWINGS)}
Screens (the real app):
${list(SCREENS)}
The coach's screens: confirm, plan, invite, trainer-home. The client's: booking, join. Either: feed, trainer-page. Never say a client reads or follows a plan on the plan screen: it shows the coach making it.
Only booking-request may have a screen too, and only confirm or trainer-home. In the drawing "sofa" the client is asleep, never reading.
Notices: booking-request (coach gets it), booking-confirmed (client gets it), message-client (coach gets it, from a client), message-trainer (client gets it, from the coach).
Only these features exist: ${FEATURES.join("; ")}.
Never mention: personal bests, workout logging, check-ins, food, diet, weight, payments, AI, speed or time saved, results, medical claims, anyone under 18, numbers about LiftRuna, or how anyone looks. Never say a person in a clip uses LiftRuna.
Captions: 1 to 3 short lines, no hashtags, naming LiftRuna and saying it is in closed beta in the UK.
Already used, do not repeat or echo: ${recentHooks.map((h) => JSON.stringify(h)).join(", ")}`;
  try {
    const { answer, model } = await ask(text, log);
    const good = (answer.posts ?? []).filter((p) => {
      const bad = [...problems(p), ...(/#/.test(p.caption ?? "") ? ["has hashtags"] : [])];
      if (bad.length) log(`  new idea left out: ${bad.join("; ").slice(0, 160)}`);
      return !bad.length;
    });
    log(`  ${good.length} new ideas written by ${model}`);
    return good;
  } catch (error) {
    log(`  no new ideas today (${error.message})`);
    return [];
  }
}
