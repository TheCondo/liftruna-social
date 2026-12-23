// Post layouts (D86; redesigned 23 Dec 2026 to stand out in the feed). Each
// returns the HTML for one or more 1080 x 1350 slides, drawn around real,
// unedited LiftRuna screenshots of demo accounts.
// The rules: one flat, loud colour per post (never the same as its neighbours
// in the profile grid), a headline sized to fill its space so it reads at
// thumbnail size, and one big thing to look at.
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const source = join(fileURLToPath(new URL("../../tiktok/source/", import.meta.url)));
const base = pathToFileURL(source + "/").href;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// bg/fg: the card. pop/onPop: highlights, badges and the second colour block.
export const palettes = [
  { name: "ink", bg: "#0c0a14", fg: "#ffffff", pop: "#d4ff3a", onPop: "#0c0a14" },
  { name: "lime", bg: "#d4ff3a", fg: "#0c0a14", pop: "#6d28f5", onPop: "#ffffff" },
  { name: "violet", bg: "#6d28f5", fg: "#ffffff", pop: "#d4ff3a", onPop: "#0c0a14" },
  { name: "paper", bg: "#f5f0e6", fg: "#0c0a14", pop: "#ff5c39", onPop: "#0c0a14" },
  { name: "pink", bg: "#f58bff", fg: "#0c0a14", pop: "#0c0a14", onPop: "#f58bff" },
];

// By date and number, so posts next to or above each other never match.
export function paletteFor(post) {
  const [, date, n] = String(post.id).match(/^(\d{4}-\d{2}-\d{2})-(\d+)$/) ?? [];
  const day = date ? Math.round(Date.parse(date) / 86_400_000) : 0;
  return palettes[(((day * 3 + Number(n ?? 0)) % 5) + 5) % 5];
}

function hash(s) {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h ^ (h >>> 15)) >>> 0;
}

// The headline with a block of colour behind its last word or two.
function hl(text) {
  const words = String(text).trim().split(/\s+/);
  const last = words.at(-1).length < 5 && words.length > 3 ? 2 : 1;
  const cut = Math.max(0, words.length - last);
  return `${esc(words.slice(0, cut).join(" "))} <span class="hl">${esc(words.slice(cut).join(" "))}</span>`;
}

// Text grown to fill a box: the script below finds the biggest size that fits.
const fit = (html, { w, h, max = 220, style = "" }) =>
  `<div class="fit" data-max="${max}" style="width:${w}px;height:${h}px;${style}"><div class="big">${html}</div></div>`;

const FIT = `<script>
document.fonts.load('800 40px Bricolage').then(() => document.fonts.ready).then(() => {
  for (const box of document.querySelectorAll(".fit")) {
    const t = box.firstElementChild;
    let lo = 24, hi = Number(box.dataset.max);
    while (hi - lo > 1) {
      const mid = (lo + hi) / 2;
      t.style.fontSize = mid + "px";
      if (t.offsetHeight <= box.clientHeight && t.scrollWidth <= box.clientWidth) lo = mid; else hi = mid;
    }
    t.style.fontSize = lo + "px";
  }
  // Longer lists and lines shrink until they fit their box.
  for (const box of document.querySelectorAll(".shrink")) {
    const t = box.firstElementChild;
    for (let z = 1; z > .5 && t.getBoundingClientRect().height > box.clientHeight; z -= .03) t.style.zoom = z;
  }
});
</script>`;

function frame(body, { p, dots = "" }, { bg = p.bg, fg = p.fg, footer = true } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><base href="${base}"><link rel="stylesheet" href="base.css"><style>
html, body { background: ${bg}; color: ${fg}; }
.big { font-family: "Bricolage"; font-weight: 800; letter-spacing: -.05em; line-height: 1; text-wrap: balance; isolation: isolate; }
.hl { position: relative; z-index: -1; background: ${p.pop}; color: ${p.onPop}; padding: 0 .12em .04em; border-radius: .12em; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.tag { display: inline-block; font-weight: 800; font-size: 30px; padding: 12px 24px; border-radius: 999px; border: 4px solid currentColor; }
.sub { color: inherit; font-size: 40px; line-height: 1.25; font-weight: 600; }
.foot { position: absolute; left: 0; right: 0; bottom: 0; height: 164px; padding: 0 64px; background: ${bg}; display: flex; align-items: center; justify-content: space-between; z-index: 8; }
.foot .b { display: flex; align-items: center; gap: 16px; font-family: "Bricolage"; font-weight: 800; font-size: 38px; letter-spacing: -.03em; }
.foot img { width: 64px; height: 64px; border-radius: 16px; }
.foot .c { font-family: "Bricolage"; font-weight: 800; font-size: 36px; letter-spacing: -.02em; padding: 16px 30px; border-radius: 999px; background: ${p.pop}; color: ${p.onPop}; }
.phone { box-shadow: 0 30px 70px rgba(12,10,20,.45); background: ${p.name === "ink" ? p.pop : "#0c0a14"}; border-radius: 74px; padding: 14px; }
.phone .screen { border-radius: 60px; }
.dots { position: absolute; top: 60px; right: 64px; display: flex; gap: 12px; }
.dots i { width: 18px; height: 18px; border-radius: 50%; background: currentColor; opacity: .28; } .dots i.on { opacity: 1; width: 52px; border-radius: 9px; }
.row { display: flex; gap: 26px; align-items: center; }
.num { flex: none; width: 92px; height: 92px; border-radius: 26px; display: grid; place-items: center; background: ${p.pop}; color: ${p.onPop}; font-family: "Bricolage"; font-weight: 800; font-size: 54px; }
.row b { display: block; font-family: "Bricolage"; font-weight: 800; font-size: 54px; letter-spacing: -.04em; line-height: 1; }
.row small { display: block; font-size: 32px; font-weight: 500; line-height: 1.25; margin-top: 8px; opacity: .85; }
.bubble { max-width: 780px; padding: 30px 40px; border-radius: 48px; font-size: 48px; font-weight: 600; line-height: 1.18; }
.them { align-self: flex-start; background: #fff; color: #0c0a14; border-bottom-left-radius: 10px; }
.me { align-self: flex-end; background: ${p.pop}; color: ${p.onPop}; border-bottom-right-radius: 10px; }
</style></head><body>${dots}${body}
${footer ? `<div class="foot"><div class="b"><img src="logo.png">LiftRuna</div><div class="c">DM us BETA</div></div>` : ""}
${FIT}</body></html>`;
}

const tag = (post, style = "") => `<div style="position:absolute;top:56px;left:64px;${style}"><span class="tag">${esc(post.eyebrow)}</span></div>`;
const phone = (file, style) => `<div class="phone" style="${style}"><div class="screen"><img src="${esc(file)}"></div></div>`;

// A big phone rising from the bottom under a full-width headline, or (for
// ideas with a "chat") the problem played out as messages.
function hook(post, ctx) {
  if (post.chat?.length) {
    const lines = post.chat.map(([who, text]) => `<div class="bubble ${who}">${esc(text)}</div>`).join("");
    return [frame(`${tag(post)}
<div style="position:absolute;top:170px;left:64px;right:64px;display:flex;flex-direction:column;gap:22px">${lines}</div>
${fit(hl(post.hook), { w: 952, h: 400, max: 170, style: "position:absolute;left:64px;bottom:190px;display:flex;align-items:flex-end" })}`, ctx)];
  }
  const left = hash(post.id) % 2;
  return [frame(`${tag(post)}
${fit(hl(post.hook), { w: 952, h: 370, max: 180, style: "position:absolute;left:64px;top:160px" })}
${phone(post.screen, `z-index:3;${left ? "left:64px" : "right:64px"};top:590px;width:560px;height:1212px;transform:rotate(${left ? -4 : 4}deg)`)}
<div class="sub" style="position:absolute;${left ? "right:64px" : "left:64px"};top:680px;width:340px;font-size:42px">${esc(post.sub)}</div>`, ctx)];
}

function countdown(post, ctx) {
  return [frame(`${fit(esc(post.days), { w: 952, h: 560, max: 760, style: "position:absolute;left:44px;top:20px;line-height:.8" })}
${fit(`<span class="hl">${esc(Number(post.days) === 1 ? "day" : "days")} to ${esc(post.eventName)}</span>`, { w: 952, h: 130, max: 92, style: "position:absolute;left:64px;top:590px" })}
${fit(esc(post.hook), { w: 952, h: 290, max: 130, style: "position:absolute;left:64px;top:760px" })}
<div class="shrink" style="position:absolute;left:64px;right:64px;top:1068px;height:110px"><div class="sub">${esc(post.sub)}</div></div>`, ctx)];
}

const rows = (post) => post.points.map(([b, s], i) => `<div class="row"><span class="num">${i + 1}</span><div><b>${esc(b)}</b><small>${esc(s)}</small></div></div>`).join("");

function spotlight(post, ctx) {
  return [frame(`${tag(post)}
${fit(hl(post.hook), { w: 952, h: 340, max: 170, style: "position:absolute;left:64px;top:160px" })}
<div class="shrink" style="position:absolute;left:64px;top:590px;width:530px;height:575px"><div style="display:grid;gap:50px">${rows(post)}</div></div>
${phone(post.screen, "z-index:3;left:640px;top:560px;width:520px;height:1126px;transform:rotate(5deg)")}`, ctx)];
}

// A poll split down the middle in two colours.
function question(post, ctx) {
  const { p } = ctx;
  const half = (letter, text, bg, fg, side) => `<div style="position:absolute;${side}:0;top:480px;bottom:0;width:540px;background:${bg};color:${fg}">
  <div class="big" style="position:absolute;left:56px;top:36px;font-size:300px;line-height:1">${letter}</div>
  ${fit(esc(text), { w: 428, h: 250, max: 104, style: "position:absolute;left:56px;top:380px" })}</div>`;
  const [bgB, fgB] = p.name === "ink" ? ["#6d28f5", "#ffffff"] : ["#0c0a14", "#ffffff"];
  return [frame(`${tag(post)}<div class="foot" style="left:auto;right:0;top:54px;bottom:auto;height:72px;background:none"><div class="b"><img src="logo.png">LiftRuna</div></div>
${fit(esc(post.hook), { w: 952, h: 290, max: 150, style: "position:absolute;left:64px;top:158px" })}
${half("A", post.options[0], p.pop === "#0c0a14" ? "#6d28f5" : p.pop, p.pop === "#0c0a14" ? "#ffffff" : p.onPop, "left")}
${half("B", post.options[1], bgB, fgB, "right")}
<div style="position:absolute;left:0;right:0;bottom:56px;text-align:center;z-index:5"><span class="big" style="display:inline-block;background:#fff;color:#0c0a14;font-size:50px;padding:22px 44px;border-radius:999px;letter-spacing:-.03em">Comment A or B</span></div>`, ctx, { footer: false })];
}

function tip(post, ctx) {
  return [frame(`${tag(post)}
${fit(hl(post.hook), { w: 952, h: 730, max: 250, style: "position:absolute;left:64px;top:170px;display:flex;align-items:center" })}
<div class="sub" style="position:absolute;left:64px;right:64px;bottom:200px;font-size:46px;display:flex;gap:28px"><span style="flex:none;width:12px;border-radius:6px;background:${ctx.p.pop}"></span><span>${esc(post.sub)}</span></div>`, ctx)];
}

// Carousels: a cover, the slides, and a closing slide; dots show the way.
function dots(i, n) {
  return `<div class="dots">${Array.from({ length: n }, (_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>`;
}

function cover(post, ctx) {
  // The next slide's colour peeks in from the right: a reason to swipe.
  return frame(`${tag(post)}
${fit(hl(post.hook), { w: 900, h: 860, max: 260, style: "position:absolute;left:64px;top:170px;display:flex;align-items:center" })}
<div style="position:absolute;right:0;top:170px;bottom:170px;width:44px;background:${ctx.p.pop};border-radius:44px 0 0 44px"></div>
<div class="foot"><div class="b"><img src="logo.png">LiftRuna</div><div class="c">Swipe →</div></div>`, ctx, { footer: false });
}

function closing(post, ctx) {
  const { p } = ctx;
  return frame(`<div style="position:absolute;left:64px;right:64px;top:210px">
  <div class="big" style="font-size:92px">${post.audience === "trainers" ? "Want in?" : "Know a trainer?"}<br>Send us this:</div></div>
<div style="position:absolute;right:64px;top:480px;background:${p.bg};color:${p.fg};border-radius:90px 90px 20px 90px;padding:30px 80px 50px"><div class="big" style="font-size:250px;line-height:1">BETA</div></div>
<div class="sub" style="position:absolute;left:64px;right:64px;top:930px;font-size:46px">${esc(post.cta)}</div>
<div class="foot"><div class="b"><img src="logo.png">LiftRuna</div><div class="b">liftruna.com</div></div>`, ctx, { bg: p.pop, fg: p.onPop, footer: false });
}

function steps(post, ctx) {
  const n = post.points.length + 2;
  const at = (i) => ({ ...ctx, dots: dots(i, n) });
  return [
    cover(post, at(0)),
    ...post.points.map(([b, s], i) => frame(`
<div class="big" style="position:absolute;left:44px;top:40px;font-size:420px;line-height:.86;color:${ctx.p.name === "pink" ? "#6d28f5" : ctx.p.pop}">${i + 1}</div>
${fit(esc(b), { w: 430, h: 330, max: 104, style: "position:absolute;left:64px;top:470px" })}
<div class="sub" style="position:absolute;left:64px;top:830px;width:420px">${esc(s)}</div>
${post.stepScreens[i] ? phone(post.stepScreens[i], `z-index:3;right:-30px;top:170px;width:540px;height:1169px;transform:rotate(${i % 2 ? -3 : 3}deg)`) : ""}`, at(i + 1))),
    closing(post, at(n - 1)),
  ];
}

function list(post, ctx) {
  const at = (i) => ({ ...ctx, dots: dots(i, 3) });
  return [
    cover(post, at(0)),
    frame(`<div class="shrink" style="position:absolute;left:64px;right:64px;top:150px;height:1010px;display:flex;align-items:center"><div style="display:grid;gap:80px">${rows(post)
      .replaceAll('class="row"', 'class="row" style="gap:36px;zoom:1.32"')}</div></div>`, at(1)),
    closing(post, at(2)),
  ];
}

const layouts = { hook, countdown, spotlight, question, tip, steps, list };
export const layoutNames = Object.keys(layouts);

// Formats (D86): "single" (one picture, where the layout has one),
// "carousel" (swipe; one-picture layouts get a cover and a closing slide)
// and "video" (the same slides, kept in case the video cannot be made).
export const multiSlide = (layout) => layout === "steps" || layout === "list";

export function draw(post, format = "single") {
  const ctx = { p: paletteFor(post), format };
  const slides = layouts[post.layout](post, ctx);
  if (format === "single" || slides.length > 1) return slides;
  return [cover(post, { ...ctx, dots: dots(0, 3) }), ...slides, closing(post, { ...ctx, dots: dots(2, 3) })];
}
