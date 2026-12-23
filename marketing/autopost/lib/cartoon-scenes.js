// The drawings for the animated posts (runs in the browser, see cartoon.mjs).
// Two characters, the coach (purple top, bun) and the client (yellow top,
// messy hair), drawn in ink with limbs that bend at the knee and elbow. Each
// scene is a function of time that returns the picture at that moment.
const INK = "#1b1a24", PAPER = "#fbf5e6", PURPLE = "#7c5cff", YELLOW = "#ffc53d", NIGHT = "#262a55";
const LW = 9;
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
const pop = (k) => { k = clamp(k); return k === 0 ? 0 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2; }; // overshoots, then settles
const wave = (t, every, from = 0) => Math.sin(((t - from) / every) * Math.PI * 2);
// Moves between poses: [[time, value], ...]; numbers and lists glide, words switch.
function at(t, keys) {
  let i = 0; while (i < keys.length - 1 && t >= keys[i + 1][0]) i++;
  const [t0, a] = keys[i], next = keys[i + 1];
  if (!next || typeof a === "string") return a;
  const k = ease(clamp((t - t0) / (next[0] - t0)));
  return Array.isArray(a) ? a.map((v, j) => lerp(v, next[1][j], k)) : lerp(a, next[1], k);
}
const line = (d, w = LW, c = INK, x = "") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const shape = (d, fill, x = "") => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${LW}" stroke-linejoin="round" ${x}/>`;
const box = (x, y, w, h, r, fill, sw = LW) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const dot = (x, y, r, fill = INK, sw = 0) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const put = (x, y, s, inner, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${Array.isArray(s) ? s.join(" ") : s})">${inner}</g>`;
const words = (x, y, size, s, c = INK, anchor = "middle") => `<text x="${x}" y="${y}" font-family="Bricolage" font-weight="800" font-size="${size}" fill="${c}" text-anchor="${anchor}">${s}</text>`;

// Where the knee or elbow goes for a limb from a to b. Too far: b moves in.
function bend([ax, ay], [bx, by], L1, L2, side) {
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 0.01; const max = L1 + L2 - 1;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const c = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), h = Math.atan2(dy, dx) + side * Math.acos(c);
  return [[ax + Math.cos(h) * L1, ay + Math.sin(h) * L1], [ax + dx, ay + dy]];
}
const tube = (pts, w, c) => { const d = "M" + pts.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L"); return line(d, w + LW * 2, INK) + line(d, w, c); };

const WHO = {
  coach: { skin: "#a9683f", top: PURPLE, legs: "#2f2d45", hair: "bun", shoe: "#fff" },
  client: { skin: "#f3c7a2", top: YELLOW, legs: "#4a6fdc", hair: "messy", shoe: "#ff6b5e" },
};
function head(who, face, o = {}) {
  const c = WHO[who], look = o.look ?? 14, blink = o.blink ? 0.12 : 1;
  let s = "";
  if (c.hair === "bun") s += dot(-52, -78, 34, "#2a1a14", LW);
  s += dot(0, 0, 82, c.skin, LW);
  // Hair over the top of the head.
  if (c.hair === "bun") s += shape("M-82 -4C-90 -70 -40 -96 6 -92C58 -88 84 -50 82 -14C60 -46 20 -52 -10 -50C-50 -48 -66 -30 -82 -4Z", "#2a1a14");
  else s += shape("M-84 0C-96 -34 -84 -62 -66 -72L-72 -104L-38 -90L-20 -120L2 -94L34 -114L42 -84L74 -84L68 -54C80 -40 84 -26 82 -8C66 -40 40 -46 14 -40C-20 -34 -60 -46 -84 0Z", "#5b3418");
  const eye = (x, r, y = 4) => `<ellipse cx="${x + look}" cy="${y}" rx="${r}" ry="${r * 1.15 * blink}" fill="${INK}"/>`;
  const white = (x) => dot(x + look, 2, 21, "#fff", 6) + dot(x + look + (o.gaze?.[0] ?? 3), 2 + (o.gaze?.[1] ?? 0), 8);
  const L = -26, R = 30, m = look, brow = (x, a, y) => line(`M${x + m - 15} ${y + a}L${x + m + 15} ${y - a}`, 8);
  s += `<g>${{
    happy: eye(L, 9) + eye(R, 9) + line(`M${m - 24} 34Q${m + 2} 62 ${m + 30} 32`, 8),
    grin: line(`M${L + m - 14} 6Q${L + m} -12 ${L + m + 14} 6M${R + m - 14} 6Q${R + m} -12 ${R + m + 14} 6`, 8) + `<path d="M${m - 28} 26H${m + 34}Q${m + 28} 66 ${m + 3} 66Q${m - 22} 66 ${m - 28} 26Z" fill="#fff" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>`,
    flat: eye(L, 9) + eye(R, 9) + line(`M${m - 16} 42H${m + 24}`, 8),
    smug: line(`M${L + m - 14} 2H${L + m + 14}M${R + m - 14} 2H${R + m + 14}`, 8) + eye(L, 7, 8) + eye(R, 7, 8) + line(`M${m - 14} 42Q${m + 14} 48 ${m + 32} 26`, 8) + brow(R, 4, -26),
    shock: white(L) + white(R) + brow(L, 5, -38) + brow(R, -5, -38) + `<ellipse cx="${m + 4}" cy="48" rx="13" ry="17" fill="${INK}"/>`,
    wide: white(L) + white(R) + line(`M${m - 12} 46Q${m + 4} 40 ${m + 20} 46`, 8),
    worry: eye(L, 9) + eye(R, 9) + brow(L, 7, -22) + brow(R, -7, -22) + line(`M${m - 22} 48Q${m - 10} 34 ${m + 2} 46T${m + 28} 42`, 8),
    effort: line(`M${L + m - 12} -6L${L + m + 10} 4L${L + m - 12} 14M${R + m + 12} -6L${R + m - 10} 4L${R + m + 12} 14`, 8) + box(m - 20, 32, 46, 20, 8, "#fff", 7),
    asleep: line(`M${L + m - 14} 4Q${L + m} 16 ${L + m + 14} 4M${R + m - 14} 4Q${R + m} 16 ${R + m + 14} 4`, 8) + `<ellipse cx="${m + 4}" cy="44" rx="9" ry="7" fill="${INK}"/>`,
  }[face]}</g>`;
  if (o.sweat) s += `<path d="M${-60} ${-50 + o.sweat * 50}q-14 22 0 26q14 -4 0 -26Z" fill="#7cc7ff" stroke="${INK}" stroke-width="5" opacity="${1 - o.sweat * 0.6}"/>`;
  return s;
}
// p: x, ground, s, f (1 faces right), hip [x,y], lean, hands [far],[near], feet [far],[near], face, tilt
function person(who, p) {
  const c = WHO[who], hip = p.hip ?? [0, -238], lean = ((p.lean ?? 0) * Math.PI) / 180;
  const sh = [hip[0] + Math.sin(lean) * 176, hip[1] - Math.cos(lean) * 176];
  const hd = [sh[0] + Math.sin(lean) * 104 + 6, sh[1] - Math.cos(lean) * 104];
  const feet = p.feet ?? [[-46, -16], [46, -16]], hands = p.hands ?? [[-84, -236], [84, -236]];
  const leg = (f) => { const [k, e] = bend([hip[0], hip[1]], f, 112, 112, p.knee ?? -1); return tube([hip, k, e], 40, c.skin) + tube([hip, [lerp(hip[0], k[0], 0.86), lerp(hip[1], k[1], 0.86)]], 54, c.legs) + shape(`M${e[0] - 26} ${e[1] + 16}V${e[1] - 6}Q${e[0]} ${e[1] - 26} ${e[0] + 20} ${e[1] - 6}Q${e[0] + 52} ${e[1] - 2} ${e[0] + 48} ${e[1] + 16}Z`, c.shoe); };
  const arm = (h, side) => { const from = [sh[0], sh[1] + 22], [k, e] = bend(from, h, 92, 92, side); return tube([from, k, e], 32, c.skin) + tube([from, [lerp(from[0], k[0], 0.8), lerp(from[1], k[1], 0.8)]], 44, c.top) + dot(e[0], e[1], 23, c.skin, LW); };
  const body = arm(hands[0], p.elbow?.[0] ?? 1) + leg(feet[0]) + leg(feet[1]) + (p.behind ?? "") + tube([sh, hip], 104, c.top) + tube([[hip[0] - 14, hip[1] + 8], [hip[0] + 14, hip[1] + 8]], 54, c.legs)
    + line(`M${hip[0] - 50} ${hip[1] - 22}H${hip[0] + 50}`, 7) + tube([[sh[0], sh[1] - 8], [lerp(sh[0], hd[0], 0.5), lerp(sh[1], hd[1], 0.5)]], 30, c.skin)
    + put(hd[0], hd[1], 1, head(who, p.face ?? "happy", p), (p.lean ?? 0) * 0.5 + (p.tilt ?? 0)) + (p.held ?? "") + arm(hands[1], p.elbow?.[1] ?? 1);
  return `<ellipse cx="${p.x}" cy="${p.ground + 4}" rx="${120 * p.s}" ry="${14 * p.s}" fill="${INK}" opacity=".13"/>` + put(p.x, p.ground, [p.s * (p.f ?? 1), p.s], body);
}
const smallPhone = (x, y, r = 0, lit = true) => put(x, y, 1, box(-26, -44, 52, 88, 12, "#22212e") + `<rect x="-17" y="-33" width="34" height="66" rx="5" fill="${lit ? "#bfb0ff" : "#3a394a"}"/>`, r);
const dumbbell = (x, y, s = 1) => put(x, y, s, line("M-40 0H40", 16) + box(-62, -30, 24, 60, 8, "#5a5870") + box(38, -30, 24, 60, 8, "#5a5870"));
const buzz = (x, y, t, s = 1) => { const k = (t * 4) % 1; return put(x, y, s, [0, 1].map((i) => line(`M${-58 - i * 26 - k * 8} -34Q${-76 - i * 26 - k * 8} 0 ${-58 - i * 26 - k * 8} 34M${58 + i * 26 + k * 8} -34Q${76 + i * 26 + k * 8} 0 ${58 + i * 26 + k * 8} 34`, 9, PURPLE)).join("")); };
const bubble = (x, y, s, text, fill = "#fff", tail = -1) => { const w = text.length * 25 + 76; return s <= 0 ? "" : put(x, y, s, shape(`M${-w / 2 + 34} -52H${w / 2 - 34}Q${w / 2} -52 ${w / 2} -18V10Q${w / 2} 44 ${w / 2 - 34} 44H${tail * (w / 2 - 74) + 26}L${tail * (w / 2 - 50)} 78L${tail * (w / 2 - 74) - 22} 44H${-w / 2 + 34}Q${-w / 2} 44 ${-w / 2} 10V-18Q${-w / 2} -52 ${-w / 2 + 34} -52Z`, fill) + words(0, 14, 44, text, fill === "#fff" ? INK : "#fff")); };

// Rooms.
const FLOOR = 1500;
const room = (wall = "#e6defc", floor = "#cdbff3") => `<rect width="1080" height="1920" fill="${wall}"/><rect y="${FLOOR - 40}" width="1080" height="500" fill="${floor}"/>` + line(`M-20 ${FLOOR - 40}H1100`);
const gym = (dx = 0) => room() + `<g transform="translate(${dx} 0)">` + line("M96 1460V760M250 1460V760M96 780H250M96 1000H250", 14) + box(40, 850, 30, 170, 12, "#5a5870") + box(276, 850, 30, 170, 12, "#5a5870") + line("M34 935H312", 12)
  + box(720, 720, 270, 210, 18, "#fff") + line("M720 825H990M855 720V930", 7) + line("M700 1200H1030M720 1200V1460M1010 1200V1460", 14) + dumbbell(790, 1168, 0.8) + dumbbell(930, 1168, 0.8) + "</g>";
const night = () => `<rect width="1080" height="1920" fill="${NIGHT}"/><rect y="1460" width="1080" height="460" fill="#1d2045"/>` + box(690, 560, 280, 340, 20, "#3b4180") + `<path d="M860 640a62 62 0 1 0 40 104a74 74 0 0 1 -40 -104Z" fill="#ffe9a8"/>` + line("M830 560V900M690 730H970", 8);

const SCENES = {
  // The client squats, the coach nods along.
  training(t) {
    const k = (1 - Math.cos((t / 1.5) * Math.PI * 2)) / 2, y = -238 + 112 * k;
    return gym() + person("client", { x: 690, ground: FLOOR, s: 1.18, f: -1, hip: [-34 * k, y], lean: 24 * k, face: k > 0.35 ? "effort" : "flat", sweat: (t * 0.7) % 1, hands: [[52 + 26 * k, y - 118], [60 + 26 * k, y - 112]], elbow: [1, 1], held: dumbbell(64 + 26 * k, y - 128, 0.9) })
      + person("coach", { x: 300, ground: FLOOR, s: 1.18, hands: [[-60, -300], [52 + 6 * wave(t, 0.75), -330 + 10 * wave(t, 0.75)]], elbow: [1, -1], face: "happy", tilt: 5 * wave(t, 1.5), blink: t % 2.6 > 2.48 });
  },
  // The coach's phone buzzes in a session: a look, a tap, a smile.
  buzz(t, d) {
    const up = ease(clamp((t - 0.7) / 0.45)), hand = [lerp(86, 142, up), lerp(-236, -330, up)];
    const shake = t < 1.2 ? 5 * wave(t, 0.09) : 0;
    return gym(40) + person("coach", { x: 500, ground: FLOOR + 40, s: 1.6, hands: [t > 1.7 ? [t < 1.95 ? 150 : 122, -352] : [-84, -236], [hand[0] + shake, hand[1]]], elbow: [1, 1], face: t < 0.7 ? "flat" : t < 1.5 ? "wide" : "grin", gaze: [8, 9], tilt: up * 7, held: smallPhone(hand[0] + shake + 6, hand[1] - 44, 8) })
      + (t < 1.3 ? buzz(500 + (hand[0] + 6) * 1.6, FLOOR + 40 + (hand[1] - 44) * 1.6, t, 1.2) : "") + bubble(850, 900, pop((t - 2) * 3.4) * 1.15, "done!", PURPLE);
  },
  // Wide awake in bed, face lit by the phone.
  bed(t) {
    const glow = 0.5 + 0.06 * wave(t, 0.9), lift = 8 * wave(t, 2.4);
    return night() + words(200, 760, 92, "23:04", "#8f97e6") + box(90, 1090, 60, 480, 22, "#8a5a3b") + box(150, 1230, 270, 150, 60, "#fff")
      + put(330, 1210 + lift * 0.3, 1.45, head("client", t % 2.2 > 2.08 ? "flat" : "wide", { gaze: [9, -4], look: 18 }), 8)
      + shape(`M330 1330Q470 1270 620 1310Q820 1280 980 1340V1560H250Q250 1370 330 1330Z`, "#6f7bea") + line("M560 1330Q590 1440 560 1550M790 1320Q770 1440 800 1550", 7, "#4e58bd") + box(90, 1540, 920, 60, 22, "#8a5a3b")
      + `<path d="M640 ${1016 + lift}L380 1080V1290L640 ${1140 + lift}Z" fill="#d9d2ff" opacity="${glow}"/>` + tube([[600, 1350], [690, 1230], [676, 1130 + lift]], 34, WHO.client.skin) + smallPhoneBig(664, 1070 + lift);
  },
  // The alarm goes; the client shoots up.
  alarm(t) {
    const up = pop((t - 0.9) * 2.6), ring = 14 * wave(t, 0.1);
    return `<rect width="1080" height="1920" fill="#ffe3b8"/><rect y="1460" width="1080" height="460" fill="#f2c98d"/>` + box(690, 560, 280, 340, 20, "#fff3d6") + dot(830, 800, 70, "#ffb03a", LW) + line("M830 560V900M690 730H970", 8)
      + put(820, 1185, 1, box(-120, 90, 240, 26, 8, "#8a5a3b") + line("M-90 116V390M90 116V390", 16) + put(0, 0, 1, dot(-46, -78, 26, "#ff6b5e", LW) + dot(46, -78, 26, "#ff6b5e", LW) + dot(0, 0, 80, "#fff", LW) + words(0, 18, 48, "6:00"), ring)) + buzz(820, 1185, t, 1.5)
      + box(60, 1090, 60, 480, 22, "#8a5a3b") + box(120, 1250, 250, 140, 60, "#fff")
      + (up > 0.02 ? tube([[330, 1390], [330, 1390 - 210 * up]], 130, YELLOW) + tube([[270, 1240], [180, 1130 - 60 * up]], 38, WHO.client.skin) + tube([[390, 1240], [490, 1130 - 60 * up]], 38, WHO.client.skin) : "")
      + put(lerp(290, 330, clamp(up)), lerp(1245, 1070, up), 1.35, head("client", t < 0.9 ? "asleep" : "shock", { look: 12 }), lerp(-60, 4 * wave(t, 0.2), clamp(up)))
      + shape("M110 1390Q330 1330 640 1380V1560H110Z", "#6f7bea") + box(60, 1540, 600, 60, 22, "#8a5a3b");
  },
  // Running to the gym with the bag bouncing.
  run(t) {
    const p = (t / 0.52) * Math.PI * 2, foot = (o) => { const a = p + o; return [Math.cos(a) * 88, -26 - Math.max(0, Math.sin(a)) * 82]; }, hop = Math.abs(Math.sin(p)) * 16;
    const slide = (speed, gap) => -((t * speed) % gap);
    const houses = [0, 1, 2, 3].map((i) => put(i * 420 + slide(260, 420), 0, 1, box(20, 940, 250, 540, 6, ["#ffd9c2", "#d8e6ff"][(i + Math.floor((t * 260) / 420)) % 2]) + shape("M0 940L145 830L290 940Z", "#ff9d85") + box(70, 1030, 60, 80, 4, "#fff") + box(170, 1030, 60, 80, 4, "#fff") + box(110, 1290, 80, 180, 4, "#8a5a3b"))).join("");
    return `<rect width="1080" height="1920" fill="#c9ecff"/>` + dot(860, 700, 80, "#ffd35c", LW) + houses + `<rect y="1460" width="1080" height="460" fill="#b7b4c6"/>` + line("M-20 1460H1100") + [0, 1, 2, 3, 4].map((i) => line(`M${i * 300 + slide(900, 300)} 1660h140`, 16, "#fff")).join("")
      + person("client", { x: 500, ground: FLOOR + 80, s: 1.4, hip: [0, -222 - hop], lean: 16, face: "effort", sweat: (t * 1.6) % 1, feet: [foot(Math.PI), foot(0)], hands: [[60 + Math.cos(p) * 74, -330 - hop], [60 - Math.cos(p) * 74, -330 - hop]], elbow: [1, 1], behind: put(-70, -330 - hop + 10 * Math.sin(p * 2), 1, box(-80, -46, 130, 92, 26, "#ff6b5e") + line("M-50 -46Q-14 -96 26 -46", 9)) })
      + [0, 1, 2].map((i) => line(`M${70 - ((t * 700 + i * 90) % 160)} ${1130 + i * 130}h${120}`, 9, "#fff")).join("");
  },
  // Messages pile up around a coach with too many apps.
  overwhelmed(t) {
    const says = [["does 6 work?", 290, 560, -1], ["or 7?", 850, 590, 1], ["actually Thursday", 370, 700, -1], ["where's my plan?", 800, 740, 1], ["you free??", 220, 860, -1]];
    return room("#ffe1d6", "#f5c3b1") + person("coach", { x: 540, ground: FLOOR + 60, s: 1.3, face: t < 0.7 ? "flat" : t < 1.9 ? "worry" : "shock", gaze: [3 * wave(t, 0.4), 0], look: 4, sweat: (t * 0.9) % 1, tilt: t > 1.9 ? 4 * wave(t, 0.16) : 0, hands: t > 1.3 ? [[-72, -500 + 4 * wave(t, 0.2)], [98, -500 + 4 * wave(t, 0.2)]] : [[-84, -236], [84, -236]], elbow: t > 1.3 ? [-1, 1] : [1, 1] })
      + says.map(([s, x, y, tail], i) => bubble(x, y + 6 * wave(t, 1.6, i), pop((t - 0.35 - i * 0.42) * 3.4), s, i % 2 ? "#fff" : PURPLE, tail)).join("");
  },
  // A jump and a high five.
  highfive(t) {
    const T = t % 1.5, crouch = T < 0.4 ? ease(T / 0.4) : 0, air = T > 0.4 && T < 0.95 ? Math.sin(((T - 0.4) / 0.55) * Math.PI) : 0;
    const y = -238 + 66 * crouch - 120 * air, up = clamp((T - 0.3) * 6) * clamp((1.3 - T) * 6), hit = clamp(1 - Math.abs(T - 0.68) * 7);
    const one = (who, x, f) => person(who, { x, ground: FLOOR + 30, s: 1.3, f, hip: [0, y], lean: 14 * crouch - 6 * air, look: 18, face: up > 0.4 ? "grin" : "happy", feet: [[-46 - 40 * air, -16 - 150 * air], [46 - 20 * air, -16 - 130 * air]], hands: [[lerp(-84, -110, air), y + lerp(-8, -150, air)], [lerp(84, 172, up), y + lerp(-8, -330, up)]], elbow: [1, 1] });
    return gym(-20) + one("coach", 300, 1) + one("client", 780, -1)
      + (hit > 0 ? put(540, FLOOR + 30 + (y - 330) * 1.3, 0.5 + hit * 0.8, [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<g transform="rotate(${a})">${line("M0 -70V-125", 12, "#ff6b5e")}</g>`).join("")) : "");
  },
  // Melted into the sofa until the phone goes.
  sofa(t) {
    const jolt = t > 1.7 ? pop((t - 1.7) * 3) : 0, breathe = 5 * wave(t, 2.2);
    return room("#d5efe6", "#a9d8c8") + box(720, 640, 220, 170, 14, "#fff") + words(830, 742, 40, "REST") + words(830, 784, 32, "DAY")
      + box(90, 1130, 860, 330, 70, "#ff8f7a") + box(50, 1230, 150, 290, 60, "#ff8f7a") + box(840, 1230, 150, 290, 60, "#ff8f7a")
      + tube([[720, 1330], [860, 1400], [890, 1500]], 48, WHO.client.skin) + tube([[640, 1330], [760, 1330]], 60, WHO.client.legs) + tube([[380, 1300 - 60 * jolt], [650, 1330 + breathe * 0.4]], 118, YELLOW)
      + tube([[420, 1320 - 40 * jolt], [430, 1440 - 90 * jolt], [500, 1520 - 210 * jolt]], 36, WHO.client.skin)
      + put(290, 1230 - 110 * jolt + breathe * 0.3, 1.4, head("client", t < 1.7 ? "asleep" : "shock", { look: 12 }), lerp(-28, 0, clamp(jolt)))
      + box(150, 1370, 730, 150, 50, "#ff8f7a") + (t < 1.7 ? ["z", "z", "Z"].map((z, i) => { const k = (t * 0.6 + i * 0.33) % 1; return `<g opacity="${1 - k}">${words(410 + i * 46 + k * 40, 1070 - k * 130, 50 + i * 18, z)}</g>`; }).join("") : "")
      + put(620, 1640, 1, box(-190, -30, 380, 40, 14, "#8a5a3b") + line("M-150 10V130M150 10V130", 16)) + put(620 + (t > 1.1 ? 6 * wave(t, 0.09) : 0), 1588, 1.1, smallPhone(0, 0, 90, t > 1.1)) + (t > 1.1 ? buzz(620, 1588, t, 1.25) : "");
  },
  // A text chat, one bubble at a time: lines [["them"|"me", "words"], ...].
  chat(t, d, o) {
    const n = o.lines.length, gap = (d - 1.1) / n;
    let y = 620, s = `<rect width="1080" height="1920" fill="#ece6ff"/>`;
    const faces = { them: "client", me: "coach" };
    o.lines.forEach(([by, text], i) => {
      const rows = wrap(text, 21), h = rows.length * 58 + 56, w = Math.max(...rows.map((r) => r.length)) * 27 + 90, me = by === "me", k = pop((t - 0.25 - i * gap) * 3.6);
      if (k > 0) s += put(me ? 830 : 250, y + h, k, `<g transform="translate(${me ? -w : 0} ${-h})">${box(0, 0, w, h, 44, me ? PURPLE : "#fff")}${rows.map((r, j) => words(44, 68 + j * 58, 48, r, me ? "#fff" : INK, "start")).join("")}</g>`) + put(me ? 940 : 140, y + h - 40, 0.78 * k, head(faces[by], o.moods?.[i] ?? "flat", { look: me ? -14 : 14 }), 4 * wave(t, 1.4, i));
      y += h + 54;
    });
    return s;
  },
  // The real app on a phone the character is holding. The screen is a hole:
  // the app's own recording is put behind it (cartoon.mjs).
  phone(t, d, o) {
    const [x, y, w, h] = HOLE, who = o.who ?? "client", tap = Math.max(0, wave(t, 1.7)) ** 6, bg = o.night ? NIGHT : { client: "#ffe9b0", coach: "#ddd2ff" }[who];
    return `<defs><mask id="m"><rect width="1080" height="1920" fill="#fff"/><rect x="${x + 5}" y="${y + 5}" width="${w - 10}" height="${h - 10}" rx="46" fill="#000"/></mask></defs><g mask="url(#m)"><rect width="1080" height="1920" fill="${bg}"/>`
      + [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((a) => `<path d="M540 1150L440 -400L640 -400Z" transform="rotate(${a + t * 4} 540 1150)" fill="${o.night ? "#343a72" : "#fff"}" opacity="${o.night ? 0.5 : 0.35}"/>`).join("")
      + put(540, y - 52 + 5 * wave(t, 2), 1.7, head(who, o.face ?? "wide", { look: 0, gaze: [0, 9], blink: t % 2.4 > 2.28 }))
      + tube([[970, 1960], [940, 1620], [880, 1440]], 150, WHO[who].skin)
      + box(x - 22, y - 22, w + 44, h + 44, 66, "#22212e") + "</g>" + `<rect x="${x + 2}" y="${y + 2}" width="${w - 4}" height="${h - 4}" rx="46" fill="none" stroke="${INK}" stroke-width="10"/>`
      + [0, 1, 2, 3].map((i) => tube([[x - 60, y + 640 + i * 98], [x + 4, y + 646 + i * 98]], 62, WHO[who].skin)).join("")
      + tube([[925, 1530], [lerp(905, 850, tap), lerp(1320, 1360, tap)], [lerp(872, 730, tap), lerp(1160, 1320, tap)]], 70, WHO[who].skin);
  },
};
const HOLE = [290, 590, 500, 1081];
function smallPhoneBig(x, y) { return put(x, y, 1.5, smallPhone(0, 0, 14)); }
function wrap(s, n) { const out = [""]; for (const w of s.split(" ")) { if ((out.at(-1) + " " + w).trim().length > n) out.push(w); else out[out.length - 1] = (out.at(-1) + " " + w).trim(); } return out; }

// One picture. The ink line is redrawn slightly differently every few frames,
// as it is when every frame is drawn by hand.
window.draw = (scene, t, d, o) => {
  const seed = 1 + (Math.floor(t * 6) % 4);
  document.body.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920"><defs><filter id="ink" x="0" y="0" width="1080" height="1920" filterUnits="userSpaceOnUse"><feTurbulence type="fractalNoise" baseFrequency=".018" numOctaves="2" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter></defs><g transform="translate(-16.2 -28.8) scale(1.03)"><g filter="url(#ink)">${SCENES[scene](t, d, o ?? {})}</g></g></svg>`;
};
