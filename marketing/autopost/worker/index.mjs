// LiftRuna posts Worker (D86), on Cloudflare's free plan.
// - Answers Connor's Telegram taps the moment he makes them (Telegram webhook).
// - Keeps every draft and its status, the slide images and the trend inbox
//   in Workers KV.
// - At the posting times (cron), posts the oldest approved draft to
//   Instagram, once Instagram is connected.
// - The daily GitHub job sends drafts here with a shared secret.
// It obeys only Connor's Telegram chat. No member or app data is involved.
import rules from "../data/safety.json";
import { instagramCaption, tiktokCaption } from "../lib/hashtags.mjs";
import { report } from "../lib/results.mjs";
import { makeChecks } from "../lib/safety-core.mjs";

const { check } = makeChecks(rules);

const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
const notFound = () => new Response("Not found", { status: 404 });

// Constant-time comparison of secrets.
function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
const authorised = (req, env) => same(req.headers.get("Authorization") ?? "", `Bearer ${env.DRAFTS_SECRET}`);

async function telegram(env, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const out = await res.json();
  if (!out.ok) throw new Error(`Telegram ${method}: ${out.description}`);
  return out.result;
}
const say = (env, text) => telegram(env, "sendMessage", { chat_id: env.TELEGRAM_CHAT_ID, text });

// TikTok pack (D86). TikTok does not approve apps that post to their
// owner's own account, and does not let apps add logos or promotional
// text, so TikTok is posted by Connor by hand: when he approves a draft,
// the video (or the photos, for photo mode) and a ready caption arrive here.
// Telegram fetches the files from this Worker, which serves them only once
// the draft is approved.
const escHtml = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

// Weekly TikTok batch (Connor, 25 Nov 2026): every Sunday at 21:00, the
// approved posts not yet batched, laid out at 3 a day for the coming week
// (08:00, 13:00 and 19:00 UK time), each with its media and caption, ready
// to schedule in TikTok Studio, which posts them at those times.
const TIKTOK_TIMES = ["08:00", "13:00", "16:30", "19:00"];

// Since 23 Dec 2026 an approved post gets the next free TikTok time straight
// away (not only on Sundays), so its results are in within days. The Worker
// hands posts to Buffer when it wakes, so the first possible time is just
// after its next wake-up (UTC hours of the daily crons in wrangler.toml).
const WAKES = [[8, 0], [12, 30], [16, 0], [18, 30]];
function freeSlots(drafts, now = Date.now(), count = 1) {
  const day = new Date(now), at = (d, h, m) => Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + d, h, m);
  const wake = [0, 1].flatMap((d) => WAKES.map(([h, m]) => at(d, h, m))).find((w) => w > now);
  const taken = new Set(drafts.map((d) => d.tiktokDueAt).filter(Boolean));
  const out = [];
  for (let d = 0; out.length < count && d < 60; d++) for (const time of TIKTOK_TIMES) {
    const slot = ukTime(new Date(at(d, 12, 0)), time);
    if (Date.parse(slot) >= wake + 15 * 60_000 && !taken.has(slot) && out.length < count) out.push(slot);
  }
  return out;
}
const slotLabel = (iso) => new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

// TikTok through Buffer (Connor, 13 Dec 2026). Buffer is a TikTok-approved
// partner, so it can post to the LiftRuna TikTok account at set times. The
// Sunday plan gives each approved post a UK time slot; each morning the
// posts due in the next 36 hours are handed to Buffer (the free plan holds
// at most 10 waiting posts). TikTok's "Promotional content" label is set on
// every post. If Buffer refuses one, the hand-posting pack is sent instead.
// Without BUFFER_API_KEY the old packs are used.
const BUFFER_WINDOW_MS = 36 * 3_600_000;

// The UTC time of a UK clock time on a given day (handles summer time).
function ukTime(day, hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  const guess = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), h, m);
  const label = new Date(guess).toLocaleString("en-GB", { timeZone: "Europe/London", timeZoneName: "shortOffset" });
  const offset = Number(label.match(/GMT([+-]\d+)/)?.[1] ?? 0);
  return new Date(guess - offset * 3_600_000).toISOString();
}

async function buffer(env, query, variables) {
  const res = await fetch("https://api.buffer.com", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.BUFFER_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || out.errors?.length) throw new Error(`Buffer: ${out.errors?.[0]?.message ?? `HTTP ${res.status}`}`);
  return out.data;
}

// Buffer fetches the file from this Worker (public once a draft is approved).
async function bufferUpload(env, url, name) {
  const res = await fetch("https://uploads.buffer.com/uploads/url", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.BUFFER_API_KEY}`, "Content-Type": "application/json", Prefer: "wait=30" },
    body: JSON.stringify({ url, metadata: { name, organizationId: env.BUFFER_ORG_ID } }),
  });
  const out = await res.json().catch(() => ({}));
  const id = out.id ?? out.asset?.id ?? out.data?.id;
  if (!res.ok || !id) throw new Error(`Buffer upload ${res.status}: ${JSON.stringify(out).slice(0, 200)}`);
  return id;
}

// Every TikTok starts its hashtags with #fyp (lib/hashtags.mjs).
const tiktokText = tiktokCaption;

// Takes a post back out of Buffer (rejected, or its caption changed).
async function pullFromBuffer(env, d) {
  const { deletePost: r } = await buffer(env, `mutation($input: DeletePostInput!) { deletePost(input: $input) { __typename ... on VoidMutationError { message } } }`, { input: { id: d.tiktokBufferId } });
  if (r?.__typename !== "DeletePostSuccess") throw new Error(`Buffer: ${r?.message ?? "not removed"}`);
  delete d.tiktokBufferId;
}

// Puts one draft in Buffer for TikTok. dueAt null with draft = true saves
// it as a Buffer draft (used to test without posting).
async function sendToBuffer(env, d, { dueAt = null, draft = false } = {}) {
  const origin = env.PUBLIC_ORIGIN;
  let assets;
  if (d.format === "video") {
    assets = [{ video: { id: await bufferUpload(env, `${origin}/img/${d.id}/video.mp4`, `${d.id}.mp4`) } }];
  } else {
    assets = [];
    for (let n = 1; n <= Math.min(d.slides ?? 1, 10); n++) {
      const id = await bufferUpload(env, `${origin}/img/${d.id}/${n}.jpg`, `${d.id}-${n}.jpg`);
      assets.push({ image: { id, metadata: { altText: "LiftRuna app screen" } } });
    }
  }
  const text = tiktokText(d);
  const input = {
    channelId: env.BUFFER_CHANNEL_ID,
    text,
    schedulingType: "automatic",
    assets,
    metadata: { tiktok: { isBrandOrganic: true, isAiGenerated: false, ...(d.format === "video" ? {} : { title: text.split("\n")[0].slice(0, 90) }) } },
    ...(draft ? { saveToDraft: true, mode: "addToQueue" } : { mode: "customScheduled", dueAt }),
  };
  const data = await buffer(
    env,
    `mutation CreatePost($input: CreatePostInput!) {
      createPost(input: $input) {
        __typename
        ... on PostActionSuccess { post { id dueAt } }
        ... on MutationError { message }
      }
    }`,
    { input },
  );
  const result = data.createPost;
  if (!result?.post?.id) throw new Error(`Buffer: ${result?.message ?? result?.__typename ?? "no post id"}`);
  return result.post;
}

// Each morning (and after the Sunday plan): hand Buffer the TikTok posts due
// in the next 36 hours. A post whose time has passed, or that Buffer
// refuses, comes to Connor as a hand-posting pack instead.
async function topUpBuffer(env, now = Date.now()) {
  if (!env.BUFFER_API_KEY) return;
  const due = (await allDrafts(env))
    .filter((d) => ["approved", "posted"].includes(d.status) && d.tiktokDueAt && !d.tiktokBufferId && !d.tiktokFallbackSent && Date.parse(d.tiktokDueAt) < now + BUFFER_WINDOW_MS)
    .sort((a, b) => a.tiktokDueAt.localeCompare(b.tiktokDueAt));
  const queued = [];
  for (const d of due) {
    const when = new Date(d.tiktokDueAt).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
    try {
      if (Date.parse(d.tiktokDueAt) < now + 10 * 60_000) throw new Error("its time has already passed");
      const post = await sendToBuffer(env, d, { dueAt: d.tiktokDueAt });
      d.tiktokBufferId = post.id;
      queued.push(`${when} · ${d.id}`);
    } catch (error) {
      await say(env, `🎵 TikTok: couldn't put ${d.id} (${when}) in Buffer: ${String(error.message).slice(0, 200)}. Here it is to post by hand.`);
      await sendTikTokPack(env, d, when).catch(() => {});
      d.tiktokFallbackSent = new Date().toISOString();
    }
    await putDraft(env, d);
  }
  if (queued.length) await say(env, `🎵 Queued for TikTok in Buffer (posts by itself):\n${queued.join("\n")}`);
}

async function sendTikTokBatch(env, now = new Date()) {
  const recent = Date.now() - 14 * 86_400_000;
  const ready = (await allDrafts(env))
    .filter((d) => ["approved", "posted"].includes(d.status) && !d.tiktokBatchedAt && Date.parse(d.approvedAt ?? d.createdAt ?? 0) >= recent)
    .sort((a, b) => (a.approvedAt ?? "").localeCompare(b.approvedAt ?? ""))
    .slice(0, 7 * TIKTOK_TIMES.length);
  if (!ready.length) {
    if (!env.BUFFER_API_KEY) await say(env, "🎵 TikTok week plan: no approved posts this week yet. Approve drafts during the week and they'll be in next Sunday's plan.");
    return 0;
  }
  // Slots from the next Monday.
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + ((8 - now.getUTCDay()) % 7 || 7)));
  const slots = freeSlots(await allDrafts(env), env.BUFFER_API_KEY ? now.getTime() : monday.getTime(), ready.length);
  const slot = (i) => slotLabel(slots[i]);
  const slotAt = (i) => slots[i];
  if (env.BUFFER_API_KEY) {
    for (const [i, d] of ready.entries()) {
      d.tiktokDueAt = slotAt(i);
      d.tiktokBatchedAt = new Date().toISOString();
      await putDraft(env, d);
    }
    await say(
      env,
      `🎵 TikTok week plan: ${ready.length} post${ready.length === 1 ? "" : "s"}, posted by Buffer automatically (with TikTok's "Promotional content" label). ` +
        "Each morning the next day's posts go into Buffer; you'll get a note when they do.\n\n" +
        ready.map((d, i) => `${slot(i)} · ${d.id}`).join("\n") +
        "",
    );
    await topUpBuffer(env);
    return ready.length;
  }
  await say(
    env,
    `🎵 TikTok week plan: ${ready.length} post${ready.length === 1 ? "" : "s"} from ${slot(0)}.\n` +
      "For each one below: save the media, then in TikTok Studio on a computer (tiktok.com/tiktokstudio/upload) upload it, paste the caption, " +
      "turn on Content disclosure → Your brand, choose Schedule and set the date and time shown. TikTok then posts them by itself." +
      "",
  );
  for (const [i, d] of ready.entries()) {
    await sendTikTokPack(env, d, slot(i));
    d.tiktokBatchedAt = new Date().toISOString();
    await putDraft(env, d);
  }
  return ready.length;
}

async function sendTikTokPack(env, d, slot = "") {
  const origin = env.PUBLIC_ORIGIN;
  const chat = env.TELEGRAM_CHAT_ID;
  if (d.format === "video") {
    await telegram(env, "sendVideo", { chat_id: chat, video: `${origin}/img/${d.id}/video.mp4`, supports_streaming: true });
  } else if ((d.slides ?? 1) > 1) {
    const media = Array.from({ length: Math.min(d.slides, 10) }, (_, i) => ({ type: "photo", media: `${origin}/img/${d.id}/${i + 1}.jpg` }));
    await telegram(env, "sendMediaGroup", { chat_id: chat, media });
  } else {
    await telegram(env, "sendPhoto", { chat_id: chat, photo: `${origin}/img/${d.id}/1.jpg` });
  }
  await telegram(env, "sendMessage", {
    chat_id: chat,
    parse_mode: "HTML",
    text:
      (slot ? `📅 <b>${escHtml(slot)}</b> · ${escHtml(d.id)}\n` : `🎵 <b>TikTok pack for ${escHtml(d.id)}</b>\n`) +
      `1. Save the ${d.format === "video" ? "video" : "photos"} above.\n` +
      `2. In TikTok: + → upload${d.format === "video" ? "" : " (photo mode)"} → add a trending sound.\n` +
      "3. Tap the caption below to copy it, and paste it in.\n" +
      "4. Under More options, turn on Content disclosure → Your brand (TikTok's rule for promotional posts).\n\n" +
      `<code>${escHtml(tiktokText(d))}</code>`,
  });
}

const buttons = (id) => ({
  inline_keyboard: [
    [
      { text: "✅ Approve", callback_data: `a:${id}` },
      { text: "❌ Reject", callback_data: `r:${id}` },
    ],
    [{ text: "✏️ Change caption", callback_data: `e:${id}` }],
  ],
});
const results = {
  approved: "✅ Approved: posts at the next posting time",
  rejected: "❌ Rejected",
  posted: "📣 Posted",
};

const getDraft = (env, id) => env.POSTS.get(`draft:${id}`, "json");
const putDraft = (env, d) => env.POSTS.put(`draft:${d.id}`, JSON.stringify(d));

async function allDrafts(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.POSTS.list({ prefix: "draft:", cursor });
    for (const k of page.keys) {
      const d = await env.POSTS.get(k.name, "json");
      if (d) out.push(d);
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
}

async function showResult(env, d) {
  if (!d.telegramMessageId) return;
  const keyboard = results[d.status] ? { inline_keyboard: [[{ text: results[d.status], callback_data: "done" }]] } : buttons(d.id);
  await telegram(env, "editMessageReplyMarkup", { chat_id: env.TELEGRAM_CHAT_ID, message_id: d.telegramMessageId, reply_markup: keyboard }).catch(() => {});
}

// One Telegram update: a tap or a message from Connor.
async function onTelegram(env, update) {
  const from = String(update.callback_query?.from?.id ?? update.message?.from?.id ?? "");
  if (from !== String(env.TELEGRAM_CHAT_ID)) return; // only Connor

  if (update.callback_query) {
    const q = update.callback_query;
    const [action, id] = (q.data ?? "").split(":");
    const d = id ? await getDraft(env, id) : null;
    if (!d || d.status === "posted") {
      await telegram(env, "answerCallbackQuery", { callback_query_id: q.id, text: d ? "Already posted." : "" }).catch(() => {});
      return;
    }
    let note = "";
    if (action === "a") {
      d.status = "approved";
      d.approvedAt = new Date().toISOString();
      note = "Approved ✅";
      if (env.BUFFER_API_KEY && !d.tiktokBatchedAt) {
        d.tiktokDueAt = freeSlots(await allDrafts(env))[0];
        d.tiktokBatchedAt = new Date().toISOString();
        note = `Approved ✅ TikTok: ${slotLabel(d.tiktokDueAt)}`;
      }
    } else if (action === "r") {
      d.status = "rejected";
      note = "Rejected ❌";
      if (d.tiktokBufferId) {
        await pullFromBuffer(env, d).catch(async (error) => say(env, `⚠️ ${d.id} is rejected, but it is still waiting in Buffer for TikTok (${String(error.message).slice(0, 150)}). Delete it in Buffer.`));
      }
      // Its TikTok time is free again.
      if (!d.tiktokBufferId) { delete d.tiktokDueAt; delete d.tiktokBatchedAt; }
    } else if (action === "e") {
      await env.POSTS.put("editing", id);
      note = "Send the new caption as your next message.";
      await say(env, `✏️ Send the new caption for ${id} as your next message.`);
    }
    await telegram(env, "answerCallbackQuery", { callback_query_id: q.id, text: note }).catch(() => {});
    if (action !== "e") {
      await putDraft(env, d);
      await showResult(env, d);
    }
    // Instant pack on approval: off by default now that TikTok comes in the
    // Sunday batch (TIKTOK_PACK_ON_APPROVE = "true" turns it back on).
    if (action === "a" && !d.tiktokPackSent && env.TIKTOK_PACK_ON_APPROVE === "true") {
      try {
        await sendTikTokPack(env, d);
        d.tiktokPackSent = new Date().toISOString();
        await putDraft(env, d);
      } catch (error) {
        await say(env, `Couldn't send the TikTok pack for ${d.id}: ${String(error.message).slice(0, 200)}`);
      }
    }
    return;
  }

  const text = update.message?.text?.trim();
  if (!text || text.startsWith("/")) return;
  const editing = await env.POSTS.get("editing");
  const d = editing ? await getDraft(env, editing) : null;
  if (d && d.status !== "posted") {
    const problems = check(text);
    if (problems.length) {
      await say(env, `Caption not changed: ${problems.join(", ")}. Send another, or tap Approve to keep the old one.`);
      return;
    }
    d.caption = text;
    d.captionEditedAt = new Date().toISOString();
    if (d.tiktokBufferId) await pullFromBuffer(env, d).catch(async () => say(env, `⚠️ ${d.id} was already waiting in Buffer for TikTok with the old caption. Change it in Buffer.`));
    await putDraft(env, d);
    await env.POSTS.delete("editing");
    await say(env, `New caption saved for ${d.id}. Tap ✅ Approve on it when you're happy.`);
    return;
  }
  const inbox = (await env.POSTS.get("inbox", "json")) ?? [];
  inbox.push({ at: new Date().toISOString(), text: text.slice(0, 300) });
  await env.POSTS.put("inbox", JSON.stringify(inbox.slice(-100)));
  await say(env, `Saved to the trend inbox: "${text.slice(0, 80)}". Tomorrow's drafts will build on it.`);
}

// Instagram (official "Instagram API with Instagram Login"). Images are
// fetched by Instagram from this Worker, and only once a draft is approved.
// The key: the renewed one in storage if there is one, else the first one.
const igToken = async (env) => (await env.POSTS.get("ig_token")) ?? env.IG_TOKEN;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function instagram(env, path, params, method = "POST") {
  const version = env.IG_API_VERSION ? `${env.IG_API_VERSION}/` : "";
  const query = method === "GET" ? `?${new URLSearchParams(params)}` : "";
  // New Meta apps use "Unified login": graph.facebook.com (IG_GRAPH_HOST).
  const res = await fetch(`https://${env.IG_GRAPH_HOST || "graph.facebook.com"}/${version}${path}${query}`, {
    method,
    headers: { Authorization: `Bearer ${await igToken(env)}` },
    ...(method === "POST" ? { body: new URLSearchParams(params) } : {}),
  });
  const out = await res.json();
  if (!res.ok || out.error) throw new Error(`Instagram ${path}: ${out.error?.message ?? res.status}`);
  return out;
}

// Instagram prepares each picture or video before it can be published.
// Videos take longer: up to about 4 minutes.
async function ready(env, container, video = false) {
  for (let i = 0; i < (video ? 48 : 10); i++) {
    const { status_code: status } = await instagram(env, container, { fields: "status_code" }, "GET");
    if (status === "FINISHED") return;
    if (status === "ERROR" || status === "EXPIRED") throw new Error(`Instagram could not prepare the ${video ? "video" : "picture"} (${status})`);
    await sleep(video ? 5000 : 3000);
  }
  throw new Error(`Instagram took too long to prepare the ${video ? "video" : "picture"}`);
}

async function publish(env, d, origin) {
  d = { ...d, caption: instagramCaption(d) };
  const url = (n) => `${origin}/img/${d.id}/${n}.jpg`;
  const user = env.IG_USER_ID;
  let creation;
  if (d.format === "video") {
    // A Reel, also shown in the main feed.
    creation = await instagram(env, `${user}/media`, { media_type: "REELS", video_url: `${origin}/img/${d.id}/video.mp4`, caption: d.caption, share_to_feed: "true" });
    await ready(env, creation.id, true);
    return (await instagram(env, `${user}/media_publish`, { creation_id: creation.id })).id;
  }
  if (d.slides === 1) {
    creation = await instagram(env, `${user}/media`, { image_url: url(1), caption: d.caption });
  } else {
    const children = [];
    for (let n = 1; n <= Math.min(d.slides, 20); n++) {
      const child = await instagram(env, `${user}/media`, { image_url: url(n), is_carousel_item: "true" });
      await ready(env, child.id);
      children.push(child.id);
    }
    creation = await instagram(env, `${user}/media`, { media_type: "CAROUSEL", children: children.join(","), caption: d.caption });
  }
  await ready(env, creation.id);
  const done = await instagram(env, `${user}/media_publish`, { creation_id: creation.id });
  return done.id;
}

// Keeping the key working, checked once a day at the first posting time.
// - Unified login (graph.facebook.com): a system-user key, which Meta says
//   by default does not expire. It is checked daily; if Meta stops
//   accepting it, Connor is told in Telegram before a post is missed.
// - Instagram login (graph.instagram.com, older apps): keys last 60 days and
//   are renewed weekly, the renewed key kept in storage, never shown.
async function renewKey(env) {
  if (!(await igToken(env))) return;
  if ((env.IG_GRAPH_HOST || "graph.facebook.com") === "graph.facebook.com") {
    const today = new Date().toISOString().slice(0, 10);
    if ((await env.POSTS.get("ig_token_checked_on")) === today) return;
    await env.POSTS.put("ig_token_checked_on", today);
    try {
      await instagram(env, `${env.IG_USER_ID}`, { fields: "username" }, "GET");
    } catch (error) {
      await say(env, `⚠️ Meta isn't accepting the Instagram key: ${String(error.message).slice(0, 200)}. Posts can't go out until a new key is made in the Meta app (Generate token) and saved again.`);
    }
    return;
  }
  const last = await env.POSTS.get("ig_token_renewed_at");
  if (!last) {
    await env.POSTS.put("ig_token_renewed_at", new Date().toISOString());
    return;
  }
  if (Date.now() - Date.parse(last) < 7 * 86_400_000) return;
  try {
    const params = new URLSearchParams({ grant_type: "ig_refresh_token", access_token: await igToken(env) });
    const res = await fetch(`https://graph.instagram.com/refresh_access_token?${params}`);
    const out = await res.json();
    if (!out.access_token) throw new Error(out.error?.message ?? `status ${res.status}`);
    await env.POSTS.put("ig_token", out.access_token);
    await env.POSTS.put("ig_token_renewed_at", new Date().toISOString());
  } catch (error) {
    await say(env, `⚠️ Couldn't renew the Instagram key: ${String(error.message).slice(0, 200)}. It will try again tomorrow; if it keeps failing, the key needs making again in the Meta app.`);
  }
}

// Facebook Page (Pages API). FB_SYSTEM_TOKEN is the business portfolio's
// system-user key (never expires); the Page's own key is fetched from it
// (/me/accounts) and kept for a day.
async function graph(path, params, token, method = "POST", host = "graph.facebook.com") {
  const v = "v27.0";
  const query = method === "GET" ? `?${new URLSearchParams({ ...params, access_token: token })}` : "";
  const res = await fetch(`https://${host}/${v}/${path}${query}`, {
    method,
    ...(method === "POST" ? { body: new URLSearchParams({ ...params, access_token: token }) } : {}),
  });
  const out = await res.json();
  if (!res.ok || out.error) throw new Error(`Facebook ${path}: ${out.error?.message ?? res.status}`);
  return out;
}

async function pageToken(env) {
  // A Page key made from a long-lived personal key does not expire.
  if (env.FB_PAGE_TOKEN) return env.FB_PAGE_TOKEN;
  const cached = await env.POSTS.get("fb_page_token");
  if (cached) return cached;
  const { data } = await graph("me/accounts", { fields: "id,access_token" }, env.FB_SYSTEM_TOKEN, "GET");
  const page = data.find((p) => p.id === String(env.FB_PAGE_ID));
  if (!page) throw new Error("the key can no longer reach the LiftRuna Page");
  await env.POSTS.put("fb_page_token", page.access_token, { expirationTtl: 86_400 });
  return page.access_token;
}

async function publishFacebook(env, d, origin) {
  d = { ...d, caption: instagramCaption(d) };
  const token = await pageToken(env);
  const page = env.FB_PAGE_ID;
  const url = (n) => `${origin}/img/${d.id}/${n}.jpg`;
  if (d.format === "video") {
    // Facebook Reel: start, let Facebook fetch the file, wait, then publish.
    const { video_id: video } = await graph(`${page}/video_reels`, { upload_phase: "start" }, token);
    const up = await fetch(`https://rupload.facebook.com/video-upload/v27.0/${video}`, {
      method: "POST",
      headers: { Authorization: `OAuth ${token}`, file_url: `${origin}/img/${d.id}/video.mp4` },
    });
    if (!up.ok) throw new Error(`Facebook video upload: ${(await up.text()).slice(0, 200)}`);
    for (let i = 0; i < 40; i++) {
      const { status } = await graph(video, { fields: "status" }, token, "GET");
      if (status?.uploading_phase?.status === "complete" || status?.video_status === "upload_complete" || status?.video_status === "ready") break;
      if (status?.video_status === "error") throw new Error("Facebook could not process the video");
      await sleep(5000);
    }
    await graph(`${page}/video_reels`, { video_id: video, upload_phase: "finish", video_state: "PUBLISHED", description: d.caption }, token);
    return video;
  }
  if (d.slides === 1) return (await graph(`${page}/photos`, { url: url(1), caption: d.caption }, token)).post_id;
  const media = {};
  for (let n = 1; n <= Math.min(d.slides, 10); n++) {
    const { id } = await graph(`${page}/photos`, { url: url(n), published: "false" }, token);
    media[`attached_media[${n - 1}]`] = JSON.stringify({ media_fbid: id });
  }
  return (await graph(`${page}/feed`, { message: d.caption, ...media }, token)).id;
}

// Where an approved draft goes: Instagram, and the Facebook Page once
// connected. Each is posted once; a failure is retried at the next posting
// time without posting twice where it already worked.
const channels = (env) => [
  ...(env.IG_USER_ID ? [{ key: "igMediaId", name: "Instagram", go: publish }] : []),
  ...((env.FB_PAGE_TOKEN || env.FB_SYSTEM_TOKEN) && env.FB_PAGE_ID ? [{ key: "fbPostId", name: "Facebook", go: publishFacebook }] : []),
];

// At each posting time: the oldest approved draft goes out.
async function postNext(env) {
  // Weekly drafts are dated for their day; none goes out before it.
  const today = new Date().toISOString().slice(0, 10);
  const next = (await allDrafts(env)).find((d) => d.status === "approved" && (d.date ?? "") <= today);
  if (!next) return;
  const to = channels(env);
  if (!to.length || !(await igToken(env)) || !env.PUBLIC_ORIGIN) {
    if (!next.toldNotConnected) {
      next.toldNotConnected = true;
      await putDraft(env, next);
      await say(env, `${next.id} is approved, but Instagram isn't connected yet, so it was not posted. It will go out once Instagram is connected.`);
    }
    return;
  }
  const done = [];
  const failed = [];
  for (const ch of to) {
    if (next[ch.key]) continue;
    try {
      next[ch.key] = await ch.go(env, next, env.PUBLIC_ORIGIN);
      done.push(ch.name);
    } catch (error) {
      failed.push(`${ch.name}: ${String(error.message).slice(0, 200)}`);
    }
    await putDraft(env, next);
  }
  if (to.every((ch) => next[ch.key])) {
    next.status = "posted";
    next.postedAt = new Date().toISOString();
    await putDraft(env, next);
    await showResult(env, next);
  }
  if (done.length) await say(env, `📣 Posted to ${done.join(" and ")}: "${next.hook}"`);
  if (failed.length) {
    next.lastError = failed.join(" | ");
    await putDraft(env, next);
    await say(env, `⚠️ Couldn't post ${next.id} to ${failed.join("; ")}. It will be tried again at the next posting time.`);
  }
}

// The results of every post (Connor, 23 Dec 2026), collected each morning:
// TikTok's through Buffer (views, how long people watch, likes, comments,
// shares), Instagram's likes and comments, and its saves, shares and views
// once the Meta key may read them. Totals per post only, nothing about people.
// Buffer forgets after about a month, so they are kept here.
async function collectResults(env) {
  const kept = (await env.POSTS.get("results", "json")) ?? { rows: [] };
  const rows = new Map(kept.rows.map((r) => [r.id, r]));
  const drafts = (await allDrafts(env)).filter((d) => d.tiktokBufferId || d.igMediaId);
  for (const d of drafts) {
    const old = rows.get(d.id) ?? {};
    rows.set(d.id, { ...old, id: d.id, hook: d.hook, labels: d.labels ?? { look: "older design", format: d.format, audience: d.audience }, postedAt: d.postedAt });
  }
  const notes = [];
  if (env.BUFFER_API_KEY) {
    try {
      const { posts } = await buffer(env, `query($input: PostsInput!) { posts(first: 100, input: $input) { edges { node { id sentAt metrics { type value } } } } }`, { input: { organizationId: env.BUFFER_ORG_ID, filter: { channelIds: [env.BUFFER_CHANNEL_ID], status: ["sent"] }, sort: [{ field: "dueAt", direction: "desc" }] } });
      const byId = new Map(posts.edges.map(({ node }) => [node.id, node]));
      for (const d of drafts) {
        const node = byId.get(d.tiktokBufferId);
        if (!node?.metrics?.length) continue;
        const m = Object.fromEntries(node.metrics.map((x) => [x.type, x.value]));
        rows.get(d.id).tiktok = { sentAt: node.sentAt, views: m.views ?? 0, watch: Math.round((m.averageTimeWatched ?? 0) * 10) / 10, likes: m.reactions ?? m.likes ?? 0, comments: m.comments ?? 0, shares: m.shares ?? 0, reach: m.reach ?? 0 };
      }
    } catch (error) { notes.push(`TikTok: ${String(error.message).slice(0, 150)}`); }
  }
  // Instagram: likes and comments for many posts in one request.
  const ig = drafts.filter((d) => d.igMediaId).slice(-45);
  try {
    if (ig.length) {
      const { data } = await instagram(env, `${env.IG_USER_ID}/media`, { fields: "id,like_count,comments_count", limit: "60" }, "GET");
      const got = Object.fromEntries((data ?? []).map((m) => [m.id, m]));
      for (const d of ig) if (got[d.igMediaId]) rows.get(d.id).instagram = { ...rows.get(d.id).instagram, likes: got[d.igMediaId].like_count ?? 0, comments: got[d.igMediaId].comments_count ?? 0 };
    }
  } catch (error) { notes.push(`Instagram: ${String(error.message).slice(0, 150)}`); }
  try {
    for (const d of ig.slice(-12)) {
      const { data } = await instagram(env, `${d.igMediaId}/insights`, { metric: "views,reach,saved,shares" }, "GET");
      const m = Object.fromEntries((data ?? []).map((x) => [x.name, x.values?.[0]?.value ?? 0]));
      rows.get(d.id).instagram = { ...rows.get(d.id).instagram, ...m };
    }
  } catch (error) { notes.push(`Instagram views and saves: ${String(error.message).slice(0, 150)}`); }
  const out = { at: new Date().toISOString(), notes, rows: [...rows.values()].slice(-400) };
  await env.POSTS.put("results", JSON.stringify(out));
  return out;
}
const weeklyReport = async (env) => say(env, `📊 What worked this week\n\n${report((await collectResults(env)).rows)}`.slice(0, 4000));

const worker = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);

    // Telegram calls this for every tap and message (secret header checked).
    if (req.method === "POST" && url.pathname === "/telegram") {
      if (!same(req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "", env.WEBHOOK_SECRET)) return notFound();
      try {
        await onTelegram(env, await req.json());
      } catch (error) {
        console.log(`telegram update failed: ${error.message}`);
      }
      return new Response("ok");
    }

    // Slide images: public only once a draft is approved or posted, so
    // Instagram can fetch them. Drafts are never public.
    if (req.method === "GET" && parts[0] === "img" && parts.length === 3) {
      const d = await getDraft(env, parts[1]);
      if (!d || !["approved", "posted"].includes(d.status)) return notFound();
      if (parts[2] === "video.mp4") {
        const vid = await env.POSTS.get(`video:${d.id}`, "arrayBuffer");
        return vid ? new Response(vid, { headers: { "Content-Type": "video/mp4", "Cache-Control": "public, max-age=3600" } }) : notFound();
      }
      // JPEG: the only picture format Instagram accepts.
      const n = parts[2].replace(/\.jpg$/, "");
      const img = await env.POSTS.get(`img:${d.id}:${n}`, "arrayBuffer");
      return img ? new Response(img, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600" } }) : notFound();
    }

    // Everything below is for the daily GitHub job only.
    if (!authorised(req, env)) return notFound();
    if (req.method === "PUT" && parts[0] === "drafts" && parts.length === 2) {
      const d = await req.json();
      if (d.id !== parts[1]) return json({ error: "id mismatch" }, 400);
      const existing = await getDraft(env, d.id);
      await putDraft(env, { ...d, status: existing?.status ?? "draft", createdAt: existing?.createdAt ?? new Date().toISOString() });
      return json({ ok: true });
    }
    if (req.method === "PUT" && parts[0] === "drafts" && parts[2] === "video" && parts.length === 3) {
      await env.POSTS.put(`video:${parts[1]}`, await req.arrayBuffer(), { expirationTtl: 60 * 60 * 24 * 14 });
      return json({ ok: true });
    }
    if (req.method === "PUT" && parts[0] === "drafts" && parts[2] === "img" && parts.length === 4) {
      await env.POSTS.put(`img:${parts[1]}:${Number(parts[3])}`, await req.arrayBuffer(), { expirationTtl: 60 * 60 * 24 * 14 });
      return json({ ok: true });
    }
    // Background music: private, because the licence does not allow sharing
    // the tracks as files. Only the video maker, with the secret, reads them.
    if (parts[0] === "music" && parts.length === 2 && /^[a-z0-9-]+\.mp3$/.test(parts[1])) {
      if (req.method === "PUT") {
        await env.POSTS.put(`music:${parts[1]}`, await req.arrayBuffer());
        return json({ ok: true });
      }
      if (req.method === "GET") {
        const track = await env.POSTS.get(`music:${parts[1]}`, "arrayBuffer");
        return track ? new Response(track, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" } }) : notFound();
      }
    }
    // What the daily trend check found and wrote (trends-upload.mjs).
    if (url.pathname === "/trends") {
      if (req.method === "GET") return json((await env.POSTS.get("trends", "json")) ?? null);
      if (req.method === "PUT") {
        const t = await req.json();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(t?.date ?? "") || !Array.isArray(t.posts)) return json({ error: "needs date and posts" }, 400);
        await env.POSTS.put("trends", JSON.stringify(t));
        return json({ ok: true });
      }
    }
    // What worked and what didn't. POST collects the latest figures first.
    if (url.pathname === "/results" && ["GET", "POST"].includes(req.method)) {
      return json(req.method === "POST" ? await collectResults(env) : (await env.POSTS.get("results", "json")) ?? { rows: [] });
    }
    if (req.method === "POST" && url.pathname === "/report") {
      await weeklyReport(env);
      return json({ ok: true });
    }
    if (req.method === "GET" && url.pathname === "/state") {
      return json({ drafts: await allDrafts(env), inbox: (await env.POSTS.get("inbox", "json")) ?? [] });
    }
    if (req.method === "POST" && url.pathname === "/inbox/used") {
      const inbox = (await env.POSTS.get("inbox", "json")) ?? [];
      await env.POSTS.put("inbox", JSON.stringify(inbox.map((i) => ({ ...i, used: true }))));
      return json({ ok: true });
    }
    if (req.method === "POST" && url.pathname === "/post-now") {
      await postNext(env);
      return json({ ok: true });
    }
    // Sends the morning update now (testing).
    if (req.method === "POST" && url.pathname === "/morning") {
      await morningUpdate(env);
      return json({ ok: true });
    }
    // Test: saves an approved or posted draft as a Buffer DRAFT (nothing is
    // posted to TikTok). POST /buffer-test/<draft id>.
    if (req.method === "POST" && parts[0] === "buffer-test" && parts.length === 2) {
      const d = await getDraft(env, parts[1]);
      if (!d || !["approved", "posted"].includes(d.status)) return json({ error: "no approved or posted draft with that id" }, 404);
      try {
        return json({ post: await sendToBuffer(env, d, { draft: true }) });
      } catch (error) {
        return json({ error: String(error.message) }, 502);
      }
    }
    // Hands Buffer the TikTok posts due in the next 36 hours now.
    if (req.method === "POST" && url.pathname === "/buffer-topup") {
      await topUpBuffer(env);
      return json({ ok: true });
    }
    // Sends the weekly TikTok batch now (testing, or a missed Sunday).
    if (req.method === "POST" && url.pathname === "/tiktok-batch") {
      return json({ sent: await sendTikTokBatch(env) });
    }
    // Sends (again) the TikTok pack for an approved or posted draft.
    if (req.method === "POST" && parts[0] === "tiktok-pack" && parts.length === 2) {
      const d = await getDraft(env, parts[1]);
      if (!d || !["approved", "posted"].includes(d.status)) return json({ error: "not approved" }, 400);
      await sendTikTokPack(env, d);
      d.tiktokPackSent = new Date().toISOString();
      await putDraft(env, d);
      return json({ ok: true });
    }
    return notFound();
  },

  async scheduled(event, env, ctx) {
    if (event.cron === "0 21 * * SUN") {
      ctx.waitUntil(weeklyReport(env).catch((error) => console.log(`report failed: ${error.message}`)).then(() => sendTikTokBatch(env)));
      return;
    }
    const morning = event.cron === "0 8 * * *";
    ctx.waitUntil(
      renewKey(env)
        .then(() => postNext(env))
        .then(() => (morning ? morningUpdate(env) : null))
        .then(() => topUpBuffer(env))
        .then(() => (morning ? collectResults(env) : null)),
    );
  },
};

// Good-morning message at 08:00 every day (Connor, 28 Nov 2026), so he
// always knows it is running and what is coming, even on quiet days.
async function morningUpdate(env) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const drafts = await allDrafts(env);
  const queue = drafts.filter((d) => d.status === "approved");
  const postedToday = drafts.filter((d) => d.status === "posted" && (d.postedAt ?? "").startsWith(today)).length;
  const waiting = drafts.filter((d) => d.status === "draft" && (d.date ?? "") >= new Date(now.getTime() - 7 * 86_400_000).toISOString().slice(0, 10)).length;
  const sunday = now.getUTCDay() === 0;
  const next = "this evening at 18:00 (tomorrow's 4)";
  const lastDay = queue.length ? new Date(now.getTime() + Math.max(0, Math.ceil((queue.length - (4 - postedToday)) / 4)) * 86_400_000) : null;
  const until = lastDay ? lastDay.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" }) : "";
  const lines = [
    queue.length || postedToday
      ? `☀️ Good morning. Today: ${Math.min(4, postedToday + queue.length)} post${postedToday + queue.length === 1 ? "" : "s"} on Instagram and Facebook (08:00, 12:30, 16:00, 18:30).`
      : "☀️ Good morning. Nothing is approved for today, so nothing will post.",
    queue.length ? `Approved and waiting: ${queue.length}, enough until ${until}.` : "",
    waiting ? `${waiting} draft${waiting === 1 ? "" : "s"} still waiting for you above.` : "",
    `Next drafts: ${next}.`,
    queue.length < 4 ? "Want posts sooner? GitHub → liftruna-social → Actions → Social post drafts → Run workflow, extra = 3." : "",
    sunday ? "Tonight at 21:00: what worked this week." : "",
  ].filter(Boolean);
  await say(env, lines.join("\n"));
}

export default worker;
