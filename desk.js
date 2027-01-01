import * as T from "three";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const still = /[?&]still/.test(location.search);
const INK = { blue: [31, 63, 191], red: [255, 74, 43], black: [21, 20, 15], paper: [246, 240, 223], yellow: [255, 210, 31] };
const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const canvas = document.getElementById("gl");
let renderer;
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  document.documentElement.classList.add("no-gl");
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
renderer.outputColorSpace = T.SRGBColorSpace;
const ANI = Math.min(8, renderer.capabilities.getMaxAnisotropy());

/* ---------- assets ---------- */
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const names = ["fit6-post-1", "golden-gate", "kendama-island", "cfop", "nasa-earth", "civic", "performer", "bmw", "fit6-ig", "portrait-couch"];
const fontsReady = Promise.all([
  document.fonts.load('900 80px "Archivo"'), document.fonts.load('500 30px "Space Grotesk"'), document.fonts.load('700 30px "Space Grotesk"'),
  document.fonts.load('400 20px "Space Mono"'), document.fonts.load('700 20px "Space Mono"'), document.fonts.load('600 40px "Caveat"'),
]).catch(() => {});
const [imgs] = await Promise.all([Promise.all(names.map((n) => loadImg("photos/" + n + ".jpg"))), Promise.race([fontsReady, new Promise((r) => setTimeout(r, 2500))])]);
const IMG = Object.fromEntries(names.map((n, i) => [n, imgs[i]]));

/* ---------- canvas helpers ---------- */
function mk(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"), of = x.fillText.bind(x);
  x.fillText = (t, px, py) => { if (x._sq) { x.save(); x.translate(px, py); x.scale(x._sq, 1); of(t, 0, 0); x.restore(); } else of(t, px, py); };
  const om = x.measureText.bind(x); x.measureText = (t) => (x._sq ? { width: om(t).width * x._sq } : om(t));
  return [c, x]; }
let SQ = null;
function sqz(x) { if (SQ === null) { const f = x.font; x.font = '900 100px "Archivo", sans-serif'; if ("fontStretch" in x) x.fontStretch = "normal"; const a = x.measureText("MMMM").width; if ("fontStretch" in x) x.fontStretch = "extra-condensed"; const b = x.measureText("MMMM").width; SQ = b < a * 0.9 ? 0 : 0.66; x.font = f; } return SQ; }
function tex(c) { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = ANI; return t; }
function cond(x, size, weight = 900) { x._sq = 0; const q = sqz(x); x.font = `${weight} ${size}px "Archivo", "Arial Narrow", sans-serif`; if ("fontStretch" in x) x.fontStretch = "extra-condensed"; x._sq = q; }
function body(x, size, weight = 500) { x._sq = 0; if ("fontStretch" in x) x.fontStretch = "normal"; x.font = `${weight} ${size}px "Space Grotesk", sans-serif`; }
function mono(x, size, weight = 400) { x._sq = 0; if ("fontStretch" in x) x.fontStretch = "normal"; x.font = `${weight} ${size}px "Space Mono", monospace`; }
function wrap(x, text, px, py, maxW, lh) {
  for (const para of String(text).split("\n")) {
    let line = "";
    for (const w of para.split(" ")) {
      const t = line ? line + " " + w : w;
      if (x.measureText(t).width > maxW && line) { x.fillText(line, px, py); py += lh; line = w; } else line = t;
    }
    x.fillText(line, px, py); py += lh;
  }
  return py;
}
function grain(x, w, h, a = 0.07) {
  const d = x.getImageData(0, 0, w, h), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const n = (Math.random() - 0.5) * 255 * a; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
  x.putImageData(d, 0, 0);
}
function cover(x, img, dx, dy, dw, dh, fy = 0.5) {
  if (!img) { x.fillStyle = "#ccc"; x.fillRect(dx, dy, dw, dh); return; }
  const s = Math.max(dw / img.width, dh / img.height), sw = dw / s, sh = dh / s;
  x.drawImage(img, (img.width - sw) / 2, (img.height - sh) * fy, sw, sh, dx, dy, dw, dh);
}
/* riso duotone: dark -> ink, light -> paper, with a second ink in the midtones */
function duo(x, dx, dy, dw, dh, ink, mid) {
  const d = x.getImageData(dx, dy, dw, dh), p = d.data, P = INK.paper;
  for (let i = 0; i < p.length; i += 4) {
    let l = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255;
    l = Math.min(1, Math.max(0, (l - 0.5) * 1.25 + 0.52));
    const px = ((i / 4) % dw), py = Math.floor(i / 4 / dw);
    const dot = (Math.sin(px * 0.9) * Math.sin(py * 0.9)) * 0.09;
    l = Math.min(1, Math.max(0, l + dot));
    let r, g, b;
    if (mid && l > 0.45) { const t = (l - 0.45) / 0.55; r = mid[0] + (P[0] - mid[0]) * t; g = mid[1] + (P[1] - mid[1]) * t; b = mid[2] + (P[2] - mid[2]) * t; if (l < 0.6) { const u = (l - 0.45) / 0.15; r = ink[0] + (r - ink[0]) * u; g = ink[1] + (g - ink[1]) * u; b = ink[2] + (b - ink[2]) * u; } }
    else if (mid) { r = ink[0]; g = ink[1]; b = ink[2]; const t = l / 0.45; r = r * (1 - t * 0.25); g = g * (1 - t * 0.1); b = b; }
    else { r = ink[0] + (P[0] - ink[0]) * l; g = ink[1] + (P[1] - ink[1]) * l; b = ink[2] + (P[2] - ink[2]) * l; }
    p[i] = r; p[i + 1] = g; p[i + 2] = b;
  }
  x.putImageData(d, dx, dy);
}
function misreg(x, text, px, py, a, b, off = 7) { x.fillStyle = css(b); x.globalAlpha = 0.75; x.fillText(text, px + off, py + off * 0.7); x.globalAlpha = 1; x.fillStyle = css(a); x.fillText(text, px, py); }
function stamp(x, cx, cy, r, lines, col) {
  x.save(); x.translate(cx, cy); x.rotate(-0.22); x.strokeStyle = css(col); x.fillStyle = css(col); x.lineWidth = 6; x.globalAlpha = 0.85;
  x.beginPath(); x.arc(0, 0, r, 0, 7); x.stroke(); x.lineWidth = 2; x.beginPath(); x.arc(0, 0, r - 12, 0, 7); x.stroke();
  x.textAlign = "center"; mono(x, r * 0.2, 700); lines.forEach((l, i) => x.fillText(l, 0, (i - (lines.length - 1) / 2) * r * 0.27 + r * 0.07)); x.restore();
}

/* ---------- pages ---------- */
const W = 900, H = 1200, M = 70;
function paper(x, c = INK.paper) { x.fillStyle = css(c); x.fillRect(0, 0, W, H); }
function folio(x, n, label, col = INK.black) { mono(x, 22, 700); x.fillStyle = css(col); x.textAlign = "left"; x.fillText(String(n).padStart(2, "0"), M, H - 48); x.textAlign = "right"; x.fillText(label, W - M, H - 48); x.textAlign = "left"; }
function photoPage(img, ink, mid, n, label, fy) {
  return (x) => { paper(x, INK.black); cover(x, img, 0, 0, W, H, fy); const g = x.createLinearGradient(0, H - 260, 0, H); g.addColorStop(0, "#0000"); g.addColorStop(1, "#000c"); x.fillStyle = g; x.fillRect(0, H - 260, W, 260);
    x.fillStyle = css(INK.yellow); x.fillRect(M, H - 118, 64, 8); folio(x, n, label, INK.paper); };
}
function textPage(o) {
  return (x) => {
    paper(x, o.bg || INK.paper);
    const A = o.ink || INK.blue, B = o.ink2 || INK.red;
    mono(x, 24, 700); x.fillStyle = css(INK.black); x.fillText(o.kicker, M, 110); x.textAlign = "right"; x.fillText("WESLEY / ISSUE 01", W - M, 110); x.textAlign = "left";
    x.fillRect(M, 130, W - 2 * M, 5);
    cond(x, o.tsize || 150); let y = 160 + (o.tsize || 150) * 0.78;
    for (const l of o.title) { misreg(x, l, M - 4, y, A, B); y += (o.tsize || 150) * 0.86; }
    y += 6;
    if (o.role) { body(x, 34, 700); x.fillStyle = css(INK.black); y = wrap(x, o.role, M, y, W - 2 * M, 42) + 14; }
    if (o.cols) {
      if (o.big) { cond(x, 230); misreg(x, o.big, M - 6, y + 180, B, INK.yellow, 9); body(x, 27, 700); x.fillStyle = css(INK.black); wrap(x, o.bigcap || "", M + 4, y + 226, W - 2 * M, 36); y += 268; }
      x.fillStyle = css(INK.black); x.fillRect(M, y, W - 2 * M, 2); y += 52; const cw = (W - 2 * M - 40) / 2; let cy = [y, y];
      o.cols.forEach((t, i) => { const c = i % 2, cx = M + c * (cw + 40); x.fillStyle = css(B); x.fillRect(cx, cy[c] - 18, 14, 14); body(x, 24, 500); x.fillStyle = css(INK.black); cy[c] = wrap(x, t, cx + 28, cy[c], cw - 28, 32) + 20; });
    } else {
    if (o.big) { cond(x, 330); misreg(x, o.big, M - 8, H - 350, B, INK.yellow, 10); }
    if (o.body) { body(x, 34, 500); x.fillStyle = css(INK.black); wrap(x, o.body, M, o.big ? H - 290 : y + 20, W - 2 * M, 46); }
    }
    if (o.extra) o.extra(x, y);
    folio(x, o.n, o.label);
  };
}
const P = [
  (x) => { // cover
    paper(x, INK.black); cover(x, IMG.civic, 0, 0, W, H, 0.5);
    let g = x.createLinearGradient(0, 0, 0, 420); g.addColorStop(0, "#000b"); g.addColorStop(1, "#0000"); x.fillStyle = g; x.fillRect(0, 0, W, 420);
    g = x.createLinearGradient(0, H - 520, 0, H); g.addColorStop(0, "#0000"); g.addColorStop(1, "#000d"); x.fillStyle = g; x.fillRect(0, H - 520, W, 520);
    cond(x, 300); const fs = Math.floor(300 * (W - 2 * 44) / x.measureText("WESLEY").width); cond(x, fs); x.fillStyle = css(INK.yellow); x.fillText("WESLEY", 40, 44 + fs * 0.74);
    mono(x, 22, 700); x.fillStyle = css(INK.paper); x.fillText("ISSUE 01", 48, 44 + fs * 0.74 + 40); x.textAlign = "center"; x.fillText("JANUARY 2027", W / 2, 44 + fs * 0.74 + 40); x.textAlign = "right"; x.fillText("TORONTO / FREE", W - 48, 44 + fs * 0.74 + 40); x.textAlign = "left";
    x.fillStyle = css(INK.red); x.fillRect(48, H - 470, 186, 40); mono(x, 22, 700); x.fillStyle = css(INK.paper); x.fillText("BUILDER ISSUE", 58, H - 442);
    cond(x, 118); x.fillStyle = css(INK.paper); x.fillText("KYLE DE GUZMAN", 44, H - 330);
    const lines = [["700K+", "Running Filipinos in the 6ix"], ["18 MO", "Intern to Product Manager at Atsign"], ["1ST", "NASA Space Apps, and four more podiums"], ["PLAY", "Kendama Island, the Roblox game"]];
    lines.forEach(([a, b], i) => { const yy = H - 262 + i * 52; cond(x, 46); x.fillStyle = css(INK.yellow); x.fillText(a, 48, yy); body(x, 26, 500); x.fillStyle = css(INK.paper); x.fillText(b, 190, yy - 3); });
    x.fillStyle = css(INK.paper); x.fillRect(W - 230, H - 150, 186, 104); x.fillStyle = css(INK.black); for (let i = 0; i < 34; i++) x.fillRect(W - 220 + i * 5, H - 142, ((i * 7) % 3) + 1.2, 68); mono(x, 15, 700); x.fillText("0 80601 2027 1", W - 214, H - 56);
  },
  photoPage(IMG["fit6-post-1"], INK.blue, INK.red, 1, "FILIPINOS IN THE 6IX", 0.2),
  textPage({ n: 2, label: "SINCE MAY 2022", kicker: "01 / WORK", title: ["FILIPINOS", "IN THE 6IX"], role: "Head of Operations and Product Manager", big: "700K+", bigcap: "followers on a Filipino cultural platform in Toronto", cols: ["Owned video strategy and A/B tested content.", "$200K+ in sponsorships and merch.", "Events with 10K+ attendees, with custom registration and waiver systems.", "A 6-city U.S. tour in August 2025."] }),
  photoPage(IMG["golden-gate"], INK.blue, INK.red, 3, "SAN JOSE, CALIFORNIA", 0.5),
  textPage({ n: 4, label: "MAY 2023 – AUG 2025", kicker: "02 / WORK", title: ["ATSIGN"], tsize: 230, role: "Consultant Product Manager", big: "18 MO", bigcap: "from intern to Consultant Product Manager", cols: ["Presented roadmap and technical recommendations to leadership.", "Positioning from competitor research and content tests.", "Weekly KPI dashboards tracking adoption and usage.", "20K+ impressions in 8 weeks."] }),
  (x) => { paper(x, INK.black); cover(x, IMG["kendama-island"], 0, 210, W, 620, 0.5); mono(x, 24, 700); x.fillStyle = css(INK.yellow); x.fillText("03 / PROJECT", M, 110); cond(x, 120); x.fillStyle = css(INK.paper); x.fillText("NOW PLAYING", M, 990); folio(x, 5, "ROBLOX", INK.paper); },
  textPage({ n: 6, label: "2026", bg: INK.yellow, ink: INK.black, ink2: INK.red, kicker: "03 / PROJECT", title: ["KENDAMA", "ISLAND"], role: "Roblox game, Studio MOKR", body: "A Roblox game about kendama.\n\nAlso in 2026: Product Manager at WareShare, a marketplace for warehouse space." }),
  (x) => { paper(x, INK.blue); x.save(); x.translate(W / 2, H / 2 - 30); x.rotate(-0.05); const iw = 760, ih = iw * 760 / 1192; x.fillStyle = "#0006"; x.fillRect(-iw / 2 + 14, -ih / 2 + 18, iw, ih); if (IMG.cfop) x.drawImage(IMG.cfop, -iw / 2, -ih / 2, iw, ih); x.restore(); mono(x, 24, 700); x.fillStyle = css(INK.paper); x.fillText("04 / PROJECT", M, 110); cond(x, 120); x.fillText("SOLVE. THEN GET FAST.", M, H - 150); folio(x, 7, "CFOP.IO", INK.paper); },
  textPage({ n: 8, label: "2026", kicker: "04 / PROJECT", title: ["CFOP.IO"], tsize: 220, role: "Web app", body: "A Rubik's Cube trainer. Learn to solve, then get fast.", extra: (x) => { const c = ["#ffd21f", "#ff4a2b", "#1f3fbf", "#f6f0df", "#ffd21f", "#27a35a", "#ff4a2b", "#ff8a1f", "#ffd21f"]; x.save(); x.translate(W - 330, H - 400); x.rotate(0.12); x.fillStyle = css(INK.black); x.fillRect(-14, -14, 268, 268); c.forEach((k, i) => { x.fillStyle = k; x.fillRect((i % 3) * 82, Math.floor(i / 3) * 82, 76, 76); }); x.restore(); } }),
  photoPage(IMG["nasa-earth"], INK.black, INK.blue, 9, "PHOTO: NASA, APOLLO 17", 0.5),
  (x) => { paper(x); mono(x, 24, 700); x.fillStyle = css(INK.black); x.fillText("05 / AWARDS", M, 110); x.fillRect(M, 130, W - 2 * M, 5); cond(x, 230); misreg(x, "PODIUMS", M - 6, 330, INK.blue, INK.red);
    const rows = [["1ST", "NASA Space Apps", "2024"], ["1ST", "OTU Engineering Consulting", "2023"], ["1ST", "OTU Communications", "2022"], ["2ND", "Autonomous Driving Club Hackathon", "2025"], ["3RD", "Ontario Engineering Competition", "2025"]];
    let y = 480; for (const [a, b, c] of rows) { x.fillStyle = css(INK.black); x.fillRect(M, y - 92, W - 2 * M, 2); cond(x, 110); x.fillStyle = css(a === "1ST" ? INK.red : INK.black); x.fillText(a, M, y); body(x, 30, 700); x.fillStyle = css(INK.black); wrap(x, b, M + 210, y - 40, 400, 36); mono(x, 24, 700); x.textAlign = "right"; x.fillText(c, W - M, y - 16); x.textAlign = "left"; y += 132; }
    folio(x, 10, "2022–2025"); },
  photoPage(IMG["portrait-couch"], INK.black, INK.red, 11, "ARCHIVE", 0.3),
  (x) => { paper(x); cover(x, IMG.performer, 40, 40, W - 80, 520, 0.3); cover(x, IMG.bmw, 40, 580, W - 80, 440, 0.55); mono(x, 24, 700); x.fillStyle = css(INK.black); x.fillText("06 / ARCHIVE. PHOTOS BY WESLEY.", 40, 1080); folio(x, 12, "MORE COMING"); },
  textPage({ n: 13, label: "B.ENG, ONTARIO TECH, 2027", kicker: "07 / NOW", title: ["ON THE", "BENCH"], body: "Automating production planning at Kawartha Dairy: Python and SQL to the plant's PLC, so the HMI shows daily targets.\n\nK-swapping a Honda Fit with GroupN Racing." }),
  textPage({ n: 14, label: "WESLEYKYLE.CA", bg: INK.yellow, ink: INK.black, ink2: INK.red, kicker: "08 / CONTACT", title: ["SAY HI"], tsize: 260, body: "wesleykdeguzman@gmail.com\n\nInstagram @wesleyy.kyle\nLinkedIn: Wesley Kyle De Guzman\n\nThe buttons below the zine are live." }),
  (x) => { paper(x, INK.red); cond(x, 380); x.fillStyle = css(INK.paper); x.fillText("FIN.", M - 10, 420); mono(x, 26, 700); x.fillText("WESLEYKYLE.CA", M, H - 120); x.fillText("PRINTED ON A SCREEN IN TORONTO", M, H - 80); stamp(x, W - 210, 760, 130, ["ISSUE 02", "COMING", "SOON"], INK.paper); },
];
const pageTex = P.map((fn, i) => { const [c, x] = mk(W, H); x.textBaseline = "alphabetic"; fn(x); grain(x, W, H, 0.05); x._sq = 0; const sp = i % 2 === 0, g = x.createLinearGradient(sp ? 0 : W, 0, sp ? 110 : W - 110, 0); g.addColorStop(0, "#00000066"); g.addColorStop(0.5, "#00000018"); g.addColorStop(1, "#0000"); x.fillStyle = g; x.fillRect(0, 0, W, H); return tex(c); });

/* ---------- scene ---------- */
const scene = new T.Scene();
scene.background = new T.Color("#e9dfc9");
scene.fog = new T.Fog("#e9dfc9", 14, 30);
const cam = new T.PerspectiveCamera(34, 1, 0.1, 80);
scene.add(new T.HemisphereLight("#fff8ea", "#b9a98a", 1.5));
const sun = new T.DirectionalLight("#fff1d6", 2.3);
sun.position.set(-4.5, 9, 3.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 24 }); sun.shadow.bias = -0.0004; sun.shadow.radius = 5; sun.shadow.normalBias = 0.02;
scene.add(sun);

// desk: plywood
{
  const [c, x] = mk(1024, 1024); x.fillStyle = "#e6d3ac"; x.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) { x.strokeStyle = `rgba(${150 + Math.random() * 40},${110 + Math.random() * 30},${60 + Math.random() * 20},${0.05 + Math.random() * 0.09})`; x.lineWidth = 1 + Math.random() * 3; const y = Math.random() * 1024; x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(300, y + (Math.random() - 0.5) * 50, 700, y + (Math.random() - 0.5) * 50, 1024, y + (Math.random() - 0.5) * 24); x.stroke(); }
  grain(x, 1024, 1024, 0.05);
  const t = tex(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(5, 5);
  const desk = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ map: t, roughness: 0.75 })); desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true; scene.add(desk);
}
// cutting mat
{
  const mw = 11, mh = 6.8, MH = Math.round(2048 * mh / mw), [c, x] = mk(2048, MH); x.fillStyle = "#2f7a5c"; x.fillRect(0, 0, 2048, MH);
  const u = 2048 / mw; x.strokeStyle = "#e9f2c8";
  for (let gx = 0.2; gx < mw - 0.1; gx += 0.1) { const maj = Math.round((gx - 0.2) * 10) % 5 === 0; x.globalAlpha = maj ? 0.55 : 0.18; x.lineWidth = maj ? 2.5 : 1; x.beginPath(); x.moveTo(gx * u, 0.2 * u); x.lineTo(gx * u, (mh - 0.2) * u); x.stroke(); }
  for (let gy = 0.2; gy < mh - 0.1; gy += 0.1) { const maj = Math.round((gy - 0.2) * 10) % 5 === 0; x.globalAlpha = maj ? 0.55 : 0.18; x.lineWidth = maj ? 2.5 : 1; x.beginPath(); x.moveTo(0.2 * u, gy * u); x.lineTo((mw - 0.2) * u, gy * u); x.stroke(); }
  x.globalAlpha = 0.6; x.lineWidth = 2.5; for (const a of [Math.PI / 4, Math.PI / 6, Math.PI / 3]) { x.beginPath(); x.moveTo(0.2 * u, (mh - 0.2) * u); x.lineTo(0.2 * u + Math.cos(a) * 2.6 * u, (mh - 0.2) * u - Math.sin(a) * 2.6 * u); x.stroke(); }
  x.beginPath(); x.arc((mw - 1.1) * u, 1.1 * u, 0.6 * u, 0, 7); x.stroke();
  x.globalAlpha = 0.8; x.fillStyle = "#e9f2c8"; mono(x, 26, 700); for (let i = 0; i <= 21; i++) x.fillText(String(i * 5), (0.2 + i * 0.5) * u + 6, 0.2 * u - 10 + 40);
  x.fillText("WK-01 / A2 CUTTING MAT / 5 MM GRID / MADE IN TORONTO", 0.3 * u, (mh - 0.06) * u);
  x.globalAlpha = 1; grain(x, 2048, MH, 0.05);
  const mat = new T.Mesh(new T.BoxGeometry(mw, 0.03, mh), [0, 0, 0, 0, 0, 0].map((_, i) => new T.MeshStandardMaterial(i === 2 ? { map: tex(c), roughness: 0.9 } : { color: "#1f5a43", roughness: 0.9 })));
  mat.position.y = 0.015; mat.receiveShadow = true; mat.castShadow = true; mat.rotation.y = 0.02; scene.add(mat); scene.userData.mat = mat;
}
const TOP = 0.03; // mat surface height

/* ---------- zine ---------- */
const PW = 2.1, PH = 2.8, SEG = 26, N = 8, TH = 0.004, TOT = 0.2, GUT = 0.16;
const prof = (d) => 1 - Math.pow(1 - Math.min(1, d / GUT), 2);
let HL = 0, HR = TOT;
const book = new T.Group(); book.position.set(0, TOP, 0.05); book.rotation.y = 0.035; scene.add(book);
const leaves = [];
for (let i = 0; i < N; i++) {
  const g = new T.BufferGeometry(), pos = new Float32Array((SEG + 1) * 2 * 3), uv = new Float32Array((SEG + 1) * 2 * 2), idx = [];
  for (let s = 0; s <= SEG; s++) { uv.set([s / SEG, 1, s / SEG, 0], s * 4); if (s < SEG) { const a = s * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, c, b, d); } }
  g.setAttribute("position", new T.BufferAttribute(pos, 3)); g.setAttribute("uv", new T.BufferAttribute(uv, 2)); g.setIndex(idx);
  const bt = pageTex[2 * i + 1]; bt.wrapS = T.RepeatWrapping; bt.repeat.x = -1; bt.offset.x = 1;
  const gloss = (map, side, cov) => new T.MeshPhysicalMaterial({ map, side, roughness: cov ? 0.28 : 0.5, clearcoat: cov ? 1 : 0.25, clearcoatRoughness: cov ? 0.12 : 0.5 });
  const f = new T.Mesh(g, gloss(pageTex[2 * i], T.FrontSide, i === 0));
  const b = new T.Mesh(g, gloss(bt, T.BackSide, i === N - 1));
  for (const m of [f, b]) { m.castShadow = true; m.receiveShadow = true; m.userData.leaf = i; m.frustumCulled = false; book.add(m); }
  leaves.push({ g, t: 0, to: 0, dirty: true, f, b });
}
const ease = (t) => t * t * (3 - 2 * t);
function bend(L, i) {
  const e = ease(L.t), th = Math.PI * e, lag = 1.15 * Math.sin(Math.PI * e), p = L.g.attributes.position.array, dx = PW / SEG;
  let x = 0, y = (N - 1 - i) * TH * (1 - e) + i * TH * e + 0.004;
  for (let s = 0; s <= SEG; s++) {
    if (s) { const a = Math.min(Math.PI, Math.max(0, th - lag * Math.pow(s / SEG, 1.3) + 0.5 * Math.sin(Math.PI * e) * (1 - s / SEG))); x += Math.cos(a) * dx; y += Math.sin(a) * dx; }
    const yy = y + ((1 - e) * HR + e * HL) * prof(s / SEG); p.set([x, yy, -PH / 2, x, yy, PH / 2], s * 6);
  }
  L.g.attributes.position.needsUpdate = true; L.g.computeVertexNormals(); L.g.computeBoundingSphere();
}
// page blocks: the thickness under the loose pages
const blockShape = new T.Shape(); blockShape.moveTo(0, 0); blockShape.lineTo(PW - 0.012, 0); for (let i = 40; i >= 0; i--) blockShape.lineTo((i / 40) * (PW - 0.012), prof(i / 40));
const blockGeo = new T.ExtrudeGeometry(blockShape, { depth: PH - 0.024, bevelEnabled: false }); blockGeo.translate(0, 0, -(PH - 0.024) / 2);
const [ec, ex] = mk(8, 128); ex.fillStyle = "#f3eee2"; ex.fillRect(0, 0, 8, 128); for (let i = 0; i < 128; i += 3) { ex.fillStyle = i % 9 === 0 ? "#b9b2a0" : "#d9d3c4"; ex.fillRect(0, i, 8, 1); }
const blockMat = new T.MeshStandardMaterial({ color: "#f1ecdf", roughness: 0.8, side: T.DoubleSide });
const blockR = new T.Mesh(blockGeo, blockMat), blockL = new T.Mesh(blockGeo, blockMat); blockL.scale.x = -1;
for (const m of [blockR, blockL]) { m.castShadow = true; m.receiveShadow = true; book.add(m); }
// staples on the spine
for (const z of [-0.75, 0.75]) { const st = new T.Mesh(new T.CapsuleGeometry(0.012, 0.22, 4, 8), new T.MeshStandardMaterial({ color: "#c9cdd2", metalness: 0.9, roughness: 0.3 })); st.rotation.x = Math.PI / 2; st.position.set(0, 0.012, z); book.add(st); }
let cur = 0;
const prevB = document.getElementById("zprev"), nextB = document.getElementById("znext"), cnt = document.getElementById("zcnt"), links = document.getElementById("zlinks");
const LABEL = ["Cover", "Filipinos in the 6ix", "Atsign", "Kendama Island", "cfop.io", "Awards", "Archive", "Now and contact", "Back cover"];
let ac = null;
function pop(a, b, v = 0.04) { try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ac = ac || new C(); if (ac.state === "suspended") ac.resume(); const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = "sine"; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + 0.06); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.12); } catch (_) {} }
const moreA = document.getElementById("zmore"), MORE = ["", "#work", "#work", "#projects", "#projects", "#projects", "#archive", "#info", ""];
function ui() { if (moreA) { moreA.hidden = !MORE[cur]; moreA.setAttribute("href", MORE[cur] || "#"); } focusTo = cur > 0 && cur < N ? 1 : focusTo && cur === 0 ? 0 : focusTo; prevB.disabled = cur === 0; nextB.disabled = cur === N; cnt.textContent = LABEL[cur]; links.hidden = cur !== N - 1; leaves.forEach((L, i) => (L.to = i < cur ? 1 : 0)); }
function go(n, quiet) { n = Math.max(0, Math.min(N, n)); if (n === cur) return; if (!quiet) pop(n > cur ? 520 : 700, n > cur ? 760 : 480); cur = n; ui(); }
prevB.addEventListener("click", () => go(cur - 1)); nextB.addEventListener("click", () => go(cur + 1));
addEventListener("keydown", (e) => { if (!canvas.offsetParent || document.querySelector("dialog[open]")) return; if (e.key === "ArrowRight") go(cur + 1); else if (e.key === "ArrowLeft") go(cur - 1); else if (e.key === "Escape") { phone.userData.held = 0; focusTo = 0; } });

/* ---------- desk objects ---------- */
const things = [];
function thing(g, x, z, ry = 0, y = TOP) { g.position.set(x, y, z); g.rotation.y = ry; g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.userData.thing = g; } }); Object.assign(g.userData, { home: g.position.clone(), ry, lift: 0, hov: 0, spin: 0, drop: 0 }); scene.add(g); things.push(g); return g; }
const std = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.55, ...o });
// kendama, standing
const ken = new T.Group();
{
  const wood = new T.MeshPhysicalMaterial({ color: "#e2bd88", roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.4 });
  const lathe = (pts) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), 40);
  // ken body: base cup, waisted handle, spike
  ken.add(new T.Mesh(lathe([[0, 0.05], [0.1, 0.045], [0.155, 0.0], [0.17, 0.015], [0.165, 0.05], [0.12, 0.13], [0.085, 0.24], [0.07, 0.4], [0.068, 0.55], [0.085, 0.68], [0.105, 0.76], [0.105, 0.98], [0.075, 1.04], [0.055, 1.12], [0.04, 1.26], [0.018, 1.36], [0, 1.38]]), wood));
  // sarado: big cup one side, small cup the other
  const sar = new T.Mesh(lathe([[0, -0.3], [0.13, -0.31], [0.2, -0.37], [0.215, -0.35], [0.2, -0.3], [0.14, -0.2], [0.118, -0.1], [0.118, 0.1], [0.13, 0.2], [0.165, 0.28], [0.18, 0.325], [0.165, 0.34], [0.11, 0.285], [0, 0.275]]), wood); sar.rotation.z = Math.PI / 2; sar.position.y = 0.87; ken.add(sar);
  const band = new T.Mesh(new T.TorusGeometry(0.108, 0.01, 8, 40), new T.MeshStandardMaterial({ color: "#b98f5c", roughness: 0.6 })); band.rotation.x = Math.PI / 2; band.position.y = 0.99; ken.add(band);
  // tama
  const ball = new T.Group();
  ball.add(new T.Mesh(new T.SphereGeometry(0.29, 48, 32), new T.MeshPhysicalMaterial({ color: "#ff4a2b", roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 })));
  const stripe = new T.Mesh(new T.SphereGeometry(0.292, 48, 12, 0, Math.PI * 2, Math.PI * 0.44, Math.PI * 0.12), new T.MeshPhysicalMaterial({ color: "#f6f0df", roughness: 0.25, clearcoat: 1 })); ball.add(stripe);
  const hole = new T.Mesh(new T.CircleGeometry(0.06, 24), new T.MeshBasicMaterial({ color: "#2a1a10" })); hole.rotation.x = Math.PI / 2; hole.position.y = -0.286; ball.add(hole);
  ball.position.y = 1.55; ken.add(ball); ken.userData.ball = ball; ken.userData.ballY = 1.55;
  const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(new T.Vector3(0.02 + Math.sin(t * Math.PI) * 0.5, 0.87 + t * 0.68 - Math.sin(t * Math.PI) * 0.62, 0.125 + 0.1 * Math.sin(t * Math.PI))); }
  ken.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 40, 0.007, 6), std("#f6f0df")));
}
thing(ken, 3.95, -1.55, 0.5);
// cube
const cube = new T.Group();
{
  const S = 0.6; cube.add(new T.Mesh(new T.BoxGeometry(S, S, S), std("#15140f", { roughness: 0.4 })));
  const cols = { top: ["#f6f0df", "#ff4a2b", "#ffd21f", "#1f3fbf", "#f6f0df", "#27a35a", "#ffd21f", "#ff8a1f", "#ff4a2b"], f: "#27a35a", b: "#1f3fbf", l: "#ff8a1f", r: "#ff4a2b" };
  const sg = new T.PlaneGeometry(0.17, 0.17), o = S / 2 + 0.002;
  for (let i = 0; i < 9; i++) {
    const u = ((i % 3) - 1) * 0.195, v = (Math.floor(i / 3) - 1) * 0.195;
    const add = (c, px, py, pz, rx, ry) => { const m = new T.Mesh(sg, std(c, { roughness: 0.35 })); m.position.set(px, py, pz); m.rotation.set(rx, ry, 0); cube.add(m); };
    add(cols.top[i], u, o, v, -Math.PI / 2, 0); add(i % 4 === 0 ? "#ffd21f" : cols.f, u, v, o, 0, 0); add(i % 5 === 0 ? "#f6f0df" : cols.b, u, v, -o, 0, Math.PI); add(i % 3 === 0 ? "#1f3fbf" : cols.r, o, v, u, 0, Math.PI / 2); add(cols.l, -o, v, u, 0, -Math.PI / 2);
  }
  cube.children.forEach((m) => (m.position.y += S / 2));
}
thing(cube, -4.0, -1.5, 0.55);
// pencil
const pencil = new T.Group();
{
  const len = 1.7, b = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, len, 6), std("#ffd21f", { roughness: 0.4 })); pencil.add(b);
  const tip = new T.Mesh(new T.ConeGeometry(0.04, 0.16, 6), std("#e2c49a")); tip.position.y = -len / 2 - 0.08; tip.rotation.x = Math.PI; pencil.add(tip);
  const lead = new T.Mesh(new T.ConeGeometry(0.014, 0.055, 6), std("#222")); lead.position.y = -len / 2 - 0.135; lead.rotation.x = Math.PI; pencil.add(lead);
  const fer = new T.Mesh(new T.CylinderGeometry(0.042, 0.042, 0.1, 12), std("#b8bcc2", { metalness: 0.9, roughness: 0.3 })); fer.position.y = len / 2 + 0.05; pencil.add(fer);
  const er = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 0.1, 12), std("#ff8fa0")); er.position.y = len / 2 + 0.15; pencil.add(er);
  pencil.children.forEach((m) => { m.position.set(m.position.y, 0.04, 0); m.rotation.z = Math.PI / 2 + (m.rotation.x ? Math.PI : 0); m.rotation.x = 0; });
}
thing(pencil, 3.35, 0.55, 1.25);
// steel ruler
const ruler = new T.Group();
{
  const [c, x] = mk(1024, 96); x.fillStyle = "#c9cdd2"; x.fillRect(0, 0, 1024, 96); const gr = x.createLinearGradient(0, 0, 0, 96); gr.addColorStop(0, "#ffffff90"); gr.addColorStop(0.5, "#ffffff00"); gr.addColorStop(1, "#00000030"); x.fillStyle = gr; x.fillRect(0, 0, 1024, 96);
  x.fillStyle = "#1b1b1b"; for (let i = 0; i <= 300; i++) { const px = 12 + i * (1000 / 300), h = i % 10 === 0 ? 40 : i % 5 === 0 ? 28 : 16; x.fillRect(px, 0, 1.4, h); if (i % 10 === 0 && i < 300) { mono(x, 20, 700); x.fillText(String(i / 10), px + 4, 62); } }
  mono(x, 14, 700); x.fillText("STAINLESS  30 CM  WK", 700, 88);
  const m = new T.Mesh(new T.BoxGeometry(3, 0.012, 0.28), [0, 0, 0, 0, 0, 0].map((_, i) => new T.MeshStandardMaterial(i === 2 ? { map: tex(c), metalness: 0.75, roughness: 0.32 } : { color: "#aeb3b9", metalness: 0.8, roughness: 0.35 }))); m.position.y = 0.006; ruler.add(m);
}
thing(ruler, -1.3, 2.25, -0.05);
// phone scrolling FIT6
const phone = new T.Group(); let phoneTex = null;
{
  const bodyM = new T.Mesh(new T.BoxGeometry(0.72, 0.05, 1.46), std("#15140f", { roughness: 0.3, metalness: 0.4 })); bodyM.position.y = 0.025; phone.add(bodyM);
  if (IMG["fit6-ig"]) { phoneTex = new T.Texture(IMG["fit6-ig"]); phoneTex.colorSpace = T.SRGBColorSpace; phoneTex.anisotropy = ANI; phoneTex.needsUpdate = true; const vis = (656 * (1.36 / 0.64)) / IMG["fit6-ig"].height; phoneTex.repeat.set(1, vis); phoneTex.offset.y = 1 - vis; phone.userData.vis = vis; }
  const scr = new T.Mesh(new T.PlaneGeometry(0.64, 1.36), new T.MeshBasicMaterial({ map: phoneTex, color: phoneTex ? "#ffffff" : "#1f3fbf", toneMapped: false })); scr.rotation.x = -Math.PI / 2; scr.position.y = 0.052; phone.add(scr);
}
thing(phone, -3.75, 0.75, 0.22);
// sticky note
const sticky = new T.Group();
{
  const [c, x] = mk(512, 512); x.fillStyle = "#ffe36b"; x.fillRect(0, 0, 512, 512); const g = x.createLinearGradient(0, 300, 0, 512); g.addColorStop(0, "#0000"); g.addColorStop(1, "#00000018"); x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  x._sq = 0; x.fillStyle = "#1f3fbf"; x.font = '600 58px "Caveat", cursive'; x.save(); x.translate(256, 256); x.rotate(-0.04); ["targets = sql.today()", "plc.write(targets)", "hmi.refresh()"].forEach((l, i) => x.fillText(l, -210, -110 + i * 74)); x.fillStyle = "#ff4a2b"; x.fillText("ship it  ✓", -210, 150); x.restore();
  const geo = new T.PlaneGeometry(0.95, 0.95, 10, 10); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const v = (p.getY(i) + 0.475) / 0.95; p.setZ(i, Math.pow(1 - v, 2.4) * 0.09); } geo.computeVertexNormals();
  const m = new T.Mesh(geo, new T.MeshStandardMaterial({ map: tex(c), roughness: 0.9, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.006; sticky.add(m);
}
thing(sticky, 4.1, 1.95, -0.12);
// tour ticket
const ticket = new T.Group();
{
  const [c, x] = mk(800, 340); x.fillStyle = css(INK.red); x.fillRect(0, 0, 800, 340); x.fillStyle = css(INK.paper); mono(x, 26, 700); x.fillText("ADMIT ONE", 120, 70); x.fillText("6 CITIES / AUGUST 2025", 120, 290); cond(x, 96); x.fillText("NORTH AMERICAN", 116, 165); x.fillText("DREAM TOUR", 116, 245);
  for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(70, 24 + i * 37, 9, 0, 7); x.fill(); } x.save(); x.translate(40, 300); x.rotate(-Math.PI / 2); mono(x, 20, 700); x.fillText("NO. 000806", 0, 0); x.restore(); grain(x, 800, 340, 0.06);
  const m = new T.Mesh(new T.PlaneGeometry(1.5, 0.64), new T.MeshStandardMaterial({ map: tex(c), roughness: 0.9 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.005; ticket.add(m);
}
thing(ticket, -2.35, -1.75 + 0.55, -0.16);
ticket.userData.home.set(-2.7, TOP, -2.35); ticket.position.copy(ticket.userData.home);

// order: ken, cube, pencil, ruler, phone, sticky, ticket
const LAY = { wide: [[3.8, -0.95, 0.5], [-3.8, -1.45, 0.55], [3.0, 1.0, 1.35], [-1.3, 2.2, -0.05], [-3.55, 0.8, 0.22], [3.75, 1.85, -0.12], [-2.6, -2.3, -0.16]],
  tall: [[1.45, -2.75, 0.5], [-1.5, -2.9, 0.55], [0.2, -2.05, 0.1], [0.1, 3.75, 0.04], [-1.35, 2.55, 0.12], [1.3, 2.5, -0.1], [-0.2, -3.75, -0.08]] };
/* ---------- interaction ---------- */
const ray = new T.Raycaster(), ptr = new T.Vector2(0, 0), par = new T.Vector2(0, 0); let hot = null, downAt = null;
function pick(e) {
  const r = canvas.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, cam);
  const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.userData.thing || h.object.userData.leaf !== undefined);
  return hit ? hit.object.userData : null;
}
canvas.addEventListener("pointermove", (e) => { const u = pick(e); hot = u && u.thing ? u.thing : null; canvas.style.cursor = u ? "pointer" : ""; par.set(ptr.x, ptr.y); });
canvas.addEventListener("pointerleave", () => { hot = null; par.set(0, 0); });
canvas.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener("pointerup", (e) => {
  if (!downAt) return; const dx = e.clientX - downAt[0], dy = e.clientY - downAt[1]; downAt = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { go(cur + (dx < 0 ? 1 : -1)); return; }
  const u = pick(e);
  if (phone.userData.held) { phone.userData.held = 0; pop(700, 480, 0.03); return; }
  if (!u) { focusTo = 0; return; }
  if (u.leaf !== undefined) { focusTo = 1; go(u.leaf < cur ? u.leaf : u.leaf + 1); return; }
  const g = u.thing; pop(620, 820, 0.03);
  if (g === cube) g.userData.spinTo = (g.userData.spinTo || 0) + Math.PI / 2;
  else if (g === ken) g.userData.hop = 1;
  else if (g === phone) { g.userData.held = 1; focusTo = 0; }
  else g.userData.kick = 1;
});

/* ---------- layout + loop ---------- */
let D = 8, Dn = 6, focus = 0, focusTo = 0, camY = 0, camZ = 0, intro = calm || still ? 1 : 0;
function fit() {
  const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); cam.aspect = w / h;
  const tan = Math.tan((cam.fov * Math.PI) / 360), wide = cam.aspect > 1.05;
  const needW = wide ? 8.9 : 4.5, needH = wide ? 5.3 : 7.4;
  scene.userData.mat.rotation.y = wide ? 0.02 : Math.PI / 2 + 0.02;
  const L = wide ? LAY.wide : LAY.tall; things.forEach((g, i) => { g.userData.home.set(L[i][0], TOP, L[i][1]); g.userData.ry = L[i][2]; });
  D = Math.max(needW / (2 * tan * cam.aspect), needH / (2 * tan)) * 1.04;
  Dn = Math.max((wide ? 6.2 : 4.5) / (2 * tan * cam.aspect), (wide ? 4.5 : 3.4) / (2 * tan)) * 1.04;
  cam.updateProjectionMatrix();
}
addEventListener("resize", fit); fit(); let wasHidden = false;
const clock = new T.Clock(); let px = 0, pz = 0, bx = -PW / 2;
function frame() {
  if (!canvas.offsetParent) { wasHidden = true; clock.getDelta(); return; }
  if (wasHidden) { wasHidden = false; fit(); }
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
  if (intro < 1) intro = Math.min(1, intro + dt / 1.6);
  const k = 1 - Math.pow(1 - intro, 3);
  // camera
  px += (par.x * 0.45 - px) * 0.05; pz += (par.y * 0.25 - pz) * 0.05;
  focus += (focusTo - focus) * (calm ? 1 : 0.07); const tilt = 0.5 - 0.3 * focus, dist = (D + (Dn - D) * focus) * (1.35 - 0.35 * k);
  cam.position.set(px, Math.cos(tilt) * dist, Math.sin(tilt) * dist + 0.15 - pz); cam.lookAt(px * 0.25, 0, 0.12 - 0.12 * focus);
  // book
  const target = cur === 0 ? -PW / 2 : cur === N ? PW / 2 : 0; bx += (target - bx) * (calm ? 1 : 0.09); book.position.x = bx;
  book.position.y = TOP + (1 - k) * 2.5;
  const tl = (TOT * cur) / N, tr = TOT - tl; if (Math.abs(tl - HL) > 0.0005) { HL += (tl - HL) * (calm ? 1 : 0.12); HR = TOT - HL; leaves.forEach((L) => (L.dirty = true)); }
  blockL.scale.y = Math.max(0.0001, HL); blockR.scale.y = Math.max(0.0001, HR); blockL.visible = HL > 0.002; blockR.visible = HR > 0.002;
  leaves.forEach((L, i) => { if (L.t !== L.to) { const d = Math.sign(L.to - L.t) * dt / (calm ? 0.01 : 0.85); L.t = Math.abs(L.to - L.t) <= Math.abs(d) ? L.to : L.t + d; L.dirty = true; } if (L.dirty) { bend(L, i); L.dirty = false; } });
  // things
  things.forEach((g, i) => {
    const u = g.userData, ki = Math.min(1, Math.max(0, intro * 1.8 - i * 0.09)), drop = 1 - (1 - Math.pow(1 - ki, 3));
    u.hov += ((hot === g ? 1 : 0) - u.hov) * 0.15;
    if (u.kick) { u.kick = Math.max(0, u.kick - dt * 1.6); }
    const kick = u.kick ? Math.sin(u.kick * Math.PI) : 0;
    g.position.x = u.home.x; g.position.z = u.home.z; g.position.y = u.home.y + u.hov * 0.16 + kick * 0.35 + drop * (3 + i * 0.5);
    g.rotation.z = u.hov * 0.05 * Math.sin(t * 5 + i) + kick * 0.12;
    if (g === cube) { u.spin = (u.spin || 0) + (((u.spinTo || 0) - (u.spin || 0)) * 0.14); g.rotation.y = u.ry + u.spin; }
    else g.rotation.y = u.ry + u.hov * 0.12 + kick * 0.5;
    if (g === phone) {
      u.hold = (u.hold || 0) + (((u.held ? 1 : 0) - (u.hold || 0)) * (calm ? 1 : 0.1)); const h = ease(Math.min(1, Math.max(0, u.hold)));
      if (h > 0.001) { cam.updateMatrixWorld(); const fwd = new T.Vector3(0, 0, -1).applyQuaternion(cam.quaternion), tp = cam.position.clone().addScaledVector(fwd, 3.5).addScaledVector(new T.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), 0.12);
        const qh = g.quaternion.clone(), qt = cam.quaternion.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, 0))).multiply(new T.Quaternion().setFromEuler(new T.Euler(0, -0.06, 0)));
        g.position.lerp(tp, h); g.quaternion.copy(qh).slerp(qt, h); }
    }
    if (g === ken) { if (u.hop) u.hop = Math.max(0, u.hop - dt * 1.25); const hgt = u.hop ? Math.sin((1 - u.hop) * Math.PI) : 0; g.userData.ball.position.y = u.ballY + hgt * 0.9; g.userData.ball.rotation.x = (1 - (u.hop || 0)) * Math.PI * 2 * (u.hop ? 1 : 0); }
  });
  if (phoneTex && !calm) { const vis = phone.userData.vis, s = (Math.sin(t * 0.35 - Math.PI / 2) + 1) / 2; phoneTex.offset.y = (1 - vis) * (1 - s); }
  renderer.render(scene, cam);
}
ui();
const q = /[?&]p=(\d+)/.exec(location.search); if (q) { go(+q[1], true); HL = (TOT * cur) / N; HR = TOT - HL; leaves.forEach((L) => { L.t = L.to; L.dirty = true; }); bx = cur === 0 ? -PW / 2 : cur === N ? PW / 2 : 0; }
renderer.setAnimationLoop(frame);
document.addEventListener("visibilitychange", () => renderer.setAnimationLoop(document.hidden ? null : frame));
requestAnimationFrame(() => document.getElementById("zload").classList.add("off"));
window.__zine = { go, get cur() { return cur; } };
