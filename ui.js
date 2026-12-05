'use strict';
{
const G = window.G, MAP = window.MAP;
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d'), stage = $('stage');
const mm = $('mm'), mctx = mm.getContext('2d');
const SIDE = { R: '#2f6fd0', M: '#c8372d' }, DARK = { R: '#163a78', M: '#6e1610' }, NEU = '#8d8a78';
const RGB = { R: [47, 111, 208], M: [200, 55, 45] };
const SPEEDS = [0, .5, 1, 1.5, 2.2, 3];
const SHORT = { dom: 'Lacní, vydržia veľa.', scoot: 'Rýchli, vajcia z diaľky, v noci skrytí.', ars: 'Podpaľuje autá nepriateľa.', trac: 'Ťažký, pomalý, prerazí.', horse: 'Drvia kolobežkárov.', fence: 'Silní na blízko.', fire: 'Hasia autá, vodou zostrelia drony.', bager: 'Pancier ako betón.',
  drone: 'Lacný a rýchly, hádže vajcia zhora.', sokol: 'Dravce trhajú drony aj lietadlá.', divers: 'Plávajú cez jazerá a kanály.', kotlik: 'Lieči jednotky okolo seba.',
  realdron: 'Odhalí skrytých, natáča reklamy.', police: 'Rýchla, odhalí podpaľačov.', cmel: 'Postrek zasiahne všetko pod ním.' };
const hexA = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;

let S = null;
const cam = { x: G.W / 2, y: G.H / 2, s: .1 };
let vw = 1, vh = 1, dpr = 1;
let sel = [], selSector = null, targeting = null, boxMode = false, muted = false, tab = 'prod';
let modalOpen = false, menuOpen = false, lastSpeed = 2, frame = 0, now = 0;
let flashMsg = null, trainNear = false, placing = null, selB = null;
const modalQ = [], groups = {}, keys = new Set();
const mouse = { x: 0, y: 0, in: false, touch: false };
let gesture = null, box = null, lastClick = { t: 0, type: null };
let cine = false; // kino režim

const X = x => (x - cam.x) * cam.s + vw / 2, Y = y => (y - cam.y) * cam.s + vh / 2;
G.WIND = G.WIND || { x: 7, y: -2.5 }; // shared wind (m/s, world units) for smoke, fog, snow
const WX = sx => (sx - vw / 2) / cam.s + cam.x, WY = sy => (sy - vh / 2) / cam.s + cam.y;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const player = () => S ? S.player : 'R';
const startVisible = () => $('start').style.display !== 'none';
const isAir = u => !!G.UT[u.type].air;
const lift = u => isAir(u) ? 10 + 1.6 * Math.sin(now / 420 + u.id) : 0;
const SX = u => X(u.x), SY = u => Y(u.y) - lift(u);

// ---------------- drawing primitives ----------------
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
}
// pictograms in a 20x12 design box centred on the origin
function pict(c, pic, inner, t, ink) {
  c.strokeStyle = c.fillStyle = ink || '#fff'; c.lineWidth = 1.5; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  switch (pic) {
    case 'dom':
      c.moveTo(-6, 5.5); c.lineTo(3, -1.5);
      c.moveTo(1.4, -3.55); c.lineTo(4.6, .55);
      c.moveTo(1.4, -3.55); c.lineTo(4.6, -6.05);
      c.moveTo(3, -1.5); c.lineTo(6.2, -4);
      c.moveTo(4.6, .55); c.lineTo(7.8, -1.95);
      c.stroke(); break;
    case 'scoot':
      c.moveTo(-4.8, 4.2); c.arc(-6.5, 4.2, 1.7, 0, 6.3);
      c.moveTo(7.7, 4.2); c.arc(6, 4.2, 1.7, 0, 6.3);
      c.moveTo(-5, 2.6); c.lineTo(4.6, 2.6);
      c.moveTo(6, 4.2); c.lineTo(4.2, -4.6); c.moveTo(2.8, -4.6); c.lineTo(5.6, -4.6);
      c.moveTo(-1.6, 2.4); c.lineTo(-.6, -1.6); c.lineTo(3.4, -3.8);
      c.stroke();
      c.beginPath(); c.arc(-.4, -3.9, 2, 0, 6.3); c.fill();
      c.beginPath(); c.moveTo(-2.2, -4.6); c.lineTo(-3.6, -1.6); c.lineTo(-1.2, -2.4); c.closePath(); c.fill();
      break;
    case 'ars':
      c.moveTo(0, -6.5); c.bezierCurveTo(4.6, -2.4, 5.4, 1.6, 2.8, 4.8); c.quadraticCurveTo(0, 6.4, -2.8, 4.8);
      c.bezierCurveTo(-5.4, 1.8, -3.4, -1, -1.4, -2.2); c.bezierCurveTo(-1.2, -3.8, -.6, -5.2, 0, -6.5); c.fill();
      c.fillStyle = inner; c.beginPath(); c.moveTo(.2, -1.2); c.bezierCurveTo(2.6, .8, 2.6, 3, 1.2, 4.4);
      c.quadraticCurveTo(0, 5, -1.2, 4.4); c.bezierCurveTo(-2.4, 3, -1.4, 1, .2, -1.2); c.fill();
      break;
    case 'trac':
      c.rect(-6.6, -5.6, 5, 4.6); c.rect(-1.6, -1, 8, 3.2);
      c.moveTo(-.8, 2.6); c.arc(-4, 2.6, 3.2, 0, 6.3);
      c.moveTo(6.4, 4.2); c.arc(4.6, 4.2, 1.8, 0, 6.3);
      c.moveTo(3.4, -1); c.lineTo(3.4, -4.6);
      c.stroke(); break;
    case 'horse':
      c.moveTo(-5, 6); c.lineTo(-4.4, .2); c.quadraticCurveTo(-3.8, -4.2, -.6, -5.2); c.lineTo(.2, -7); c.lineTo(1.3, -5);
      c.quadraticCurveTo(4.6, -3.8, 6.9, .2); c.quadraticCurveTo(7.4, 1.9, 5.6, 2.2); c.lineTo(2.4, 1.2);
      c.quadraticCurveTo(1, 3, 1.8, 6); c.closePath(); c.fill();
      c.fillStyle = inner; c.beginPath(); c.arc(1.8, -2.3, .8, 0, 6.3); c.fill();
      break;
    case 'fence':
      c.moveTo(-7, 5); c.lineTo(7, -5); c.moveTo(-7, -5); c.lineTo(7, 5);
      c.moveTo(-4.07, 4.9); c.lineTo(-5.93, 2.3); c.moveTo(-5.93, -2.3); c.lineTo(-4.07, -4.9);
      c.stroke();
      c.beginPath(); c.arc(7, -5, .9, 0, 6.3); c.arc(7, 5, .9, 0, 6.3); c.fill();
      break;
    case 'fire':
      c.rect(-8, -1.6, 11.5, 4.4); c.rect(3.5, -3.8, 4.5, 6.6);
      c.moveTo(-7.5, -3); c.lineTo(2.5, -3); c.moveTo(-7.5, -4.8); c.lineTo(2.5, -4.8);
      for (const x of [-6, -3.5, -1, 1.5]) { c.moveTo(x, -3); c.lineTo(x, -4.8); }
      c.moveTo(-3.5, 4.3); c.arc(-5, 4.3, 1.5, 0, 6.3); c.moveTo(6.3, 4.3); c.arc(4.8, 4.3, 1.5, 0, 6.3);
      c.stroke(); break;
    case 'bager':
      c.rect(-8.6, 2.6, 10.4, 3.2); c.rect(-6.6, -2.6, 5.6, 5);
      c.moveTo(-1, -1); c.lineTo(4, -5.6); c.lineTo(8, -.6);
      c.stroke();
      c.beginPath(); c.moveTo(8, -.6); c.lineTo(9.4, 2.4); c.lineTo(6, 2.2); c.closePath(); c.fill();
      break;
    case 'drone': case 'rdrone': {
      const big = pic === 'drone', ry = big ? 3.6 : 4, rx = big ? 6.2 : 5.6, rr0 = big ? 2.5 : 2.1, cy = big ? 0 : -1.2;
      c.moveTo(-rx, cy - ry); c.lineTo(rx, cy + ry); c.moveTo(-rx, cy + ry); c.lineTo(rx, cy - ry); c.stroke();
      c.lineWidth = 1.1; c.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { c.moveTo(sx * rx + rr0, cy + sy * ry); c.arc(sx * rx, cy + sy * ry, rr0, 0, 6.3); }
      c.stroke();
      c.beginPath(); c.rect(-1.8, cy - 1.3, 3.6, 2.6); c.fill();
      if (!big) { // little house hanging under: real-estate drone
        c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, cy + 1.3); c.lineTo(0, 2.2); c.stroke();
        c.beginPath(); c.moveTo(-3.4, 4.2); c.lineTo(0, 1.8); c.lineTo(3.4, 4.2); c.closePath(); c.fill();
        c.fillRect(-2.5, 4, 5, 2.4); c.fillStyle = inner; c.fillRect(-.7, 4.8, 1.4, 1.6);
      }
      break;
    }
    case 'sokol':
      c.moveTo(0, -4.4); c.quadraticCurveTo(3, -4.2, 5, -3.4); c.lineTo(9.6, -5.4); c.lineTo(8.2, -2.6); c.lineTo(9.4, -1.8);
      c.lineTo(6.2, -.6); c.quadraticCurveTo(3, -.2, 1.6, 1.4); c.lineTo(3, 5.6); c.lineTo(-3, 5.6); c.lineTo(-1.6, 1.4);
      c.quadraticCurveTo(-3, -.2, -6.2, -.6); c.lineTo(-9.4, -1.8); c.lineTo(-8.2, -2.6); c.lineTo(-9.6, -5.4); c.lineTo(-5, -3.4);
      c.quadraticCurveTo(-3, -4.2, 0, -4.4); c.fill();
      c.beginPath(); c.arc(0, -4.6, 1.7, 0, 6.3); c.fill();
      c.fillStyle = inner; c.beginPath(); c.moveTo(-.8, 2.2); c.lineTo(0, 4.4); c.lineTo(.8, 2.2); c.closePath(); c.fill();
      break;
    case 'diver':
      rr(c, -7.6, -3.6, 11.2, 6.4, 2.6); c.stroke();
      c.beginPath(); c.moveTo(-2, -3.4); c.lineTo(-2, 2.6); c.stroke();
      c.globalAlpha = .45; c.beginPath(); c.rect(-6.6, -2.6, 3.8, 4.4); c.rect(-1.2, -2.6, 3.8, 4.4); c.fill(); c.globalAlpha = 1;
      c.beginPath(); c.moveTo(3.6, 1.6); c.quadraticCurveTo(7.8, 2.4, 7.8, -1.6); c.lineTo(7.8, -6); c.stroke();
      c.lineWidth = 1; c.beginPath(); c.moveTo(-7.2, 4.8); c.arc(-8.2, 4.8, 1, 0, 6.3); c.moveTo(-4.6, 6.2); c.arc(-5.3, 6.2, .7, 0, 6.3); c.stroke();
      break;
    case 'pot':
      c.lineWidth = 1.2; c.arc(0, -2.2, 5.2, Math.PI * 1.05, Math.PI * 1.95); c.stroke(); // bail handle
      c.beginPath(); c.moveTo(-6.4, -2.2); c.bezierCurveTo(-6.4, 4.4, 6.4, 4.4, 6.4, -2.2); c.closePath(); c.fill();
      c.lineWidth = 1.6; c.beginPath(); c.moveTo(-7.4, -2.2); c.lineTo(7.4, -2.2); c.stroke();
      c.fillStyle = inner; c.fillRect(-4.4, -1, 8.8, .9);
      c.fillStyle = '#ffcf3a';
      for (const fx of [-3, 0, 3]) { c.beginPath(); c.moveTo(fx - 1.4, 6.4); c.quadraticCurveTo(fx - 1, 4.6, fx, 3.6); c.quadraticCurveTo(fx + 1, 4.6, fx + 1.4, 6.4); c.closePath(); c.fill(); }
      break;
    case 'police':
      c.moveTo(-8.4, 2.6); c.lineTo(-8.4, -.6); c.lineTo(-4.4, -1); c.lineTo(-2.6, -3.8); c.lineTo(3, -3.8); c.lineTo(4.8, -1); c.lineTo(8.4, -.4); c.lineTo(8.4, 2.6); c.closePath(); c.stroke();
      c.beginPath(); c.moveTo(-3.2, 4); c.arc(-4.6, 4, 1.7, 0, 6.3); c.moveTo(6, 4); c.arc(4.6, 4, 1.7, 0, 6.3); c.fill();
      c.lineWidth = 1; c.beginPath(); c.moveTo(.2, -3.6); c.lineTo(.2, -1); c.moveTo(-8, .9); c.lineTo(8, .9); c.stroke();
      { const both = t === -1, on = t === undefined || both ? 0 : ((t / 220) | 0) % 2;
        c.fillStyle = on || both ? '#4aa3ff' : '#fff'; c.fillRect(-2.4, -6, 2.3, 1.8); c.fillStyle = on && !both ? '#fff' : '#ff4b3e'; c.fillRect(.4, -6, 2.3, 1.8); }
      break;
    case 'plane':
      c.ellipse(0, 0, 1.6, 6.2, 0, 0, 6.3); c.fill();
      c.beginPath(); rr(c, -10, -3, 20, 2.8, 1.2); c.fill();
      c.beginPath(); rr(c, -4.2, 3.8, 8.4, 1.7, .8); c.fill();
      c.beginPath(); c.moveTo(-3, -6.6); c.lineTo(3, -6.6); c.stroke();
      c.globalAlpha = .8; c.beginPath();
      for (const [dx, dy] of [[-8.4, 1.6], [-6.4, 3.2], [-8.8, 4.8], [8.4, 1.6], [6.4, 3.2], [8.8, 4.8]]) { c.moveTo(dx + .8, dy); c.arc(dx, dy, .8, 0, 6.3); }
      c.fill(); c.globalAlpha = 1;
      break;
  }
}
// ---------------- sprite kit: rugged counters, top-down miniatures, cars (all pre-rendered + cached) ----------------
const mkC = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const srand = seed => { let v = (seed >>> 0) % 2147483646 + 1; return () => (v = v * 16807 % 2147483647) / 2147483647; };
const hashS = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const RGBC = new Map();
function rgbOf(h) { let c = RGBC.get(h); if (!c) { c = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; RGBC.set(h, c); } return c; }
const toHex = (r, g, b) => '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
// k > 0 mixes toward white, k < 0 toward black; #hex, or rgba() when alpha is given
function shade(h, k, a) {
  const c = rgbOf(h), t = k > 0 ? 255 : 0, q = Math.min(1, Math.abs(k));
  const r = Math.round(c[0] + (t - c[0]) * q), g = Math.round(c[1] + (t - c[1]) * q), b = Math.round(c[2] + (t - c[2]) * q);
  return a == null ? toHex(r, g, b) : `rgba(${r},${g},${b},${a})`;
}
function mixH(h1, h2, t) { const a = rgbOf(h1), b = rgbOf(h2), f = i => Math.round(a[i] + (b[i] - a[i]) * t); return toHex(f(0), f(1), f(2)); }
function ell(c, x, y, rx, ry, rot, fill) { c.beginPath(); c.ellipse(x, y, Math.max(.001, rx), Math.max(.001, ry), rot || 0, 0, 6.2832); if (fill) c.fillStyle = fill; c.fill(); }
function rrf(c, x, y, w, h, r, fill) { rr(c, x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); if (fill) c.fillStyle = fill; c.fill(); }
function seg(c, x0, y0, x1, y1, col, lw) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
// shared weathering texture: soot speckle, dust, smudges and fine scratches
let GRIME = null;
function grimeTex() {
  if (GRIME) return GRIME;
  const c = mkC(160, 160), x = c.getContext('2d'), r = srand(97);
  for (let i = 0; i < 26; i++) ell(x, r() * 160, r() * 160, 6 + r() * 16, 2 + r() * 6, r() * 3, `rgba(44,34,20,${.05 + r() * .09})`);
  for (let i = 0; i < 1500; i++) { const s = .7 + r() * 1.8; x.fillStyle = r() < .62 ? `rgba(12,10,6,${.18 + r() * .4})` : `rgba(250,244,226,${.08 + r() * .2})`; x.fillRect(r() * 160, r() * 160, s, s * (.5 + r())); }
  x.lineWidth = .6; for (let i = 0; i < 40; i++) { const px = r() * 160, py = r() * 160, a = r() * 6.28, l = 3 + r() * 9; seg(x, px, py, px + Math.cos(a) * l, py + Math.sin(a) * l, `rgba(250,244,226,${.06 + r() * .12})`, .6); }
  return GRIME = c;
}
// weather whatever is already drawn on canvas x (source-atop), pattern scaled by q, over the box
function weather(x, x0, y0, w, h, q, alpha, rnd) {
  x.save(); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = alpha;
  const ox = (rnd ? rnd() : .3) * 150, oy = (rnd ? rnd() : .6) * 150;
  x.translate(x0, y0); x.scale(q, q); x.translate(-ox, -oy); x.fillStyle = x.createPattern(grimeTex(), 'repeat'); x.fillRect(ox, oy, w / q, h / q);
  x.restore();
}
// night: things drawn after the post lightmap (miniatures, buildings, train) get a cool dim baked in
const SUN = [.62, .78]; // shadow direction, same as terrain.js (light from the upper left)
const nightB = () => S ? Math.round(G.night() * 4) : 0;
function nightDim(x, W, H, nb) { if (!nb) return; x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(9,13,28,${.1 * nb})`; x.fillRect(0, 0, W, H); x.restore(); }
// draw `body` into x with its own soft silhouette shadow (shadowOnly: just the shadow)
function withShadow(x, body, blur, ox, oy, col, shadowOnly) {
  x.save(); x.shadowColor = col; x.shadowBlur = blur; x.shadowOffsetX = 1e4 + ox; x.shadowOffsetY = oy; x.drawImage(body, -1e4, 0); x.restore();
  if (!shadowOnly) x.drawImage(body, 0, 0);
}

// ---- counters: smoked-glass recon markers. A dark, side-tinted translucent plate with a crisp side-coloured edge
// and a light pictogram, casting a soft shadow along the same sun as the houses: it reads as an annotation laid over
// the aerial photo (the ground stays visible through it), not as a painted board piece sitting on top of it.
// hi/mid/lo/rim also dress the miniatures, sprites and sector bars; edge/glass are the marker's own.
const CPAL = {
  R: { hi: '#335f9e', mid: '#2a5290', lo: '#1d3a68', rim: '#0b1527', ink: '#eef2f4', edge: '#64a2f2', glass: [14, 30, 58] },
  M: { hi: '#a23a30', mid: '#923028', lo: '#68211b', rim: '#250907', ink: '#f4eee8', edge: '#f06c5e', glass: [60, 18, 14] },
  N: { hi: '#85826f', mid: '#77745f', lo: '#57554a', rim: '#24231d', ink: '#ecebe3', edge: '#c4c0aa', glass: [40, 40, 34] } };
const cpal = side => CPAL[side] || CPAL.N;
const plateR = h => Math.min(3.2, h * .2);
function plate(x, w, h, side, rnd, k, shadow, pic, flip, ph) {
  const P = cpal(side), r = plateR(h), x0 = -w / 2, y0 = -h / 2, [gr, gg, gb] = P.glass;
  if (shadow) { // shadow only (drawn far off and offset back), so the glass above it stays see-through
    x.save(); x.shadowColor = 'rgba(4,5,3,.42)'; x.shadowBlur = 3.6 * k; x.shadowOffsetX = (1e4 + 2.4 * SUN[0]) * k; x.shadowOffsetY = 2.4 * SUN[1] * k;
    rrf(x, x0 - 1e4, y0, w, h, r, '#000'); x.restore();
  }
  const g = x.createLinearGradient(0, y0, 0, y0 + h), rgba = (m, a) => `rgba(${Math.min(255, gr * m + 10 * (m - 1)) | 0},${Math.min(255, gg * m + 10 * (m - 1)) | 0},${Math.min(255, gb * m + 10 * (m - 1)) | 0},${a})`;
  g.addColorStop(0, rgba(1.7, .8)); g.addColorStop(.48, rgba(1, .78)); g.addColorStop(1, rgba(.6, .86));
  rrf(x, x0, y0, w, h, r, g);
  x.save(); rr(x, x0, y0, w, h, r); x.clip(); // glass sheen on the upper half
  const g2 = x.createLinearGradient(0, y0, 0, y0 + h * .5); g2.addColorStop(0, 'rgba(255,255,255,.16)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g2; x.fillRect(x0, y0, w, h * .5); x.restore();
  if (pic) {
    x.save(); const q = 1.04 * Math.min(w / 30, h / 18); x.scale(q * (flip ? -1 : 1), q);
    x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 1.4 * k;
    pict(x, pic, `rgb(${gr},${gg},${gb})`, ph === 2 ? -1 : ph * 220, P.ink); x.restore();
  }
  rr(x, x0 - .35, y0 - .35, w + .7, h + .7, r + .35); x.lineWidth = .8; x.strokeStyle = 'rgba(0,0,0,.5)'; x.stroke(); // keyline: holds on pale fields
  rr(x, x0 + .55, y0 + .55, w - 1.1, h - 1.1, Math.max(.5, r - .55)); x.lineWidth = 1.2; x.strokeStyle = P.edge; x.stroke();
}
const CIMG = new Map();
function counterImg(side, pic, w, h, flip, ph, air) {
  const key = side + pic + w + 'x' + h + (flip ? 'f' : '') + ph + (air ? 'a' : '') + '@' + dpr;
  let c = CIMG.get(key); if (c) return c;
  if (CIMG.size > 600) CIMG.clear();
  const P = cpal(side), px = air ? 11 : 5, py = 6, k = dpr;
  c = mkC((w + 2 * px) * k, (h + 2 * py) * k); const x = c.getContext('2d');
  x.scale(k, k); x.translate(px + w / 2, py + h / 2); x.lineJoin = 'round'; x.lineCap = 'round';
  if (air) { // swept chevron wings: the marker is airborne
    for (const [lw, col] of [[2.8, 'rgba(0,0,0,.45)'], [1.3, P.edge]]) {
      x.lineWidth = lw; x.strokeStyle = col; x.beginPath();
      for (const d of [-1, 1]) { x.moveTo(d * (w / 2 + 1), -h * .22); x.lineTo(d * (w / 2 + 7.5), h * .04); x.lineTo(d * (w / 2 + 1.5), h * .2); }
      x.stroke();
    }
  }
  plate(x, w, h, side, srand(hashS(key)), k, true, pic, flip, ph);
  c.cw = w + 2 * px; c.ch = h + 2 * py; CIMG.set(key, c); return c;
}
function picCanvas(pic, side, w, h) {
  const c = mkC(w * 2, h * 2), x = c.getContext('2d'); x.scale(2, 2); x.translate(w / 2, h / 2); x.lineJoin = 'round';
  plate(x, w - 1, h - 1, side, srand(hashS(pic + side + w)), 2, false, pic, false, 0);
  return c;
}

// ---- top-down miniatures (sprite units ≈ metres, exaggerated for legibility; nose → +x) ----
const MINI0 = 1.3, MINI1 = 1.6;      // zoom band where counters hand over to miniatures + compact tags
const TAGW = 24;                      // compact tag width (counter is 30)
const miniPs = s => s + (.2 * s + 1.2) * smooth(.45, 1.5, s); // screen px per sprite unit (also used for cars)
const SKIN = ['#d8ae8c', '#c4977a', '#e0bea0', '#b48466'];
function figItem(c, item) {
  switch (item) {
    case 'fork': seg(c, .1, .46, 1.55, .34, '#5e432a', .08); seg(c, 1.52, .2, 1.56, .48, '#7d8386', .06); for (const y of [.22, .34, .46]) seg(c, 1.54, y, 1.9, y - .02, '#969c9f', .045); break;
    case 'rake': seg(c, .1, .46, 1.6, .38, '#6d5232', .08); seg(c, 1.6, .12, 1.62, .64, '#6f7578', .07); for (let y = .14; y < .64; y += .1) seg(c, 1.61, y, 1.74, y, '#80868a', .035); break;
    case 'shovel': seg(c, .1, .46, 1.3, .4, '#614a2e', .08); rrf(c, 1.28, .26, .44, .3, .08, '#5f6366'); c.fillStyle = 'rgba(70,52,30,.6)'; c.fillRect(1.55, .27, .16, .28); break;
    case 'sabre': ell(c, .34, .52, .09, .09, 0, '#2b2b2b'); seg(c, .38, .56, 1.5, .98, '#cfd3d6', .05); break;
    case 'can': rrf(c, -.2, -.92, .48, .34, .06, '#8e2219'); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-.2, -.66, .48, .08); ell(c, .24, -.88, .05, .05, 0, '#222'); break;
    case 'tyre': c.strokeStyle = '#1a1a1a'; c.lineWidth = .16; c.beginPath(); c.arc(.7, .62, .3, 0, 6.2832); c.stroke(); break;
    case 'glove': ell(c, .62, -.56, .14, .12, 0, '#7e5f38'); ell(c, .66, -.6, .27, .15, .2, '#5a4430'); ell(c, .6, -.6, .14, .08, .2, '#a99a7c'); ell(c, .88, -.58, .08, .08, 0, '#34302a'); break;
  }
}
// a standing person seen from above: feet, arms, shoulders, head/cap; o.fr 1/2 = stride
function fig(c, px, py, o) {
  c.save(); c.translate(px, py); const k = o.sc || 1; c.scale(k, k);
  const st = o.fr === 1 ? .24 : o.fr === 2 ? -.24 : 0, coat = o.coat, sl = shade(coat, -.22);
  if (o.fins) { c.fillStyle = '#101214'; ell(c, -.48 + st * .6, -.2, .38, .13); ell(c, -.48 - st * .6, .2, .38, .13); }
  if (!o.noFeet) { c.fillStyle = o.boot || '#1d1b17'; ell(c, .12 + st, -.18, .19, .1); ell(c, .12 - st, .18, .19, .1); }
  if (o.reach) { ell(c, .36, -.36, .3, .11, .35, sl); ell(c, .36, .36, .3, .11, -.35, sl); }
  else { ell(c, .03 - st * .7, -.46, .24, .12, 0, sl); ell(c, .03 + st * .7, .46, .24, .12, 0, sl); }
  if (o.pack) { rrf(c, -.52, -.24, .36, .48, .12, o.pack); c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(-.47, -.18, .06, .36); }
  const g = c.createRadialGradient(.06, -.14, .03, 0, 0, .6); g.addColorStop(0, shade(coat, .16)); g.addColorStop(.6, coat); g.addColorStop(1, shade(coat, -.45));
  ell(c, 0, 0, .29, .5, 0, g);
  if (o.vest) { ell(c, -.01, 0, .24, .43, 0, o.vest); c.fillStyle = 'rgba(205,208,200,.85)'; c.fillRect(-.15, -.4, .05, .8); c.fillRect(.08, -.38, .05, .76); }
  if (o.sash) seg(c, -.2, -.42, .2, .42, o.sash, .11);
  if (o.hood) { ell(c, -.03, 0, .25, .24, 0, shade(coat, -.08)); ell(c, .13, 0, .09, .14, 0, '#0d0c0b'); }
  else {
    ell(c, .09, 0, .17, .17, 0, o.skin || SKIN[0]);
    if (o.brim) ell(c, 0, 0, .3, .3, 0, o.brim);
    ell(c, .0, 0, .18, .19, 0, o.head || '#3a2c20');
    if (o.mask) ell(c, .15, 0, .07, .13, 0, '#7da0b0');
  }
  if (o.item) figItem(c, o.item);
  c.restore();
}
function people(c, spots, fr, base) {
  spots.forEach((p, i) => fig(c, p[0], p[1], Object.assign({ fr: fr ? 1 + ((fr - 1 + i) % 2) : 0 }, base, p[2])));
}
function scooter(c, x, y, coat, fr) {
  c.save(); c.translate(x, y); c.scale(1.15, 1.15);
  rrf(c, -.8, -.17, 1.4, .34, .12, '#26282b'); c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(-.72, -.12, 1.25, .05);
  c.fillStyle = '#111'; c.fillRect(-.94, -.08, .18, .16); c.fillRect(.6, -.08, .22, .16);
  ell(c, -.9, 0, .05, .06, 0, '#8e1a14');
  seg(c, .62, 0, .8, 0, '#5d6266', .1); seg(c, .8, -.44, .8, .44, '#1a1b1d', .1);
  fig(c, .02, 0, { coat, hood: true, reach: true, noFeet: true, sc: .95 });
  c.restore();
}
function horseTop(c, x, y, o) {
  c.save(); c.translate(x, y); c.scale(o.sc, o.sc);
  const lg = o.fr === 1 ? 1 : o.fr === 2 ? -1 : 0, coat = o.coat;
  c.fillStyle = shade(coat, -.45);
  for (const [lx, ly, sg] of [[.72, -.3, 1], [.72, .3, -1], [-.8, -.3, -1], [-.8, .3, 1]]) ell(c, lx + lg * sg * .3, ly * 1.2, .17, .09);
  c.strokeStyle = o.mane; c.lineWidth = .17; c.lineCap = 'round'; c.beginPath(); c.moveTo(-1.15, 0); c.quadraticCurveTo(-1.55, lg * .1, -1.9, .1 - lg * .08); c.stroke();
  const g = c.createRadialGradient(-.1, -.12, .1, -.1, 0, 1.25); g.addColorStop(0, shade(coat, .14)); g.addColorStop(.7, coat); g.addColorStop(1, shade(coat, -.42));
  ell(c, -.12, 0, 1.18, .44, 0, g);
  const hx = lg * .06;
  ell(c, .98 + hx, 0, .55, .21, 0, shade(coat, -.04));
  ell(c, 1.6 + hx, 0, .34, .15, 0, shade(coat, -.12));
  ell(c, 1.88 + hx, 0, .09, .1, 0, shade(coat, -.5));
  c.fillStyle = o.mane; c.fillRect(.55 + hx, -.045, .75, .09);
  ell(c, 1.36 + hx, -.1, .06, .045, 0, o.mane); ell(c, 1.36 + hx, .1, .06, .045, 0, o.mane);
  rrf(c, -.62, -.47, .78, .94, .14, o.cloth);
  ell(c, -.12, -.5, .2, .08, 0, '#151310'); ell(c, -.12, .5, .2, .08, 0, '#151310');
  fig(c, -.18, 0, { coat: o.jacket, head: '#191919', skin: SKIN[0], sc: .92, noFeet: true });
  c.restore();
}
// vehicles
function tyre(c, x, y, l, w, fr, n) {
  rrf(c, x - l / 2, y - w / 2, l, w, Math.min(l, w) * .3, '#151515');
  const sp = l / (n || 5), off = ((fr || 0) % 3) * sp / 3;
  c.strokeStyle = '#2f2e2b'; c.lineWidth = Math.min(l, w) * .16; c.beginPath();
  for (let t = x - l / 2 + off + sp * .25; t < x + l / 2 - sp * .3; t += sp) { c.moveTo(t, y - w * .42); c.lineTo(t + sp * .3, y); c.lineTo(t, y + w * .42); }
  c.stroke();
}
function vbody(c, x0, y0, L, W, r, col) {
  const g = c.createLinearGradient(0, y0, 0, y0 + W);
  g.addColorStop(0, shade(col, -.45)); g.addColorStop(.16, shade(col, -.08)); g.addColorStop(.5, shade(col, .1)); g.addColorStop(.84, shade(col, -.08)); g.addColorStop(1, shade(col, -.48));
  rrf(c, x0, y0, L, W, r, g); c.lineWidth = .05; c.strokeStyle = 'rgba(0,0,0,.6)'; c.stroke();
}
function mud(c, rnd, x0, x1, y0, y1, n, a) { for (let i = 0; i < n; i++) ell(c, x0 + rnd() * (x1 - x0), y0 + rnd() * (y1 - y0), .06 + rnd() * .2, .04 + rnd() * .1, rnd() * 3, `rgba(${62 + rnd() * 20 | 0},${48 + rnd() * 14 | 0},30,${a * (.5 + rnd() * .5)})`); }
// emergency lamps; ph 0 = red lit, 1 = blue lit (same phase the post module uses for the glow), 2 = both lit (reduced motion)
const lampPh = (u, rm) => rm ? 2 : ((now / 130 + u.id * .37) | 0) % 2;
function lightbar(c, x, ph, span) {
  rrf(c, x - .17, -span / 2, .34, span, .1, '#161616');
  const hs = span / 2 - .07, red = ph !== 1, blue = ph !== 0;
  rrf(c, x - .12, -hs, .24, hs - .05, .06, red ? '#ff5a40' : '#4a1410');
  rrf(c, x - .12, .05, .24, hs - .05, .06, blue ? '#5b9bff' : '#0f2048');
  if (red) ell(c, x, -hs / 2, .07, hs * .32, 0, 'rgba(255,255,255,.85)');
  if (blue) ell(c, x, hs / 2, .07, hs * .32, 0, 'rgba(255,255,255,.85)');
}
function carTop(c, o) {
  const L = o.L || 4.4, W = o.W || 1.86, hl = L / 2, hw = W / 2, st = o.st || 0, rnd = o.rnd || srand(1);
  const col = st === 1 ? mixH(o.col, '#22180f', .6) : st === 2 ? '#27231f' : o.col;
  for (const sx of [L * .3, -L * .3]) for (const sy of [-1, 1]) {
    if (st === 2) { rrf(c, sx - .28, sy * hw * .9 - .12, .56, .24, .08, '#4c4945'); ell(c, sx, sy * hw * .9, .12, .08, 0, '#2a2826'); }
    else rrf(c, sx - .32, sy * hw * .95 - .13, .64, .26, .1, '#141414');
  }
  vbody(c, -hl, -hw, L, W, Math.min(.55, W * .3), col);
  if (st !== 2) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(hl * .46, -hw * .66, hl * .44, hw * 1.32); }
  const gl = st === 2 ? '#0b0a09' : st === 1 ? '#160d08' : '#1a232b';
  poly(c, [hl * .44, -hw * .8, hl * .44, hw * .8, hl * .16, hw * .7, hl * .16, -hw * .7], gl);
  poly(c, [-hl * .5, -hw * .72, -hl * .5, hw * .72, -hl * .68, hw * .8, -hl * .68, -hw * .8], gl);
  c.fillStyle = gl; c.fillRect(-hl * .5, -hw * .86, hl * .66, hw * .14); c.fillRect(-hl * .5, hw * .72, hl * .66, hw * .14);
  rrf(c, -hl * .5, -hw * .72, hl * .66, hw * 1.44, .18, st === 0 ? shade(col, .08) : shade(col, -.06));
  if (o.ev && st === 0) rrf(c, -hl * .42, -hw * .52, hl * .5, hw * 1.04, .12, '#131a21');
  if (st === 0) {
    seg(c, hl * .4, -hw * .45, hl * .22, -hw * .05, 'rgba(190,210,225,.25)', .07);
    c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(-hl * .46, -hw * .52, hl * .56, hw * .16);
    c.fillStyle = o.brake ? '#ff2a1a' : '#7a1712'; c.fillRect(-hl + .03, -hw * .8, .11, .34); c.fillRect(-hl + .03, hw * .8 - .34, .11, .34);
    c.fillStyle = '#d9d4c0'; rrf(c, hl - .15, -hw * .82, .11, .34, .04); rrf(c, hl - .15, hw * .82 - .34, .11, .34, .04);
  }
  ell(c, hl * .3, -hw - .08, .1, .08, 0, col); ell(c, hl * .3, hw + .08, .1, .08, 0, col);
  mud(c, rnd, -hl, hl, -hw, -hw * .6, 6, .45); mud(c, rnd, -hl, hl, hw * .6, hw, 6, .45);
  if (st === 1) { // paint blistering, charring from the cabin outwards
    for (let i = 0; i < 9; i++) ell(c, (rnd() - .5) * L * .8, (rnd() - .5) * W * .8, .2 + rnd() * .5, .12 + rnd() * .3, rnd() * 3, `rgba(14,10,7,${.45 + rnd() * .35})`);
    const g = c.createRadialGradient(-hl * .15, 0, .05, -hl * .15, 0, hw * 1.1); g.addColorStop(0, 'rgba(255,120,30,.55)'); g.addColorStop(1, 'rgba(255,90,20,0)');
    c.fillStyle = g; c.fillRect(-hl * .6, -hw, hl * .9, W);
  } else if (st === 2) { // burned-out husk: rust bloom, ash, sagging roof
    for (let i = 0; i < 14; i++) ell(c, (rnd() - .5) * L * .9, (rnd() - .5) * W * .85, .15 + rnd() * .45, .1 + rnd() * .25, rnd() * 3, rnd() < .6 ? `rgba(118,62,30,${.5 + rnd() * .4})` : `rgba(150,82,40,${.35 + rnd() * .3})`);
    for (let i = 0; i < 18; i++) ell(c, (rnd() - .5) * L * .85, (rnd() - .5) * W * .8, .04 + rnd() * .1, .03 + rnd() * .06, 0, `rgba(150,146,138,${.3 + rnd() * .4})`);
    seg(c, -hl * .45, -hw * .3, hl * .05, hw * .2, 'rgba(0,0,0,.5)', .06); seg(c, -hl * .2, hw * .4, hl * .1, -hw * .35, 'rgba(0,0,0,.4)', .05);
  }
}
function drawTrac(c, side, fr, ph, rnd) {
  const paint = side === 'M' ? '#9a2a20' : side === 'R' ? '#2b5395' : '#55703a';
  tyre(c, -1.35, -1.06, 1.6, .64, fr, 6); tyre(c, -1.35, 1.06, 1.6, .64, fr, 6);
  tyre(c, 1.62, -.84, .98, .4, fr, 4); tyre(c, 1.62, .84, .98, .4, fr, 4);
  rrf(c, -2.3, -.5, 4.6, 1, .2, '#262624');
  rrf(c, -2.58, -.17, .32, .34, .05, '#1c1c1c');
  vbody(c, -.4, -.52, 2.75, 1.04, .32, paint);
  for (let x = 1.95; x < 2.32; x += .11) seg(c, x, -.38, x, .38, 'rgba(0,0,0,.4)', .04);
  rrf(c, 2.32, -.56, .42, 1.12, .08, '#383a3b'); for (let y = -.45; y < .5; y += .22) seg(c, 2.34, y, 2.72, y, 'rgba(0,0,0,.45)', .035);
  ell(c, .45, -.32, .12, .12, 0, '#161616'); ell(c, .43, -.34, .05, .05, 0, '#505050');
  for (const sy of [-1, 1]) { rrf(c, -2.18, sy > 0 ? .6 : -1.32, 1.68, .72, .26, shade(paint, -.1)); c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(-2.0, sy > 0 ? .66 : -1.0, 1.3, .1); }
  rrf(c, -2.2, -.86, 1.95, 1.72, .22, '#1b2228');
  const rg = c.createLinearGradient(0, -.8, 0, .8); rg.addColorStop(0, '#a29f95'); rg.addColorStop(.5, '#d2cfc5'); rg.addColorStop(1, '#94918a');
  rrf(c, -2.12, -.78, 1.8, 1.56, .2, rg);
  ell(c, -.45, -.62, .1, .1, 0, '#c47a1a');
  mud(c, rnd, -2.3, 2.6, -1.4, 1.4, 34, .7);
}
function drawBager(c, side, fr, ph, rnd) {
  const Yc = '#c3911e', P = cpal(side);
  for (const sy of [-1, 1]) {
    rrf(c, -2.05, sy * 1.12 - .42, 4.1, .84, .38, '#1b1b1a');
    c.strokeStyle = '#3a3936'; c.lineWidth = .07; c.beginPath(); const off = (fr % 3) * .12;
    for (let x = -1.9 + off; x < 1.95; x += .36) { c.moveTo(x, sy * 1.12 - .38); c.lineTo(x, sy * 1.12 + .38); } c.stroke();
    mud(c, rnd, -2, 2, sy * 1.12 - .4, sy * 1.12 + .4, 14, .8);
  }
  vbody(c, -1.95, -1.2, 3.1, 2.4, .5, Yc);
  rrf(c, -2.05, -1.12, .7, 2.24, .45, shade(Yc, -.28)); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-1.4, -1.1, .05, 2.2);
  for (let y = -.1; y < .9; y += .14) seg(c, -1.2, y, -.45, y, 'rgba(0,0,0,.35)', .05);
  rrf(c, -.05, -1.15, 1.15, 1.0, .18, '#1c242b'); rrf(c, .02, -1.08, .95, .86, .14, '#bfbaab');
  c.fillStyle = 'rgba(28,36,44,.9)'; c.fillRect(.95, -1.05, .12, .8);
  c.fillStyle = P.mid; c.fillRect(-1.95, .5, .42, .38);
  vbody(c, .4, .06, 4.0, .52, .22, Yc); seg(c, .7, .44, 3.0, .44, '#b9bcbf', .08);
  vbody(c, 3.95, .11, 1.6, .42, .16, shade(Yc, -.12));
  poly(c, [5.45, -.15, 6.05, -.05, 6.05, .75, 5.45, .85], '#393b3d', '#1b1c1d', .05);
  for (let y = 0; y < .8; y += .2) seg(c, 6.05, y, 6.2, y, '#7f8386', .07);
  mud(c, rnd, 5.4, 6.1, -.1, .8, 10, .8); mud(c, rnd, -1.9, 1.1, -1.2, 1.2, 16, .45);
}
function drawFire(c, side, fr, ph, rnd) {
  const R = '#9e231b';
  for (const x of [2.6, -1.5, -2.55]) { tyre(c, x, -1.18, .95, .4, 0, 4); tyre(c, x, 1.18, .95, .4, 0, 4); }
  vbody(c, -3.65, -1.22, 5.75, 2.44, .25, R);
  for (let x = -3.4; x < 1.9; x += .18) { seg(c, x, -1.2, x, -.98, 'rgba(255,255,255,.14)', .04); seg(c, x, .98, x, 1.2, 'rgba(255,255,255,.14)', .04); }
  rrf(c, -3.45, -.92, 5.35, 1.84, .12, '#8c9092');
  c.strokeStyle = 'rgba(0,0,0,.15)'; c.lineWidth = .03; c.beginPath(); for (let x = -3.4; x < 1.9; x += .25) { c.moveTo(x, -.9); c.lineTo(x + .5, .9); } c.stroke();
  for (const y of [-.42, .42]) seg(c, -3.5, y, 2.9, y, '#c6c9cb', .1);
  for (let x = -3.35; x < 2.9; x += .36) seg(c, x, -.42, x, .42, '#999da0', .07);
  ell(c, -3.0, -.68, .2, .2, 0, '#2a2a2a'); ell(c, -3.0, .68, .2, .2, 0, '#2a2a2a');
  vbody(c, 2.05, -1.2, 1.72, 2.4, .35, R);
  rrf(c, 2.2, -1.02, 1.08, 2.04, .18, '#d6d2c6');
  poly(c, [3.3, -1.08, 3.64, -1.0, 3.64, 1.0, 3.3, 1.08], '#19212a');
  for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#c9b43a' : R; c.fillRect(-3.66, -1.0 + i * .5, .12, .5); }
  lightbar(c, 3.05, ph, 1.7);
  mud(c, rnd, -3.6, 3.6, -1.2, -.95, 10, .5); mud(c, rnd, -3.6, 3.6, .95, 1.2, 10, .5);
}
function drawPolice(c, side, fr, ph, rnd) {
  carTop(c, { col: '#b9bdc1', L: 4.6, W: 1.96, st: 0, rnd });
  c.fillStyle = '#1c3a82'; c.fillRect(-2.05, -.98, 4.0, .13); c.fillRect(-2.05, .85, 4.0, .13);
  c.fillStyle = '#93b53a'; c.fillRect(-2.05, -.85, 4.0, .05); c.fillRect(-2.05, .8, 4.0, .05);
  rrf(c, 1.25, -.3, .85, .6, .08, '#1c3a82'); c.fillStyle = '#e2e6e9'; c.fillRect(1.4, -.05, .55, .1);
  c.fillStyle = '#1a1a1a'; c.fillRect(-.95, -.15, .2, .3); c.fillRect(-.7, -.15, .2, .3);
  lightbar(c, .02, ph, 1.38);
}
function drawKotlik(c, side, fr, ph, rnd) {
  const P = cpal(side), OL = '#4f5435';
  tyre(c, -2.0, -1.06, .8, .32, 0, 4); tyre(c, -2.0, 1.06, .8, .32, 0, 4);
  seg(c, -.75, 0, -.1, 0, '#262624', .14);
  vbody(c, -3.45, -.98, 2.75, 1.96, .25, OL);
  ell(c, -2.15, 0, .86, .86, 0, '#262522');
  const g = c.createRadialGradient(-2.25, -.1, .05, -2.15, 0, .72); g.addColorStop(0, '#94442a'); g.addColorStop(.7, '#6e2c15'); g.addColorStop(1, '#3e180b');
  ell(c, -2.15, 0, .7, .7, 0, g);
  const B = [[-2.35, -.2], [-1.95, .25], [-2.2, .35], [-1.9, -.3], [-2.45, .15]];
  for (let i = 0; i < 3; i++) { const b = B[(fr + i * 2) % B.length]; ell(c, b[0], b[1], .09, .09, 0, 'rgba(200,120,80,.55)'); }
  seg(c, -2.0, .1, -1.15, .8, '#8d9296', .07);
  ell(c, -3.1, .62, .2, .2, 0, '#181716'); ell(c, -3.1, .62, .1, .1, 0, '#070707');
  rrf(c, -1.3, -.8, .5, .72, .05, '#6b4f2e'); for (const y of [-.65, -.45, -.25]) ell(c, -1.05, y, .2, .08, 0, '#b07c42');
  tyre(c, .55, -.9, .7, .3, 0, 3); tyre(c, .55, .9, .7, .3, 0, 3); tyre(c, 2.65, -.9, .7, .3, 0, 3); tyre(c, 2.65, .9, .7, .3, 0, 3);
  vbody(c, -.15, -.88, 3.45, 1.76, .3, OL);
  rrf(c, -.05, -.78, 2.05, 1.56, .18, '#656849'); for (let x = .3; x < 2; x += .4) seg(c, x, -.78, x, .78, 'rgba(0,0,0,.2)', .05);
  poly(c, [2.0, -.78, 2.25, -.74, 2.25, .74, 2.0, .78], '#1b232a');
  ell(c, -.22, 0, .32, .32, 0, '#141414');
  poly(c, [.05, -.74, -.75, -.6, .05, -.44], P.mid, P.rim, .03);
  mud(c, rnd, -3.4, 3.3, -1.0, 1.0, 22, .6);
}
function rotor(c, x, y, r, fr) {
  const g = c.createRadialGradient(x, y, r * .2, x, y, r); g.addColorStop(0, 'rgba(200,204,208,.26)'); g.addColorStop(.85, 'rgba(200,204,208,.14)'); g.addColorStop(1, 'rgba(200,204,208,0)');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fill();
  const a = (fr % 3) * 1.05 + x * 3;
  seg(c, x - Math.cos(a) * r * .9, y - Math.sin(a) * r * .9, x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9, 'rgba(225,228,230,.35)', r * .14);
  ell(c, x, y, r * .2, r * .2, 0, '#121212');
}
function drawDrone(c, side, fr) {
  const P = cpal(side);
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) seg(c, 0, 0, sx * .95, sy * .95, '#26282b', .2);
  rrf(c, -.55, -.36, 1.1, .72, .2, '#2a2c30'); rrf(c, -.42, -.26, .84, .52, .16, '#3e4146');
  c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(-.35, -.2, .6, .07);
  ell(c, -.05, 0, .16, .12, 0, '#e2dccd');
  ell(c, .5, -.22, .06, .06, 0, P.hi); ell(c, .5, .22, .06, .06, 0, P.hi); ell(c, -.52, 0, .05, .05, 0, '#b0221a');
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sy], i) => rotor(c, sx * .95, sy * .95, .62, fr + i));
}
function drawRealdron(c, side, fr) {
  const P = cpal(side), hx = -1.35;
  for (const [px, py] of [[hx - .4, -.4], [hx - .4, .4], [hx + .4, -.4], [hx + .4, .4]]) seg(c, -.2, 0, px, py, 'rgba(25,25,25,.6)', .035);
  rrf(c, hx - .45, -.42, .9, .84, .04, '#cdc6b6');
  poly(c, [hx - .55, -.5, hx + .55, -.5, hx + .55, 0, hx - .55, 0], '#a03a2e'); poly(c, [hx - .55, 0, hx + .55, 0, hx + .55, .5, hx - .55, .5], '#7c2c23');
  seg(c, hx - .55, 0, hx + .55, 0, '#5a1f18', .05); ell(c, hx + .25, -.25, .07, .07, 0, '#4a4a4a');
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) seg(c, 0, 0, sx * 1.1, sy * 1.0, '#a6abaf', .2);
  const g = c.createLinearGradient(0, -.4, 0, .4); g.addColorStop(0, '#b7bbbe'); g.addColorStop(.5, '#e2e4e6'); g.addColorStop(1, '#a9adb0');
  rrf(c, -.62, -.4, 1.24, .8, .26, g); c.fillStyle = P.mid; c.fillRect(-.45, -.06, .9, .12);
  ell(c, .66, 0, .14, .14, 0, '#191919'); ell(c, .72, 0, .07, .07, 0, '#36607f');
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sy], i) => rotor(c, sx * 1.1, sy * 1.0, .7, fr + i));
}
function drawCmel(c, side, fr) {
  const P = cpal(side), Yl = '#b8973a';
  const wg = c.createLinearGradient(-.1, 0, 1.6, 0); wg.addColorStop(0, shade(Yl, -.22)); wg.addColorStop(.4, shade(Yl, .05)); wg.addColorStop(1, shade(Yl, -.14));
  rrf(c, -.1, -4.55, 1.7, 9.1, .5, wg); c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = .05; c.stroke();
  rrf(c, -.1, -4.55, 1.7, .55, .4, P.mid); rrf(c, -.1, 4.0, 1.7, .55, .4, P.mid);
  seg(c, .25, -4.2, .25, -.6, 'rgba(0,0,0,.3)', .04); seg(c, .25, .6, .25, 4.2, 'rgba(0,0,0,.3)', .04);
  seg(c, -.24, -3.9, -.24, 3.9, '#262626', .07); for (let y = -3.7; y <= 3.7; y += .5) ell(c, -.24, y, .05, .05, 0, '#0e0e0e');
  rrf(c, -3.75, -1.6, .8, 3.2, .3, wg); rrf(c, -3.75, -1.6, .8, .35, .2, P.mid); rrf(c, -3.75, 1.25, .8, .35, .2, P.mid);
  const fg = c.createLinearGradient(0, -.55, 0, .55); fg.addColorStop(0, shade(Yl, -.4)); fg.addColorStop(.5, shade(Yl, .1)); fg.addColorStop(1, shade(Yl, -.45));
  c.beginPath(); c.moveTo(3.45, 0); c.bezierCurveTo(3.45, -.5, 2.6, -.55, 1.6, -.52); c.lineTo(-3.4, -.2); c.quadraticCurveTo(-3.75, 0, -3.4, .2); c.lineTo(1.6, .52); c.bezierCurveTo(2.6, .55, 3.45, .5, 3.45, 0);
  c.fillStyle = fg; c.fill(); c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = .05; c.stroke();
  seg(c, -3.75, 0, -2.5, 0, P.mid, .16);
  rrf(c, 1.55, -.32, .8, .64, .1, '#878377');
  const cg = c.createLinearGradient(0, -.34, 0, .34); cg.addColorStop(0, '#1a2229'); cg.addColorStop(.4, '#4c5f6c'); cg.addColorStop(1, '#141b21');
  ell(c, .8, 0, .62, .34, 0, cg); seg(c, .8, -.34, .8, .34, 'rgba(0,0,0,.6)', .04);
  rrf(c, 2.4, -.45, .95, .9, .35, '#55514a'); seg(c, 2.6, -.5, 3.1, -.52, 'rgba(20,20,20,.6)', .08); seg(c, 2.6, .5, 3.1, .52, 'rgba(20,20,20,.6)', .08);
  ell(c, 3.55, 0, .12, 1.28, 0, 'rgba(35,35,35,.22)');
  const a = (fr % 3) * .9; seg(c, 3.55, -1.2 * Math.cos(a), 3.55, 1.2 * Math.cos(a), 'rgba(30,30,30,.45)', .1);
  ell(c, 3.6, 0, .15, .15, 0, '#c9c6bb');
  mud(c, srand(5), -3.4, 3.4, -.5, .5, 12, .4);
}
const frPpl = (u, mv) => mv ? 1 + ((now / 170 + u.id * .37) | 0) % 2 : 0;
const frTrk = (u, mv) => mv ? ((now / 110 + u.id) | 0) % 3 : 0;
const frRot = u => ((now / 38 + u.id) | 0) % 3;
const frPot = u => ((now / 420 + u.id) | 0) % 3;
const MINI = {
  dom: { b: [-1.9, 3.4, -2.3, 2.4], fr: frPpl, d: (c, side, fr) => people(c, [[1, 0, { item: 'fork', coat: '#3a4237', skin: SKIN[0] }], [-.85, -1.3, { item: 'rake', coat: '#463d33', skin: SKIN[1] }], [-.75, 1.35, { item: 'shovel', coat: '#333a43', skin: SKIN[2] }]], fr, { sc: 1.3, vest: '#a8b43a', head: cpal(side).mid }) },
  fence: { b: [-1.9, 3.2, -2.3, 2.6], fr: frPpl, d: (c, side, fr) => people(c, [[.9, -.2], [-.8, -1.4], [-.6, 1.2]], fr, { sc: 1.3, coat: '#d9d5c9', head: '#1c1c1c', sash: cpal(side).mid, item: 'sabre' }) },
  divers: { b: [-2.3, 2.2, -2.2, 2.3], fr: frPpl, d: (c, side, fr) => people(c, [[.9, 0, { item: 'tyre' }], [-.7, -1.3], [-.6, 1.3]], fr, { sc: 1.25, coat: '#1b1f23', head: '#111315', mask: true, pack: cpal(side).mid, fins: true, boot: '#101214' }) },
  scoot: { b: [-3.1, 2.4, -2.3, 2.3], d: (c, side) => { const P = cpal(side); scooter(c, 1.1, -1.05, '#393d42'); scooter(c, -.45, 1.1, '#525b3c'); scooter(c, -1.95, -.55, P.lo); } },
  ars: { b: [-1.0, 1.0, -1.5, 1.0], fr: frPpl, d: (c, side, fr) => fig(c, 0, 0, { coat: '#232428', hood: true, item: 'can', sc: 1.5, fr }) },
  sokol: { b: [-1.0, 1.5, -1.3, 1.0], fr: frPpl, d: (c, side, fr) => fig(c, 0, 0, { coat: '#4a5134', head: '#3a3024', brim: '#463a2a', item: 'glove', sc: 1.5, fr }) },
  horse: { b: [-2.6, 2.8, -2.0, 2.0], fr: (u, mv) => mv ? 1 + ((now / 130 + u.id * .37) | 0) % 2 : 0, d: (c, side, fr) => { const P = cpal(side); horseTop(c, .35, -.98, { sc: 1.2, coat: '#5a3a22', mane: '#1e1611', jacket: P.mid, cloth: P.lo, fr }); horseTop(c, -.35, .98, { sc: 1.2, coat: '#2a2420', mane: '#100e0d', jacket: P.mid, cloth: P.lo, fr: fr ? 3 - fr : 0 }); } },
  trac: { b: [-2.6, 2.75, -1.4, 1.4], fr: frTrk, d: drawTrac },
  bager: { b: [-2.1, 6.2, -1.55, 1.55], fr: frTrk, d: drawBager },
  fire: { b: [-3.7, 3.7, -1.4, 1.4], lamps: true, d: drawFire },
  police: { b: [-2.35, 2.35, -1.1, 1.1], lamps: true, d: drawPolice },
  kotlik: { b: [-3.5, 3.35, -1.25, 1.25], fr: frPot, d: drawKotlik },
  drone: { b: [-1.6, 1.6, -1.6, 1.6], air: true, fr: frRot, d: drawDrone },
  realdron: { b: [-1.95, 1.85, -1.75, 1.75], air: true, fr: frRot, d: drawRealdron },
  cmel: { b: [-3.75, 3.7, -4.6, 4.6], air: true, alt: 1.6, fr: frRot, d: drawCmel }
};
// per-type display scale on top of miniPs: people and riders are blown up most, vehicles a little
const MK = { dom: 1.6, fence: 1.6, divers: 1.6, scoot: 1.5, ars: 1.7, sokol: 1.7, horse: 1.4, trac: 1.2, bager: 1.1, fire: 1.1, police: 1.15, kotlik: 1.2, drone: 1.6, realdron: 1.5, cmel: 1.15 };
for (const k in MINI) {
  const M = MINI[k], [a, b, c, d] = M.b, p = M.air ? 1.1 : .8, q = M.k = MK[k] || 1;
  M.e = [a - p, b + p, c - p, d + p]; M.cn = [[a * q, c * q], [b * q, c * q], [a * q, d * q], [b * q, d * q]];
  M.r = (Math.max(-a, b) + Math.max(-c, d)) / 2 * .8 * q;
}
const MIMG = new Map(); let mBuilt = 0;
const MB = 1.12, mBucket = ps => Math.round(Math.log(ps) / Math.log(MB));
function miniImg(type, side, b, fr, ph, shadowOnly, nb) {
  const tail = ':' + fr + ':' + ph + (shadowOnly ? 's' : 'n' + nb) + '@' + dpr, key = type + side + b + tail;
  let c = MIMG.get(key); if (c) return c;
  if (mBuilt > 20) for (const d of [1, -1, 2, -2, 3, -3]) { const o = MIMG.get(type + side + (b + d) + tail); if (o) return o; } // over budget: borrow a nearby zoom
  mBuilt++; if (MIMG.size > 700) MIMG.clear();
  const M = MINI[type], ps = Math.pow(MB, b), k = ps * dpr, [x0, x1, y0, y1] = M.e, W = Math.ceil((x1 - x0) * k), H = Math.ceil((y1 - y0) * k);
  const body = mkC(W, H), bx = body.getContext('2d');
  bx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); bx.lineCap = 'round'; bx.lineJoin = 'round';
  M.d(bx, side, fr, ph, srand(hashS(type + side)));
  weather(bx, x0, y0, x1 - x0, y1 - y0, .045, .32, srand(hashS(type)));
  if (!shadowOnly) nightDim(bx, W, H, nb);
  c = mkC(W, H); const x = c.getContext('2d');
  if (shadowOnly) withShadow(x, body, Math.max(1.2, (M.air ? .55 : .3) * k), 0, 0, M.air ? 'rgba(10,12,8,.6)' : 'rgba(10,10,6,.42)', true);
  else if (M.air) x.drawImage(body, 0, 0);
  else withShadow(x, body, Math.max(1, .22 * k), 0, 0, 'rgba(10,9,6,.5)');
  c.ox = -x0 * ps; c.oy = -y0 * ps; c.cw = W / dpr; c.ch = H / dpr; c.ps = ps;
  MIMG.set(key, c); return c;
}
// rotated blit of a cached sprite centred on its origin; D/E/F = the frame's base transform (dpr + shake)
function blit(img, x, y, a, sc, D, E, F) {
  const cs = Math.cos(a) * sc * D, sn = Math.sin(a) * sc * D;
  ctx.setTransform(cs, sn, -sn, cs, E + D * x, F + D * y);
  ctx.drawImage(img, -img.ox, -img.oy, img.cw, img.ch);
}
// one soft car-shaped shadow per zoom bucket, blitted along SUN under every car
const CSH = new Map();
function carShadow(b) {
  const key = b + '@' + dpr; let c = CSH.get(key); if (c) return c;
  const ps = Math.pow(MB, b), k = ps * dpr, x0 = -3.2, y0 = -2, W = Math.ceil(6.4 * k), H = Math.ceil(4 * k);
  const body = mkC(W, H), bx = body.getContext('2d'); bx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); rrf(bx, -2.2, -.93, 4.4, 1.86, .5, '#000');
  c = mkC(W, H); withShadow(c.getContext('2d'), body, Math.max(1, .3 * k), 0, 0, 'rgba(10,10,6,.4)', true);
  c.ox = -x0 * ps; c.oy = -y0 * ps; c.cw = W / dpr; c.ch = H / dpr; c.ps = ps; CSH.set(key, c); return c;
}
// parked cars: same scale as the miniatures so a police car and a parked car match
const CARC = new Map(); let cBuilt = 0;
function carImg(col, st, ev, b, brake) {
  const tail = col + st + (ev ? 'e' : '') + (brake ? 'b' : '') + '@' + dpr, key = b + tail;
  let c = CARC.get(key); if (c) return c;
  if (cBuilt > 24) for (const d of [1, -1, 2, -2]) { const o = CARC.get((b + d) + tail); if (o) return o; }
  cBuilt++; if (CARC.size > 500) CARC.clear();
  const ps = Math.pow(MB, b), k = ps * dpr, x0 = -3, x1 = 3, y0 = -1.8, y1 = 1.8, W = Math.ceil((x1 - x0) * k), H = Math.ceil((y1 - y0) * k);
  const body = mkC(W, H), bx = body.getContext('2d'); bx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); bx.lineJoin = 'round';
  carTop(bx, { col, st, ev, brake, rnd: srand(hashS(tail)) });
  weather(bx, x0, y0, x1 - x0, y1 - y0, .04, st ? .2 : .3, srand(hashS(col)));
  c = mkC(W, H); const x = c.getContext('2d');
  if (st === 2) { x.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); const g = x.createRadialGradient(0, 0, .5, 0, 0, 2.9); g.addColorStop(0, 'rgba(18,16,13,.5)'); g.addColorStop(1, 'rgba(18,16,13,0)'); x.fillStyle = g; x.fillRect(x0, y0, x1 - x0, y1 - y0); x.setTransform(1, 0, 0, 1, 0, 0); }
  withShadow(x, body, Math.max(1, .2 * k), 0, 0, 'rgba(8,8,6,.5)');
  c.ox = -x0 * ps; c.oy = -y0 * ps; c.cw = W / dpr; c.ch = H / dpr; c.ps = ps;
  CARC.set(key, c); return c;
}
function halo(c, text, x, y, fill, stroke, lw) {
  c.lineWidth = lw || 4; c.strokeStyle = stroke || 'rgba(245,240,222,.9)'; c.lineJoin = 'round'; c.strokeText(text, x, y);
  c.fillStyle = fill; c.fillText(text, x, y);
}

// ---------------- camera ----------------
const minS = () => Math.min(vw / G.W, vh / G.H);
function clampCam() {
  cam.s = Math.max(minS(), Math.min(3, cam.s));
  const hw = vw / 2 / cam.s, hh = vh / 2 / cam.s;
  cam.x = G.W < 2 * hw ? G.W / 2 : Math.max(hw, Math.min(G.W - hw, cam.x));
  cam.y = G.H < 2 * hh ? G.H / 2 : Math.max(hh, Math.min(G.H - hh, cam.y));
}
function zoomAt(sx, sy, f) {
  const wx = WX(sx), wy = WY(sy);
  cam.s *= f; clampCam();
  cam.x = wx - (sx - vw / 2) / cam.s; cam.y = wy - (sy - vh / 2) / cam.s; clampCam();
}
function centerOn(x, y, s) { cam.x = x; cam.y = y; if (s) cam.s = s; clampCam(); }
G.uiView = { cam, centerOn, toWorld: (sx, sy) => [WX(sx), WY(sy)], toScreen: (x, y) => [X(x), Y(y)] }; // test/debug hook

// ---------------- kino režim (cinematic mode) ----------------
const acam = { pause: 0, next: 0, fly: null, hold: null, last: null, drift: { vx: 1, vy: 0 } };
const reducedMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
let cineXT = 0;
function setCine(on) {
  on = !!on; if (on === cine) return;
  cine = on; document.body.classList.toggle('cine', on); document.body.classList.remove('cidle');
  const bx = $('cineX'); clearTimeout(cineXT); bx.classList.remove('show');
  if (on) {
    sel = []; selB = null; selSector = null; targeting = null; box = null; gesture = null;
    if (placing) cancelPlacing();
    cv.classList.remove('target'); refreshSel(true);
    acam.pause = 0; acam.next = 0; acam.fly = null; acam.hold = null; acam.last = null;
  } else if (S && S.over && S.flags.overCine && !startVisible()) { S.flags.overCine = 0; gameOver(); }
}
function showCineX(ms) {
  if (!cine) return;
  const bx = $('cineX'); bx.classList.add('show'); document.body.classList.remove('cidle');
  clearTimeout(cineXT); cineXT = setTimeout(() => { bx.classList.remove('show'); if (cine) document.body.classList.add('cidle'); }, ms);
}
// any manual pan/zoom pauses the auto camera for 10 s
function camPause() { if (cine) { acam.pause = performance.now() + 10000; acam.fly = null; acam.hold = null; } }
G.cine = { set: setCine, get on() { return cine; }, acam, spot: () => cineSpot() }; // test/debug hook
// pick something worth watching: the biggest fight, a burning car, the train at a crossing, a sector being taken, a building under attack
function cineSpot() {
  const cands = [], last = acam.last;
  const add = (x, y, sc, s, k, follow, rate) => { if (last && Math.hypot(x - last.x, y - last.y) < 500) sc *= .45; cands.push({ x, y, sc: sc * (.8 + Math.random() * .4), s, k, follow, rate }); };
  const live = S.units.filter(u => u.hp > 0 && !u.dead);
  const near = (u, r, f) => live.filter(o => Math.abs(o.x - u.x) < r && Math.abs(o.y - u.y) < r && Math.hypot(o.x - u.x, o.y - u.y) < r && (!f || f(o)));
  // follow a group of units: its centroid while anyone of it is alive
  const track = grp => () => { const g = grp.filter(o => o.hp > 0 && !o.dead); return g.length ? [g.reduce((a, o) => a + o.x, 0) / g.length, g.reduce((a, o) => a + o.y, 0) / g.length] : null; };
  let bf = null;
  for (const u of live) {
    const g = near(u, 260), foe = g.filter(o => o.side !== u.side).length;
    if (foe >= 2 && g.length - foe >= 2 && (!bf || g.length > bf.g.length)) bf = { g };
  }
  if (bf) { const f = track(bf.g), c = f(); add(c[0], c[1], 4 + bf.g.length * 1.2, .6 + Math.min(.1, bf.g.length * .005), 'fight', f, .6); }
  // an army on the march
  let bm = null;
  for (const u of live) {
    if (!u.path || isAir(u)) continue;
    const g = near(u, 300, o => o.side === u.side && !!o.path && !isAir(o));
    if (g.length >= 4 && (!bm || g.length > bm.length)) bm = g;
  }
  if (bm) { const f = track(bm), c = f(); add(c[0], c[1], 2.5 + bm.length * .4, .5, 'march', f, .8); }
  let bc = null;
  for (const c of S.cars) if (c.st === 1) { let n = 0; for (const o of S.cars) if (o.st === 1 && Math.hypot(o.x - c.x, o.y - c.y) < 300) n++; if (!bc || n > bc.n) bc = { x: c.x, y: c.y, n }; }
  if (bc) add(bc.x, bc.y, 7 + 2 * bc.n, .66, 'fire');
  if (S.train) for (const [x, y] of mainX) if (G.crossingWarn(x, y)) {
    let n = 0; for (const u of live) if (!isAir(u) && Math.hypot(u.x - x, u.y - y) < 250) n++;
    add(x, y, 10 + 3 * n, .42, 'train', () => { const b = S.train && G.trainBody(); return b && b.length ? b[0] : null; }, 2); break;
  }
  for (const z of S.sectors) {
    let r = 0, m = 0;
    for (const u of live) if (u.type !== 'ars' && !isAir(u) && Math.hypot(u.x - z.x, u.y - z.y) < z.r) { if (u.side === 'R') r++; else m++; }
    const att = z.owner === 'R' ? m : z.owner === 'M' ? r : Math.max(r, m);
    if ((r && m) || (att >= 2 && Math.abs(z.prog) < 100)) add(z.x, z.y, 5 + (r + m) * .8 + (z.hq ? 4 : 0), .5, 'sector');
  }
  for (const b of blist()) {
    if (!(b.hp > 0)) continue;
    let n = 0; for (const u of live) if (u.side !== b.side && Math.hypot(u.x - b.x, u.y - b.y) < 180) n++;
    if (n >= 3) add(b.x, b.y, 4 + n, .64, 'building');
  }
  if (!cands.length) { const z = S.sectors[(Math.random() * S.sectors.length) | 0]; add(z.x, z.y, 1, .38, 'idle'); }
  cands.sort((a, b) => b.sc - a.sc);
  return cands[0];
}
const ease = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
function cineCam(rdt) {
  if (!cine || !S || startVisible() || now < acam.pause) return;
  const rm = reducedMotion();
  if (!acam.fly && now >= acam.next) {
    const t = cineSpot(); acam.last = t;
    const d = Math.hypot(t.x - cam.x, t.y - cam.y);
    const dur = (rm ? 4500 : 2400) + Math.min(rm ? 2500 : 1600, d * (rm ? .8 : .45));
    acam.fly = { x0: cam.x, y0: cam.y, s0: cam.s, s1: t.s, t0: now, dur, dip: Math.min(rm ? .2 : .6, Math.max(0, Math.log(Math.max(1, d) / 1500))), tgt: t };
    acam.next = now + (rm ? 10000 : 7000) + Math.random() * 2000;
    const a = Math.random() * 6.2832; acam.drift = { vx: Math.cos(a), vy: Math.sin(a) };
  }
  const f = acam.fly;
  if (f) {
    const p = Math.min(1, (now - f.t0) / f.dur), e = ease(p);
    let tx = f.tgt.x, ty = f.tgt.y;
    if (f.tgt.follow) { const q = f.tgt.follow(); if (q) { tx = q[0]; ty = q[1]; } }
    cam.x = f.x0 + (tx - f.x0) * e; cam.y = f.y0 + (ty - f.y0) * e;
    cam.s = Math.exp(Math.log(f.s0) + (Math.log(f.s1) - Math.log(f.s0)) * e - f.dip * Math.sin(Math.PI * p));
    clampCam();
    if (p >= 1) { acam.fly = null; acam.hold = f.tgt; }
    return;
  }
  const h = acam.hold, q = h && h.follow ? h.follow() : null;
  if (q) { const k = 1 - Math.exp(-rdt * (h.rate || 1) * (rm ? .5 : 1)); cam.x += (q[0] - cam.x) * k; cam.y += (q[1] - cam.y) * k; }
  else { const v = (rm ? 3 : 9) / cam.s; cam.x += acam.drift.vx * v * rdt; cam.y += acam.drift.vy * v * rdt; cam.s *= 1 + (rm ? .002 : .006) * rdt; }
  clampCam();
}

// ---------------- static layer cache ----------------
const stc = document.createElement('canvas'), sctx = stc.getContext('2d');
let staticKey = '', terr = null, terrVer = 0;
function resize() {
  const r = stage.getBoundingClientRect();
  vw = Math.max(1, r.width); vh = Math.max(1, r.height); dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(vw * dpr); cv.height = Math.round(vh * dpr);
  stc.width = cv.width; stc.height = cv.height; staticKey = ''; clampCam();
}
const ro = new ResizeObserver(resize); ro.observe(stage);

function buildTerr() {
  if (!S) return;
  const TS = 40, tw = Math.ceil(G.W / TS), th = Math.ceil(G.H / TS);
  if (!terr) { terr = document.createElement('canvas'); terr.width = tw; terr.height = th; }
  const tctx = terr.getContext('2d'), img = tctx.createImageData(tw, th), d = img.data;
  const secs = S.sectors.map(s => [s.x, s.y, s.owner]);
  for (let py = 0; py < th; py++) for (let px = 0; px < tw; px++) {
    const x = px * TS + TS / 2, y = py * TS + TS / 2; let bd = 1e18, bo = null;
    for (const [sx, sy, o] of secs) { const dd = (x - sx) ** 2 + (y - sy) ** 2; if (dd < bd) { bd = dd; bo = o; } }
    const dd = Math.sqrt(bd); if (!bo || dd > 1600) continue;
    const i = (py * tw + px) * 4, c = RGB[bo];
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = Math.round(255 * Math.min(1, (1600 - dd) / 350));
  }
  tctx.putImageData(img, 0, 0); terrVer++;
}

const PL = (MAP.places || []).map(([n, k, x, y]) => ({ n, k, x, y }));
function drawLabels(c) {
  const s = cam.s; c.textAlign = 'center'; c.textBaseline = 'middle';
  // keep-out boxes: sector pins + sector names (drawn later, dynamically)
  const busy = [];
  if (S) for (const sc of S.sectors) {
    const x = X(sc.x), y = Y(sc.y), hw = sc.name.length * 3.6 + 8;
    busy.push([x - hw, y - 34, x + hw, y + (s > .3 ? 40 : 24)]);
  }
  const hit = (x0, y0, x1, y1) => busy.some(b => x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]);
  for (const p of PL) {
    let font, col, show = false, size = 14, offs = [0];
    if (p.k === 'village') { show = true; size = s < .2 ? 21 : 28; font = `700 ${size}px "Barlow Condensed", sans-serif`; col = p.n === 'Rovinka' ? DARK.R : p.n === 'Miloslavov' ? DARK.M : '#3a372c'; offs = [-46, -64, 52, -86, 72]; }
    else if (p.k === 'hamlet' || p.k === 'neighbourhood' || p.k === 'quarter' || p.k === 'suburb') { show = s > .18; font = '600 14px "Barlow Condensed", sans-serif'; col = '#3f3b2e'; offs = [0, -18, 18]; }
    else if (p.k === 'locality') { show = s > .5; size = 13; font = 'italic 500 13px Barlow, sans-serif'; col = '#6d674f'; }
    if (!show) continue;
    const x = X(p.x); if (x < -150 || x > vw + 150) continue;
    c.font = font; const hw = c.measureText(p.n).width / 2 + 3, hh = size / 2 + 2;
    let y = null;
    for (const dy of offs) { const yy = Y(p.y) + dy; if (!hit(x - hw, yy - hh, x + hw, yy + hh)) { y = yy; break; } }
    if (y === null || y < -30 || y > vh + 30) continue;
    busy.push([x - hw, y - hh, x + hw, y + hh]);
    halo(c, p.n, x, y, col);
  }
}
function renderStatic() {
  const key = cam.x.toFixed(2) + ',' + cam.y.toFixed(2) + ',' + cam.s.toFixed(5) + ',' + vw + ',' + vh + ',' + terrVer;
  if (key === staticKey) return; staticKey = key;
  const c = sctx, s = cam.s;
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#2b2e25'; c.fillRect(0, 0, stc.width, stc.height);
  const view = { x0: WX(0), y0: WY(0), x1: WX(vw), y1: WY(vh) };
  if (s <= .42) {
    const x0 = Math.max(0, view.x0), y0 = Math.max(0, view.y0), x1 = Math.min(G.W, view.x1), y1 = Math.min(G.H, view.y1);
    if (x1 > x0 && y1 > y0) {
      c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.drawImage(G.bitmap, x0 * G.BS, y0 * G.BS, (x1 - x0) * G.BS, (y1 - y0) * G.BS, X(x0) * dpr, Y(y0) * dpr, (x1 - x0) * s * dpr, (y1 - y0) * s * dpr);
    }
  } else {
    c.save(); c.beginPath(); c.rect(X(0) * dpr, Y(0) * dpr, G.W * s * dpr, G.H * s * dpr); c.clip();
    c.setTransform(dpr * s, 0, 0, dpr * s, dpr * (vw / 2 - cam.x * s), dpr * (vh / 2 - cam.y * s));
    G.drawStatic(c, view, s, true); c.restore();
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  // territory tint: full on the operations overview, faded out close up (sector flags and rings carry ownership
  // there, and a colour wash over the houses kills the aerial-photo look)
  const ta = .2 * (1 - Math.min(1, Math.max(0, (s - .12) / .5)));
  if (terr && S && ta > .01) { c.globalAlpha = ta; c.imageSmoothingEnabled = true; c.drawImage(terr, X(0), Y(0), G.W * s, G.H * s); c.globalAlpha = 1; }
  drawLabels(c);
}

// ---------------- dynamic layers ----------------
let mainX = [];
function computeVis() {
  const me = player();
  for (const u of S.units) u._v = S.watch || u.side === me || G.visibleTo(me, u);
}
function drawCars() {
  const s = cam.s, t0 = G.profUI ? performance.now() : 0;
  drawCars0(s);
  if (t0) G.profUI.cars = performance.now() - t0;
}
function drawCars0(s) {
  if (s < .7) { // far out: muted specks
    for (const c of S.cars) {
      const x = X(c.x), y = Y(c.y); if (x < -4 || x > vw + 4 || y < -4 || y > vh + 4) continue;
      ctx.fillStyle = 'rgba(12,12,10,.35)'; ctx.fillRect(x - 1.5, y - 1, 3.5, 3.5);
      ctx.fillStyle = c.st === 2 ? '#191714' : c.st === 1 ? '#3a2618' : c.col; ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    return;
  }
  const ps = miniPs(s), b = mBucket(ps), M0 = ctx.getTransform(), D = M0.a, E = M0.e, F = M0.f, m = 3.2 * ps + 4;
  cBuilt = 0; const sh = carShadow(b), sd = .45 * ps;
  for (const c of S.cars) {
    const x = X(c.x), y = Y(c.y); if (x < -m || x > vw + m || y < -m || y > vh + m) continue;
    if (c.st !== 2) blit(sh, x + sd * SUN[0], y + sd * SUN[1], c.a, ps / sh.ps, D, E, F);
    const img = carImg(c.col, c.st, c.ev, b);
    blit(img, x, y, c.a, ps / img.ps, D, E, F);
  }
  ctx.setTransform(M0);
}
function drawFireGlow(nf) {
  ctx.globalCompositeOperation = 'lighter';
  for (const c of S.cars) {
    if (c.st !== 1) continue;
    const x = X(c.x), y = Y(c.y); const r = 22 + 14 * cam.s + 30 * nf;
    if (x < -r || x > vw + r || y < -r || y > vh + r) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,140,40,${.28 + .3 * nf})`); g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.globalCompositeOperation = 'source-over';
}
function drawFlames() {
  const t = now / 1000, k = Math.max(1, cam.s * 1.3);
  for (const c of S.cars) {
    if (c.st !== 1) continue;
    const x = X(c.x), y = Y(c.y); if (x < -30 || x > vw + 30 || y < -30 || y > vh + 30) continue;
    const cols = ['#ff6a1a', '#ffb02e', '#ffe27a'];
    for (let i = 0; i < 3; i++) {
      const h = (7 - i * 1.8 + 2.2 * Math.sin(t * 13 + i * 2 + c.x)) * k, w = (4.2 - i * 1.1) * k, ox = Math.sin(t * 9 + i + c.y) * k;
      ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.moveTo(x - w + ox * .3, y + 1.5); ctx.quadraticCurveTo(x - w * .6, y - h * .5, x + ox, y - h);
      ctx.quadraticCurveTo(x + w * .6, y - h * .5, x + w + ox * .3, y + 1.5); ctx.closePath(); ctx.fill();
    }
  }
}
// ---------------- buildings ----------------
const BSHORT = { barik: 'Vozíky zablokujú cestu.', posed: 'Vidno z neho ďaleko.', chatka: 'Predsunutá základňa, lieči.', vajco: 'Veža, čo strieľa vajcia.',
  delo: 'Striekne aj na drony.', pasca: 'Skrytá pasca s delobuchmi.', kamera: 'Odhalí skrytých.' };
const BSIZE = { posed: 30, chatka: 24, vajco: 26, delo: 22, pasca: 14, kamera: 22, barik: 10 };
const BT = () => G.BT || {};
function n0(wpx) { return Math.max(3, Math.min(9, Math.round(wpx / 15))); }
const blist = () => (S && S.buildings) || [];
const MUD = 'rgba(56,44,28,.55)';
function line2(c, x0, y0, x1, y1) { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
function poly(c, pts, fill, stroke, lw) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || .6; c.stroke(); } }
function grass(c, xs, y) { for (const x of xs) poly(c, [x - .9, y, x - .3, y - 1.6, x, y - .3, x + .5, y - 1.9, x + .7, y - .2, x + 1.1, y - 1.2, x + 1.2, y], '#4f5836'); }
// shopping cart (galvanised, dirty, rust spots), side view; origin = ground
function cart(c, cx, w, lw) {
  const h = w * .72;
  ell(c, cx + w * .06, -w * .03, w * .5, w * .09, 0, 'rgba(26,22,14,.3)');
  poly(c, [cx - w * .46, -h, cx + w * .48, -h, cx + w * .34, -h * .38, cx - w * .34, -h * .38], 'rgba(140,148,152,.24)', '#6a7176', lw);
  c.strokeStyle = '#646b70'; c.lineWidth = lw * .7;
  for (const k of [-.16, .14]) line2(c, cx + w * k, -h, cx + w * k * .75, -h * .38);
  line2(c, cx - w * .4, -h * .69, cx + w * .41, -h * .69);
  ell(c, cx + w * .22, -h * .46, w * .07, w * .035, 0, 'rgba(126,66,30,.7)'); ell(c, cx - w * .3, -h * .92, w * .05, w * .03, 0, 'rgba(126,66,30,.6)');
  c.strokeStyle = '#2b2e30'; c.lineWidth = lw; line2(c, cx - w * .46, -h, cx - w * .62, -h * 1.22);
  c.strokeStyle = '#646b70'; line2(c, cx - w * .3, -h * .38, cx - w * .28, -w * .1); line2(c, cx + w * .3, -h * .38, cx + w * .28, -w * .1);
  c.fillStyle = '#222527';
  for (const k of [-.28, .28]) { c.beginPath(); c.arc(cx + w * k, -w * .08, Math.max(.9, w * .085), 0, 6.2832); c.fill(); }
}
// building sprites in design units (~24 tall), origin = ground point; weathered wood, rust, mud
function bSprite(c, type, side, t) {
  const col = SIDE[side] || NEU, P = cpal(side), paint = mixH(P.mid, '#58564c', .3);
  c.lineCap = 'round'; c.lineJoin = 'round';
  switch (type) {
    case 'posed': {
      ell(c, 0, .8, 10.5, 2.2, 0, MUD);
      c.strokeStyle = '#3a3025'; c.lineWidth = 1.5; line2(c, -4, -1.5, -2, -14); line2(c, 8, -1.5, 6, -14);
      c.strokeStyle = '#54453a'; c.lineWidth = .9; line2(c, -2.6, -6, 6.6, -6);
      c.strokeStyle = '#6a5944'; c.lineWidth = 1.9; line2(c, -8, 1, -5.5, -12); line2(c, 4, 1, 1.5, -12);
      c.strokeStyle = 'rgba(225,210,180,.2)'; c.lineWidth = .5; line2(c, -8.6, .8, -6.1, -12); line2(c, 3.4, .8, .9, -12);
      c.strokeStyle = '#594937'; c.lineWidth = 1; line2(c, -7.2, -2.5, 2.8, -9); line2(c, 3.2, -2.5, -6.6, -9);
      poly(c, [-6.5, -12, 2.5, -12, 6.5, -14.2, -2.5, -14.2], '#655441', '#2d241b', .6);
      poly(c, [2.5, -21, 6.5, -23.2, 6.5, -14.2, 2.5, -12], '#4f4337', '#282018', .5);
      poly(c, [-6.5, -21, 2.5, -21, 2.5, -12, -6.5, -12], '#766754', '#282018', .6);
      c.strokeStyle = 'rgba(26,20,12,.45)'; c.lineWidth = .35;
      for (let y = -13.6; y > -21; y -= 1.5) line2(c, -6.5, y, 2.5, y);
      for (let i = 1; i < 4; i++) { const q = i / 4; line2(c, 2.5 + 4 * q, -12 - 2.2 * q, 2.5 + 4 * q, -21 - 2.2 * q); }
      c.fillStyle = 'rgba(22,17,10,.3)'; c.fillRect(-4.2, -16.2, .7, 3.6); c.fillRect(-.6, -16.2, .5, 2.4);
      c.fillStyle = 'rgba(66,84,46,.4)'; c.fillRect(-6.5, -13.2, 9, 1.2);
      c.fillStyle = '#100c08'; c.fillRect(-4.8, -19, 5.6, 2.8);
      c.fillStyle = 'rgba(160,170,170,.2)'; c.fillRect(-4.8, -19, 5.6, .45);
      poly(c, [-7.6, -20.6, 3.2, -20.6, 7.4, -23, -3.4, -23], paint, '#16120d', .7);
      c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = .35; for (let i = 1; i < 8; i++) { const q = i / 8; line2(c, -7.6 + 10.8 * q, -20.6, -3.4 + 10.8 * q, -23); }
      ell(c, -5.2, -20.9, 1.5, .32, 0, 'rgba(124,64,30,.65)'); ell(c, 1.6, -21, 1.1, .3, 0, 'rgba(124,64,30,.6)'); ell(c, 4.6, -22.3, .9, .35, 0, 'rgba(124,64,30,.6)');
      c.fillStyle = 'rgba(124,64,30,.4)'; c.fillRect(-6.8, -20.6, .5, 1.6); c.fillRect(-1.2, -20.6, .4, 1.1);
      c.strokeStyle = '#7e6a4f'; c.lineWidth = .9; line2(c, -2.2, 2, -3.3, -12); line2(c, .8, 2, -.3, -12);
      c.lineWidth = .7; for (let y = 0; y > -12; y -= 2.6) line2(c, -2.2 - (y / -12) * 1.1, y, .8 - (y / -12) * 1.1, y);
      grass(c, [-9, -6.8, 3.2, 5, 8.6], 1.6);
      break;
    }
    case 'chatka': {
      ell(c, 1, .5, 13, 2.3, 0, MUD);
      poly(c, [5, -11, 10.5, -13.2, 10.5, -2.2, 5, 0], '#4f3f2d', '#241b12', .5);
      c.strokeStyle = 'rgba(22,16,9,.5)'; c.lineWidth = .4; for (let i = 1; i < 5; i++) { const q = i / 5; line2(c, 5 + 5.5 * q, -11 - 2.2 * q, 5 + 5.5 * q, -2.2 * q); }
      poly(c, [-9, -11, 5, -11, 5, 0, -9, 0], '#7a6045', '#241b12', .6);
      c.strokeStyle = 'rgba(28,18,9,.6)'; c.lineWidth = .45; for (let x = -6.7; x < 5; x += 2.3) line2(c, x, -10.6, x, -.3);
      c.fillStyle = 'rgba(255,240,210,.07)'; for (let x = -8.6; x < 5; x += 2.3) c.fillRect(x, -10.8, .5, 10.6);
      { const g = c.createLinearGradient(0, -3.2, 0, 0); g.addColorStop(0, 'rgba(46,56,28,0)'); g.addColorStop(1, 'rgba(46,56,28,.6)'); c.fillStyle = g; c.fillRect(-9, -3.2, 19.5, 3.2); }
      poly(c, [-2, -18, 3.5, -20.2, 12, -13.4, 6.5, -11], '#2a2723');
      c.strokeStyle = 'rgba(255,255,255,.07)'; c.lineWidth = .3; for (let i = 1; i < 5; i++) { const q = i / 5; line2(c, -2 + 8.5 * q, -18 + 7 * q, 3.5 + 8.5 * q, -20.2 + 6.8 * q); }
      poly(c, [-10.6, -11, -2, -18, 6.5, -11], paint, '#14100b', .7);
      c.strokeStyle = 'rgba(0,0,0,.24)'; c.lineWidth = .35; for (let x = -8.4; x < 5.5; x += 1.6) line2(c, x, -11.2, x, -11 - (x < -2 ? (x + 10.6) / 8.6 * 7 : (6.5 - x) / 8.5 * 7) + .5);
      ell(c, -4.4, -12.4, .8, .35, 0, 'rgba(220,215,200,.35)'); ell(c, 1.6, -13, .6, .3, 0, 'rgba(220,215,200,.3)');
      c.fillStyle = '#30241a'; c.fillRect(-1.6, -7.6, 4.2, 7.6);
      c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = .3; line2(c, -.2, -7.4, -.2, -.2); line2(c, 1.2, -7.4, 1.2, -.2); line2(c, -1.4, -1.2, 2.4, -6.6);
      c.fillStyle = '#6a4428'; c.fillRect(-1.6, -6.4, .7, .45); c.fillRect(-1.6, -1.8, .7, .45);
      c.fillStyle = '#a08b50'; c.fillRect(1.9, -4.4, .6, .7);
      c.fillStyle = '#626c68'; c.fillRect(-7.8, -8.2, 3.6, 3.2); c.fillStyle = 'rgba(28,24,18,.35)'; c.fillRect(-7.8, -6.2, 3.6, 1.2);
      c.strokeStyle = '#3a2a19'; c.lineWidth = .5; line2(c, -6, -8.2, -6, -5); line2(c, -7.8, -6.6, -4.2, -6.6); c.strokeRect(-7.8, -8.2, 3.6, 3.2);
      rrf(c, 6.3, -4.6, 2.6, 4.6, .6, '#2c4552'); c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(6.7, -4.3, .5, 4);
      c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = .3; line2(c, 6.3, -3.2, 8.9, -3.2); line2(c, 6.3, -1.2, 8.9, -1.2);
      c.strokeStyle = '#38302a'; c.lineWidth = .8; line2(c, -2, -18, -2, -25.5);
      const wv = Math.sin((t || 0) / 300) * .6;
      poly(c, [-2, -25.5, 1.3, -24.9 + wv * .5, 4.4, -24.2 + wv, 1.1, -23.2 + wv * .5, -2, -22.4], col, P.rim, .4);
      poly(c, [1.3, -24.9 + wv * .5, 4.4, -24.2 + wv, 1.1, -23.2 + wv * .5], 'rgba(0,0,0,.2)');
      grass(c, [-10.5, -8, 9.8, 11.4], 1);
      break;
    }
    case 'vajco': {
      ell(c, -1, .8, 13, 2.2, 0, MUD);
      poly(c, [-12.5, -4.5, -5.5, -4.5, -6.5, 0, -11.5, 0], '#857558', '#463b28', .5);
      c.fillStyle = 'rgba(40,30,15,.3)'; c.fillRect(-11.8, -2, 5.4, 2);
      for (const [ex, ey] of [[-11, -5], [-9, -5.6], [-7, -5]]) { ell(c, ex, ey, 1.1, 1.45, 0, '#e3ddcc'); c.strokeStyle = '#8a816b'; c.lineWidth = .35; c.stroke(); }
      c.strokeStyle = '#66543f'; c.lineWidth = 1.9; line2(c, -5, 1, -2.5, -12); line2(c, 8, 1, 5.5, -12);
      c.strokeStyle = '#544433'; c.lineWidth = 1; line2(c, -4.2, -3, 7, -9); line2(c, 7.2, -3, -3.6, -9);
      c.strokeStyle = '#b3a37e'; c.lineWidth = .55; for (const [x, y] of [[1.4, -6], [-3.4, -9.6], [6.4, -9.6]]) { c.beginPath(); c.arc(x, y, .55, 0, 6.2832); c.stroke(); }
      c.strokeStyle = '#857152'; c.lineWidth = 1.6; line2(c, -3.5, -12, 6.5, -12);
      c.strokeStyle = '#38302a'; c.lineWidth = .6; line2(c, 6.4, -12, 7, -18);
      poly(c, [7, -18, 10.6, -16.9, 6.8, -15.8], col, P.rim, .35);
      c.strokeStyle = '#563e27'; c.lineWidth = 1.5; line2(c, -4, -9, 10, -22);
      rrf(c, -6.4, -10.8, 3.6, 3.6, .5, '#47453f'); c.fillStyle = 'rgba(124,64,30,.6)'; c.fillRect(-6.4, -10.8, 3.6, .7);
      ell(c, 1.5, -12, 1.5, 1.5, 0, P.mid); c.strokeStyle = P.rim; c.lineWidth = .4; c.stroke(); ell(c, 1.5, -12, .5, .5, 0, '#262626');
      c.strokeStyle = '#563e27'; c.lineWidth = 1; c.beginPath(); c.arc(10.4, -22.8, 1.9, .2, 3.3); c.stroke();
      ell(c, 10.6, -24.3, 1.35, 1.75, .3, '#e3ddcc'); c.strokeStyle = '#8a816b'; c.lineWidth = .35; c.stroke();
      grass(c, [-13, 3.8, 9], 1.4);
      break;
    }
    case 'delo': {
      ell(c, 0, .6, 11, 2, 0, MUD);
      c.strokeStyle = '#47422f'; c.lineWidth = 1.9; c.beginPath(); c.moveTo(-3.5, -9.5); c.bezierCurveTo(-9, -8, -9, -1, -13.5, .8); c.stroke();
      c.strokeStyle = '#9e9680'; c.lineWidth = 1.2; c.stroke();
      c.strokeStyle = '#303438'; c.lineWidth = 1.4; line2(c, 0, -8, -7, 0); line2(c, 0, -8, 7, 0); line2(c, 0, -8, 1.2, 1.8);
      c.strokeStyle = 'rgba(200,205,210,.22)'; c.lineWidth = .4; line2(c, -.3, -8, -7.3, 0);
      for (const [x, y] of [[-8.5, -.6], [-5.6, -.5], [5.6, -.5], [8.5, -.6], [-7, -2.2], [7, -2.2]]) { ell(c, x, y, 1.6, .95, 0, '#7d7354'); c.strokeStyle = 'rgba(40,32,18,.6)'; c.lineWidth = .3; c.stroke(); ell(c, x - .3, y - .3, .9, .35, 0, 'rgba(255,250,230,.1)'); }
      c.save(); c.translate(0, -9.5); c.rotate(-.32);
      { const g = c.createLinearGradient(0, -2.6, 0, 2.6); g.addColorStop(0, '#b0443a'); g.addColorStop(.4, '#8c271b'); g.addColorStop(1, '#53140d');
        rr(c, -5, -2.6, 15, 5.2, 2); c.fillStyle = g; c.fill(); c.strokeStyle = '#370c07'; c.lineWidth = .6; c.stroke(); }
      for (const [x, y, r] of [[-2.5, -1.4, .5], [1.5, 1.2, .4], [5.2, -1.6, .35], [7.4, .9, .45]]) ell(c, x, y, r * 1.4, r, 0, 'rgba(160,160,150,.5)');
      ell(c, 3, 1.8, 1.6, .5, 0, 'rgba(106,54,24,.6)');
      c.fillStyle = '#93763a'; c.fillRect(10, -1.6, 3.2, 3.2); c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(10, -1.6, 3.2, .7);
      ell(c, 14.2, 0, .9, .9, 0, '#7fb1cf');
      c.restore();
      ell(c, 0, -8.5, 1.6, 1.6, 0, '#272a2d');
      c.fillStyle = paint; c.fillRect(-2.5, -1.4, 5, 1.4); c.strokeStyle = P.rim; c.lineWidth = .3; c.strokeRect(-2.5, -1.4, 5, 1.4);
      break;
    }
    case 'pasca': {
      ell(c, 0, -.2, 7.5, 2, 0, 'rgba(60,47,30,.75)');
      for (const [x, y, r, cl] of [[-5.6, -.6, .9, '#6e4420'], [4.8, -.2, 1, '#7c5226'], [-3, .5, .8, '#56391c'], [5.8, .6, .7, '#8e5f2a']]) ell(c, x, y, r * 1.5, r * .6, .4, cl);
      for (const [x, y, h] of [[-4.4, -9, 9], [-1.3, -10.5, 10.5], [1.8, -8.6, 8.6]]) {
        const g = c.createLinearGradient(x, 0, x + 2.8, 0); g.addColorStop(0, '#7e1c14'); g.addColorStop(.35, '#a8352a'); g.addColorStop(1, '#520f0a');
        c.fillStyle = g; c.fillRect(x, y, 2.8, h);
        c.fillStyle = '#ad9049'; c.fillRect(x, y + h * .35, 2.8, .7);
        c.fillStyle = '#c99a88'; c.fillRect(x, y, 2.8, .9);
        c.fillStyle = 'rgba(40,28,16,.5)'; c.fillRect(x, y + h - 2.2, 2.8, 2.2);
      }
      c.strokeStyle = 'rgba(210,200,170,.7)'; c.lineWidth = .3; line2(c, -6.5, -2.5, 7, -3.2);
      c.strokeStyle = '#2b2217'; c.lineWidth = .8; c.beginPath(); c.moveTo(0, -10.5); c.quadraticCurveTo(3, -12.5, .5, -14.5); c.stroke();
      if (((t || 0) / 180 | 0) % 2) { c.fillStyle = '#ffcf4a'; c.beginPath(); for (let i = 0; i < 8; i++) { const a = i * .785, r = i % 2 ? .6 : 1.7; c.lineTo(.5 + Math.cos(a) * r, -14.8 + Math.sin(a) * r); } c.closePath(); c.fill(); ell(c, .5, -14.8, .5, .5, 0, '#fff6dc'); }
      break;
    }
    case 'kamera': {
      ell(c, 0, .4, 5, 1.3, 0, MUD);
      poly(c, [-2.8, .6, 2.8, .6, 2.2, -1.2, -2.2, -1.2], '#86837b', '#46443e', .4);
      { const g = c.createLinearGradient(-1, 0, 1, 0); g.addColorStop(0, '#565b5f'); g.addColorStop(.4, '#9ea3a7'); g.addColorStop(1, '#474c4f'); c.fillStyle = g; c.fillRect(-.85, -21, 1.7, 21); }
      c.fillStyle = 'rgba(106,58,28,.45)'; c.fillRect(-.85, -2.4, 1.7, 1.3);
      rrf(c, -2.1, -11.6, 3.2, 4.2, .3, '#8f918c'); c.strokeStyle = '#505355'; c.lineWidth = .3; c.stroke();
      c.fillStyle = col; c.fillRect(-1.7, -10.9, 2.4, 1.1); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-2.1, -8.2, 3.2, .8);
      c.strokeStyle = '#1b1b1b'; c.lineWidth = .35; c.beginPath(); c.moveTo(.9, -11.4); c.quadraticCurveTo(2.6, -16, 3, -20.2); c.stroke();
      c.strokeStyle = '#595e61'; c.lineWidth = 1.1; line2(c, 0, -20.5, 3.4, -20.5);
      c.save(); c.translate(3.4, -21.5); c.rotate(.28);
      rr(c, -.6, -2.2, 9.4, 4.2, 1); c.fillStyle = '#cbc8bf'; c.fill(); c.strokeStyle = '#474b4d'; c.lineWidth = .5; c.stroke();
      c.fillStyle = 'rgba(58,48,34,.3)'; c.fillRect(-.4, .8, 9, 1.1);
      c.fillStyle = '#3f4346'; c.fillRect(-.9, -2.8, 10.4, 1);
      ell(c, 8.8, -.1, 1.3, 1.3, 0, '#111518'); ell(c, 8.5, -.5, .4, .3, 0, 'rgba(110,150,190,.45)');
      const on = ((t || 0) / 450 | 0) % 2;
      ell(c, 6.2, -1.1, .75, .75, 0, on ? '#ff3a22' : '#5a1410');
      c.restore();
      break;
    }
    case 'barik': {
      for (const cx of [-8, 0, 8]) cart(c, cx, 8, .8);
      break;
    }
  }
}
const bIcon = (type, side) => {
  const cnv = document.createElement('canvas'); cnv.width = 56; cnv.height = 56; cnv.className = 'bic';
  const x = cnv.getContext('2d'); x.scale(2, 2);
  ell(x, 14, 25, 11, 2.6, 0, hexA(SIDE[side] || NEU, .35)); x.strokeStyle = hexA(SIDE[side] || NEU, .8); x.lineWidth = .8; x.stroke();
  if (type === 'barik') { x.translate(14, 23); cart(x, -6.5, 10, 1); cart(x, 6.5, 10, 1); x.strokeStyle = SIDE[side] || NEU; x.lineWidth = 1.4; line2(x, -12, -4.5, 12, -4.5); }
  else { x.translate(14, 25.5); const k = type === 'pasca' ? 1.3 : type === 'delo' ? 1.05 : .96; x.scale(k, k); bSprite(x, type, side, 0); }
  return cnv;
};
// cached building sprite with a soft cast shadow sheared onto the ground (overcast: short and diffuse)
const BIMG = new Map(), BEXT = [-17, 34, -29, 14];
const BFR = { chatka: [6, f => f * 6.2832 / 6 * 300, t => ((t / 300 / 6.2832 * 6) | 0) % 6], pasca: [2, f => f * 180 + 1, t => ((t / 180) | 0) % 2], kamera: [2, f => f * 450 + 1, t => ((t / 450) | 0) % 2] };
function bImg(type, side, sc, t, nb) {
  const bk = Math.round(Math.log(sc) / Math.log(1.1)), q = Math.pow(1.1, bk), F = BFR[type], fr = F ? F[2](t) : 0;
  const key = type + side + bk + ':' + fr + ':' + nb + '@' + dpr;
  let c = BIMG.get(key); if (c) return c;
  if (BIMG.size > 400) BIMG.clear();
  const k = q * dpr, [x0, x1, y0, y1] = BEXT, W = Math.ceil((x1 - x0) * k), H = Math.ceil((y1 - y0) * k), ox = -x0 * k, oy = -y0 * k;
  const sp = mkC(W, H), sx = sp.getContext('2d'); sx.setTransform(k, 0, 0, k, ox, oy);
  bSprite(sx, type, side, F ? F[1](fr) : 0);
  weather(sx, x0, y0, x1 - x0, y1 - y0, .09, .3, srand(hashS(type)));
  nightDim(sx, W, H, nb);
  const sh = mkC(W, H), hx = sh.getContext('2d');
  const shx = SUN[0] * .62, shy = SUN[1] * .62; hx.setTransform(1, 0, -shx, -shy, shx * oy, (1 + shy) * oy); hx.drawImage(sp, 0, 0);
  c = mkC(W, H); const x = c.getContext('2d');
  withShadow(x, sh, Math.max(1.5, 1.6 * k), 0, 0, 'rgba(14,12,8,.42)', true);
  x.drawImage(sp, 0, 0);
  c.ox = -x0 * q; c.oy = -y0 * q; c.cw = W / dpr; c.ch = H / dpr; c.q = q;
  BIMG.set(key, c); return c;
}
function bScale(type) { const px = Math.max(type === 'pasca' ? 13 : type === 'kamera' ? 17 : 20, (BSIZE[type] || 20) * cam.s); return px / 24; }
function bRings(type) {
  const T = BT()[type] || {}, out = [];
  if (type === 'barik') out.push([T.block || 25, 'rgba(230,230,230,.9)']);
  else if (type === 'posed') { out.push([T.vis || 450, 'rgba(255,255,255,.7)']); if (T.detect) out.push([T.detect, 'rgba(150,215,255,.85)']); }
  else if (type === 'chatka') out.push([T.healR || 200, 'rgba(124,195,106,.9)']);
  else if (type === 'pasca') { out.push([typeof T.trap === 'number' ? T.trap : 35, 'rgba(255,120,60,.95)']); out.push([T.blast || 90, 'rgba(255,190,60,.75)']); }
  else if (type === 'kamera') out.push([T.detect || 300, 'rgba(150,215,255,.85)']);
  else if (T.rng) out.push([T.rng, 'rgba(255,210,63,.85)']);
  return out;
}
function drawRingsAt(x, y, type, tint) {
  for (const [r, col] of bRings(type)) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(6, r * cam.s), 0, 6.2832);
    if (tint) { ctx.fillStyle = tint; ctx.fill(); }
    ctx.globalAlpha = .42; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
  }
}
function drawB(b, ghost) {
  const T = BT()[b.type] || {}, x = X(b.x), y = Y(b.y), sc = bScale(b.type), me = player();
  const done = ghost || b.done !== false, prog = done ? 1 : Math.max(0, Math.min(1, b.prog || 0));
  const wpx = b.type === 'barik' ? Math.max(44, 2 * (T.block || 25) * cam.s) : 22 * sc;
  const hpx = b.type === 'barik' ? (wpx / n0(wpx)) * 1.12 * .9 : 24 * sc;
  if (x < -wpx - 20 || x > vw + wpx + 20 || y < -hpx - 30 || y > vh + 30 + hpx * .5) return;
  const own = b.side === me && !S.watch, sideCol = SIDE[b.side] || NEU;
  ctx.globalAlpha = ghost ? .62 : (b.type === 'pasca' && own ? .55 : 1);
  // ground: trampled mud + a thin painted plot line in the owner's colour
  const isBar = b.type === 'barik', ew = isBar ? wpx * .52 : wpx * .46, eh = isBar ? Math.max(2.5, wpx * .06) : Math.max(2.5, wpx * .12);
  ctx.fillStyle = 'rgba(38,30,18,.3)'; ctx.beginPath(); ctx.ellipse(x + 1.5, y + 1.5, ew * 1.1, eh * 1.35, 0, 0, 6.2832); ctx.fill();
  const na = 1 - .45 * G.night(); ctx.beginPath(); ctx.ellipse(x, y, ew, eh, 0, 0, 6.2832); ctx.fillStyle = hexA(sideCol, .14 * na); ctx.fill(); ctx.strokeStyle = hexA(sideCol, .5 * na); ctx.lineWidth = 1; ctx.stroke();
  ctx.save();
  if (!done) { ctx.beginPath(); ctx.rect(x - wpx, y - hpx * (.08 + .92 * prog) - 4, wpx * 2.4, hpx * (.08 + .92 * prog) + 10 + hpx * .4); ctx.clip(); }
  ctx.translate(x, y);
  if (isBar) {
    const n = n0(wpx), w = wpx / n, lw = Math.max(1, w * .075);
    ctx.rotate(b.a || 0);
    for (let i = 0; i < n; i++) { ctx.save(); ctx.translate(0, (i % 2) * -w * .12); cart(ctx, -wpx / 2 + w * (i + .5), w * 1.12, lw); ctx.restore(); }
    // tied together with string in the owner's colour
    ctx.strokeStyle = shade(sideCol, -.15); ctx.lineWidth = Math.max(1.2, w * .08); ctx.beginPath();
    for (let i = 0; i <= n; i++) { const xx = -wpx / 2 + w * i, yy = -w * .62 + (i % 2) * w * .1; if (i) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy); } ctx.stroke();
  } else { const im = bImg(b.type, b.side, sc, now + (b.id || 0) * 97, ghost ? 0 : nightB()), f = sc / im.q; ctx.drawImage(im, -im.ox * f, -im.oy * f, im.cw * f, im.ch * f); }
  ctx.restore();
  ctx.globalAlpha = 1;
  const top = y - hpx - 8;
  if (!done) { // timber scaffold + progress
    ctx.strokeStyle = 'rgba(150,120,80,.9)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(x - wpx * .55, y - hpx - 2, wpx * 1.1, hpx + 4);
    ctx.strokeStyle = 'rgba(190,170,130,.75)'; ctx.lineWidth = 1;
    for (let k = 0; k < 3; k++) { const yy = y - (hpx + 2) * (k + 1) / 3; line2(ctx, x - wpx * .55, yy, x + wpx * .55, yy); }
    line2(ctx, x - wpx * .55, y + 2, x + wpx * .55, y - hpx - 2);
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x - 15, y + 7, 30, 5);
    ctx.fillStyle = '#d6b04a'; ctx.fillRect(x - 14.5, y + 7.5, 29 * prog, 4);
  } else if (!ghost && T.hp && b.hp < T.hp) hpBar(x, top, 30, Math.max(0, b.hp / T.hp));
  if (!ghost && b === selB) brackets(x - wpx * .62, y - hpx - 5, wpx * 1.24, hpx + 10);
}
function bVisCalc(b) {
  const me = player();
  if (S.watch || b.side === me) return true;
  if (b.reveal > 0) return true;
  if (G.visibleB) { try { return !!G.visibleB(me, b); } catch (_) { } }
  const T = BT()[b.type] || {}, d = (o) => Math.hypot(o.x - b.x, o.y - b.y);
  if (T.trap) {
    for (const u of S.units) if (u.side === me && G.UT[u.type].detect && d(u) < G.UT[u.type].detect) return true;
    for (const o of blist()) if (o.side === me && o.done !== false && (BT()[o.type] || {}).detect && d(o) < BT()[o.type].detect) return true;
    return false;
  }
  try { if (G.BT && G.visibleTo(me, b)) return true; } catch (_) { }
  const nf = G.night();
  for (const u of S.units) if (u.side === me && d(u) < G.UT[u.type].vis * (1 - .3 * nf)) return true;
  for (const o of blist()) if (o.side === me && d(o) < ((BT()[o.type] || {}).vis || 200)) return true;
  for (const s of S.sectors) if (s.owner === me && d(s) < s.r + 150) return true;
  return false;
}
function drawBuildings() {
  const list = blist(); if (!list.length) return;
  for (const b of list) b._v = b.hp > 0 && bVisCalc(b);
  const sorted = list.filter(b => b._v).sort((a, b) => a.y - b.y);
  for (const b of sorted) drawB(b, false);
  if (selB && selB._v) drawRingsAt(X(selB.x), Y(selB.y), selB.type, null);
}
// thin military-style marker: four corner brackets around (x, y); half = half-size in px
function cornerMark(x, y, half, col, lw) {
  const k = Math.max(3, half * .42);
  ctx.strokeStyle = col; ctx.lineWidth = lw || 1.4; ctx.lineCap = 'butt'; ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const cx = x + sx * half, cy = y + sy * half;
    ctx.moveTo(cx - sx * k, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy - sy * k);
  }
  ctx.stroke();
}
function drawGhost() {
  if (!placing || !S) return;
  if (!canCommand()) { placing = null; cv.classList.remove('target'); return; }
  const wx = WX(placing.sx), wy = WY(placing.sy), me = S.player;
  let why = null; try { why = G.canPlace ? G.canPlace(me, placing.type, wx, wy) : 'Stavby nie sú dostupné'; } catch (e) { why = 'Sem nie'; }
  placing.why = why;
  const x = placing.sx, y = placing.sy;
  drawRingsAt(x, y, placing.type, why ? 'rgba(226,87,76,.10)' : 'rgba(124,195,106,.10)');
  drawB({ type: placing.type, side: me, x: wx, y: wy, hp: 1, done: true, id: 0 }, true);
  const pc = why ? 'rgba(226,87,76,.95)' : 'rgba(124,195,106,.95)';
  ctx.strokeStyle = 'rgba(10,10,6,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 6, y); ctx.lineTo(x + 6, y); ctx.moveTo(x, y - 6); ctx.lineTo(x, y + 6); ctx.stroke();
  ctx.strokeStyle = pc; ctx.lineWidth = 1.4; ctx.stroke();
  if (placing.armed) cornerMark(placing.armed.x, placing.armed.y, 20, 'rgba(255,210,63,.85)', 1.5);
}
function buildingAt(sx, sy, pred) {
  let best = null, bd = 1e9;
  for (const b of blist()) {
    if (!b._v || (pred && !pred(b))) continue;
    const sc = bScale(b.type), hpx = 24 * sc, wpx = b.type === 'barik' ? Math.max(44, 2 * ((BT()[b.type] || {}).block || 25) * cam.s) : 22 * sc;
    const cx = X(b.x), cy = Y(b.y) - (b.type === 'barik' ? 6 : hpx / 2);
    const dx = Math.abs(sx - cx), dy = Math.abs(sy - cy);
    if (dx < Math.max(12, wpx * .55) && dy < Math.max(12, (b.type === 'barik' ? 10 : hpx * .55))) { const dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = b; } }
  }
  return best;
}
function drawSectors() {
  const s = cam.s;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const sc of S.sectors) {
    const x = X(sc.x), y = Y(sc.y), r = sc.r * s;
    if (x < -r - 90 || x > vw + r + 90 || y < -r - 90 || y > vh + r + 90) continue;
    const col = sc.owner ? SIDE[sc.owner] : NEU;
    const capt = (Math.abs(sc.prog) > .5 && Math.abs(sc.prog) < 99.5) || sc.contest, hot = sc === selSector || capt;
    // capture area: faint survey line + a soft tint at the edge; clearer when selected or being taken
    if (r > 24) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832);
      const g = ctx.createRadialGradient(x, y, r * .8, x, y, r); g.addColorStop(0, hexA(col, 0)); g.addColorStop(1, hexA(col, hot ? .09 : .05));
      ctx.fillStyle = g; ctx.fill();
      if (hot) { ctx.lineWidth = 1.2; ctx.strokeStyle = hexA(col, .42); ctx.stroke(); }
    }
    // flag on a steel pole in a concrete foot, cloth moving in the wind
    const fh = sc.hq ? 30 : 23, fw = sc.hq ? 19 : 14, fhh = sc.hq ? 12 : 9;
    ctx.fillStyle = 'rgba(10,10,6,.3)'; ctx.beginPath(); ctx.ellipse(x + 1.5, y + 1, 4.5, 1.8, 0, 0, 6.2832); ctx.fill();
    { const k = .45, px = x + fh * k * SUN[0], py = y + fh * k * SUN[1], q = fhh * k; ctx.strokeStyle = 'rgba(10,10,6,.2)'; ctx.lineWidth = 1.6; line2(ctx, x + 1, y + 1, px, py);
      ctx.fillStyle = 'rgba(10,10,6,.13)'; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + fw * .9, py + 1); ctx.lineTo(px + fw * .9 - q * SUN[0], py + 1 - q * SUN[1]); ctx.lineTo(px - q * SUN[0], py - q * SUN[1]); ctx.closePath(); ctx.fill(); }
    ctx.fillStyle = '#7d7a71'; ctx.fillRect(x - 2.5, y - 1.6, 5, 2.4);
    ctx.strokeStyle = '#24221d'; ctx.lineWidth = 1.8; line2(ctx, x, y - 1, x, y - fh);
    ctx.strokeStyle = 'rgba(210,210,200,.45)'; ctx.lineWidth = .6; line2(ctx, x - .5, y - 2, x - .5, y - fh + 1);
    ell(ctx, x, y - fh - .8, 1.3, 1.3, 0, '#a19c8a');
    const ph = now / 560 + sc.x * .013, wv = k => Math.sin(ph + k * 2.6) * 1.3 * k;
    const fx0 = x + .8, fy0 = y - fh, cloth = () => {
      ctx.beginPath(); ctx.moveTo(fx0, fy0);
      ctx.bezierCurveTo(fx0 + fw * .35, fy0 + wv(.35) - .8, fx0 + fw * .7, fy0 + wv(.7) + .8, fx0 + fw, fy0 + wv(1));
      ctx.lineTo(fx0 + fw, fy0 + fhh + wv(1));
      ctx.bezierCurveTo(fx0 + fw * .7, fy0 + fhh + wv(.7) + .8, fx0 + fw * .35, fy0 + fhh + wv(.35) - .8, fx0, fy0 + fhh);
      ctx.closePath();
    };
    cloth();
    const fg = ctx.createLinearGradient(fx0, 0, fx0 + fw, 0), sw = Math.sin(ph) * .08;
    fg.addColorStop(0, shade(col, -.12)); fg.addColorStop(.3, shade(col, .06 + sw)); fg.addColorStop(.62, shade(col, -.3)); fg.addColorStop(1, shade(col, -.1 - sw));
    ctx.fillStyle = fg; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = .7; ctx.stroke();
    if (sc.hq) { ctx.save(); cloth(); ctx.clip(); ctx.fillStyle = 'rgba(232,228,214,.85)'; ctx.fillRect(fx0, fy0 - 3 + fhh * .38, fw + 1, 8); ctx.fillStyle = shade(col, -.05); ctx.fillRect(fx0, fy0 + fhh * .38 + 2.2, fw + 1, 8); ctx.restore(); cloth(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = .7; ctx.stroke(); }
    // capture state: a small control bar under the flag (blue share vs red share), amber frame while contested
    let ly = y + 14;
    if (capt) {
      const bw = 34, bx = x - bw / 2, by = y + 5, f = Math.max(0, Math.min(1, (sc.prog / 100 + 1) / 2));
      ctx.fillStyle = 'rgba(14,14,10,.82)'; ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, 7);
      ctx.fillStyle = CPAL.R.hi; ctx.fillRect(bx, by, bw * f, 4);
      ctx.fillStyle = CPAL.M.hi; ctx.fillRect(bx + bw * f, by, bw * (1 - f), 4);
      ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(bx, by, bw, 1);
      ctx.fillStyle = 'rgba(230,226,210,.8)'; ctx.fillRect(x - .5, by - 1.5, 1, 7);
      if (sc.contest) { ctx.strokeStyle = `rgba(214,170,60,${.55 + .35 * Math.sin(now / 300)})`; ctx.lineWidth = 1; ctx.strokeRect(bx - 2, by - 2, bw + 4, 8); }
      ly = y + 19;
    }
    if (s > .1 || sc.hq) {
      ctx.font = `700 ${sc.hq ? 15 : 14}px "Barlow Condensed", sans-serif`;
      halo(ctx, sc.name, x, ly, '#232118');
      if (s > .3) { ctx.font = 'italic 500 13px Barlow, sans-serif'; halo(ctx, sc.pw, x, ly + 16, '#4a4638'); }
    }
  }
}
// traffic jam: real cars nose to tail in both lanes of every road inside the zone (laid out once per zone)
function jamCars(z) {
  if (z._q) return z._q;
  const out = [], R = z.r * .92, cols = z.cars && z.cars.length ? z.cars.map(c => c.c) : ['#b7b9bb'], rnd = srand(hashS(z.x.toFixed(0) + z.y.toFixed(0)));
  const L = G.layers || {};
  for (const [k, lane] of [['primary', 3], ['secondary', 2.8], ['tertiary', 2.5], ['minor', 1.8], ['service', 1.4]]) {
    const lay = L['road_' + k]; if (!lay) continue;
    for (const f of lay.feats) for (let i = 0; i + 3 < f.length; i += 2) {
      const x0 = f[i], y0 = f[i + 1], x1 = f[i + 2], y1 = f[i + 3];
      if (Math.min(x0, x1) > z.x + R || Math.max(x0, x1) < z.x - R || Math.min(y0, y1) > z.y + R || Math.max(y0, y1) < z.y - R) continue;
      const len = Math.hypot(x1 - x0, y1 - y0); if (len < 4) continue;
      const ux = (x1 - x0) / len, uy = (y1 - y0) / len, a = Math.atan2(uy, ux);
      for (const sd of [1, -1]) for (let d = 3 + rnd() * 4; d < len - 3; d += 8.6 + rnd() * 1.6) {
        const px = x0 + ux * d - uy * lane * sd, py = y0 + uy * d + ux * lane * sd;
        if ((px - z.x) ** 2 + (py - z.y) ** 2 > R * R || rnd() < .1) continue;
        out.push({ x: px, y: py, a: (sd > 0 ? a : a + Math.PI) + (rnd() - .5) * .08, col: cols[(rnd() * cols.length) | 0], ev: rnd() < .15 });
        if (out.length >= 480) return z._q = out;
      }
    }
  }
  return z._q = out;
}
function drawJam(z) {
  const s = cam.s, q = jamCars(z);
  if (s < .7) { for (const c of q) { const x = X(c.x), y = Y(c.y); if (x < -4 || x > vw + 4 || y < -4 || y > vh + 4) continue; ctx.fillStyle = c.col; ctx.fillRect(x - 1.5, y - 1.5, 3, 3); ctx.fillStyle = '#c8261b'; ctx.fillRect(x - 1.5, y - 1.5, 1, 1); } return; }
  const ps = miniPs(s), pu = Math.min(ps, 1.85 * s), b = mBucket(ps), M0 = ctx.getTransform(), D = M0.a, E = M0.e, F = M0.f, m = 3.2 * ps + 4;
  for (const c of q) {
    const x = X(c.x), y = Y(c.y); if (x < -m || x > vw + m || y < -m || y > vh + m) continue;
    blit(carShadow(b), x + .45 * pu * SUN[0], y + .45 * pu * SUN[1], c.a, pu / Math.pow(MB, b), D, E, F);
    const img = carImg(c.col, 0, c.ev, b, true); blit(img, x, y, c.a, pu / img.ps, D, E, F);
  }
  ctx.setTransform(M0);
}
function drawZones() {
  const s = cam.s;
  for (const z of S.zones) {
    const x = X(z.x), y = Y(z.y), r = z.r * s, a = Math.min(1, z.t / 2, (z.t0 - z.t) * 2 + .3);
    if (x < -r || x > vw + r || y < -r || y > vh + r) continue;
    ctx.globalAlpha = Math.max(0, a);
    const tint = z.k === 'jam' ? '70,54,32' : z.k === 'cctv' ? '150,195,225' : '125,150,205';
    const g = ctx.createRadialGradient(x, y, r * .5, x, y, r); g.addColorStop(0, `rgba(${tint},0)`); g.addColorStop(1, `rgba(${tint},${z.k === 'jam' ? .08 : .08})`);
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = `rgba(${tint},.3)`; ctx.stroke();
    if (z.k === 'jam') drawJam(z);
    ctx.font = '700 14px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center';
    if (z.k === 'jam') halo(ctx, 'Zápcha ' + Math.ceil(z.t) + ' s', x, y - r - 10, '#5e3510');
    else if (z.k === 'cctv') halo(ctx, 'Kamerový záznam', x, y - r - 10, '#0f3f5e');
    else if (z.k === 'hluk') halo(ctx, 'Sťažnosť na hluk', x, y - r - 10, '#1d3a6e');
    ctx.globalAlpha = 1;
  }
}
// passenger / freight train seen from above: car bodies along the track, roof detail, couplings, shadow
const FREIGHT = ['box', 'tank', 'gondola', 'box', 'hopper', 'tank', 'gondola'];
function trainCar(c, kind, l, w, j) {
  const hl = l / 2, hw = w / 2, rnd = srand(j * 31 + 7);
  const side = base => { const g = c.createLinearGradient(0, -hw, 0, hw); g.addColorStop(0, shade(base, -.45)); g.addColorStop(.2, base); g.addColorStop(.5, shade(base, .08)); g.addColorStop(.8, base); g.addColorStop(1, shade(base, -.5)); return g; };
  const grime = (n, a) => { for (let i = 0; i < n; i++) ell(c, (rnd() - .5) * l * .9, (rnd() - .5) * w * .7, w * (.1 + rnd() * .3), w * (.05 + rnd() * .12), 0, `rgba(40,32,22,${a * (.5 + rnd() * .5)})`); };
  switch (kind) {
    case 'loco': case 'floco': {
      const body = kind === 'loco' ? '#c9c2ae' : '#2d4864', cab = kind === 'loco' ? '#972219' : '#c09a2a';
      rrf(c, -hl, -hw, l, w, w * .3, side(body));
      rrf(c, -hl + w * .75, -hw * .62, l - w * 1.5, hw * 1.24, w * .1, '#66696c');
      for (const e of [1, -1]) { c.save(); c.scale(e, 1); rrf(c, hl - w * .72, -hw, w * .72, w, w * .32, side(cab)); c.fillStyle = '#10151a'; c.fillRect(hl - w * .55, -hw * .78, w * .16, hw * 1.56); c.restore(); }
      if (kind === 'loco') { c.strokeStyle = '#1e1e1e'; c.lineWidth = Math.max(.6, w * .06); for (const px of [-l * .2, l * .2]) { c.beginPath(); c.moveTo(px - w * .45, 0); c.lineTo(px, -hw * .6); c.lineTo(px + w * .45, 0); c.lineTo(px, hw * .6); c.closePath(); c.stroke(); } }
      else { ell(c, -l * .1, 0, w * .16, w * .16, 0, '#151515'); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(-l * .35, -hw * .5, l * .2, hw); }
      c.fillStyle = '#4c4f52'; c.fillRect(-l * .07, -hw * .35, l * .14, hw * .7);
      ell(c, hl - w * .06, -hw * .62, Math.max(.5, w * .07), Math.max(.5, w * .07), 0, '#efe9d2'); ell(c, hl - w * .06, hw * .62, Math.max(.5, w * .07), Math.max(.5, w * .07), 0, '#efe9d2');
      grime(6, .25);
      break;
    }
    case 'coach': {
      rrf(c, -hl, -hw, l, w, w * .22, side('#cfc9b8'));
      c.fillStyle = '#284684'; c.fillRect(-hl + w * .3, -hw, l - w * .6, w * .09); c.fillRect(-hl + w * .3, hw - w * .09, l - w * .6, w * .09);
      const rg = c.createLinearGradient(0, -hw * .8, 0, hw * .8); rg.addColorStop(0, '#64676a'); rg.addColorStop(.5, '#8f9294'); rg.addColorStop(1, '#5d6164');
      rrf(c, -hl + w * .15, -hw * .8, l - w * .3, hw * 1.6, w * .2, rg);
      c.fillStyle = 'rgba(38,32,24,.22)'; for (let k = 0; k < 5; k++) c.fillRect(-hl + l * (.1 + k * .18), -hw * .8, l * .05, hw * 1.6);
      for (const e of [-.3, .3]) { rrf(c, l * e - w * .5, -hw * .5, w, hw, w * .12, '#a6a9aa'); ell(c, l * e - w * .2, 0, w * .14, w * .14, 0, '#37393b'); ell(c, l * e + w * .2, 0, w * .14, w * .14, 0, '#37393b'); }
      c.fillStyle = '#35383a'; for (let k = -2; k <= 2; k++) c.fillRect(k * l * .06 - w * .06, -w * .06, w * .12, w * .12);
      c.fillStyle = '#191919'; c.fillRect(-hl - .5, -hw * .45, w * .12 + .5, hw * .9); c.fillRect(hl - w * .12, -hw * .45, w * .12 + .5, hw * .9);
      grime(5, .2);
      break;
    }
    case 'box': rrf(c, -hl, -hw, l, w, w * .12, side('#633826')); c.strokeStyle = 'rgba(0,0,0,.3)'; c.lineWidth = Math.max(.5, w * .05); for (let x = -hl + l * .08; x < hl; x += l * .08) line2(c, x, -hw * .9, x, hw * .9); grime(8, .35); for (let i = 0; i < 6; i++) ell(c, (rnd() - .5) * l * .9, (rnd() - .5) * w * .7, w * .2, w * .1, 0, 'rgba(140,72,34,.5)'); break;
    case 'tank': rrf(c, -hl, -hw * .9, l, w * .9, w * .45, side('#262626')); c.fillStyle = 'rgba(200,200,190,.18)'; c.fillRect(-hl + w * .3, -w * .07, l - w * .6, w * .14); ell(c, 0, 0, w * .26, w * .26, 0, '#1a1a1a'); seg(c, -hl * .8, -hw * .45, hl * .8, -hw * .45, '#7a7a6e', Math.max(.5, w * .06)); grime(5, .3); break;
    case 'gondola': rrf(c, -hl, -hw, l, w, w * .1, side('#56372a')); rrf(c, -hl + w * .12, -hw + w * .12, l - w * .24, w * .76, w * .06, '#1e1c19'); for (let i = 0; i < 26; i++) ell(c, (rnd() - .5) * (l - w * .4), (rnd() - .5) * w * .6, w * .08, w * .06, 0, `rgba(${80 + rnd() * 40 | 0},${76 + rnd() * 30 | 0},70,.7)`); break;
    case 'hopper': rrf(c, -hl, -hw, l, w, w * .15, side('#7f817b')); for (const e of [-.3, 0, .3]) rrf(c, l * e - w * .4, -hw * .55, w * .8, hw * 1.1, w * .08, '#5d5f5a'); grime(9, .35); break;
  }
}
function drawTrain(tr) {
  const s = cam.s, L = G.railLen, freight = /^N/.test(tr.name || '');
  const body = G.trainBody(); if (body.length < 2) return;
  if (s < .3) { // far: a simple dark band along the track
    const w = Math.max(4, 3.4 * s);
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(X(body[0][0]), Y(body[0][1])); for (let i = 1; i < body.length; i++) ctx.lineTo(X(body[i][0]), Y(body[i][1]));
    ctx.strokeStyle = '#151515'; ctx.lineWidth = w + 2; ctx.stroke(); ctx.strokeStyle = freight ? '#5b4a3c' : '#bdb6a2'; ctx.lineWidth = w; ctx.stroke();
    ell(ctx, X(body[0][0]), Y(body[0][1]), w * .7, w * .7, 0, freight ? '#2d4864' : '#972219');
    return;
  }
  const w = Math.max(5, 3.15 * s * (1 + .3 * smooth(.45, 1.5, s))), cars = [];
  for (let j = 0, d = 0; d < tr.len - 3; j++) {
    const ln = j === 0 ? 19.5 : freight ? 15.5 : 24.5, d0 = d + (j ? .8 : 0), d1 = Math.min(tr.len, d + ln - .8); d += ln;
    const s0 = tr.s - tr.dir * d0, s1 = tr.s - tr.dir * d1;
    if ((s0 < 0 && s1 < 0) || (s0 > L && s1 > L)) continue;
    const a = G.railAt(Math.max(0, Math.min(L, s0))), b = G.railAt(Math.max(0, Math.min(L, s1)));
    const xa = X(a[0]), ya = Y(a[1]), xb = X(b[0]), yb = Y(b[1]), len = Math.hypot(xa - xb, ya - yb);
    if (len < 2 || Math.max(xa, xb) < -60 || Math.min(xa, xb) > vw + 60 || Math.max(ya, yb) < -60 || Math.min(ya, yb) > vh + 60) continue;
    cars.push({ x: (xa + xb) / 2, y: (ya + yb) / 2, a: Math.atan2(ya - yb, xa - xb), len, j, xa, ya, xb, yb, kind: j === 0 ? (freight ? 'floco' : 'loco') : freight ? FREIGHT[(j * 5 + 3) % FREIGHT.length] : 'coach' });
  }
  const M0 = ctx.getTransform(), D = M0.a, nb = nightB();
  const rot = (x, y, a) => { const cs = Math.cos(a) * D, sn = Math.sin(a) * D; ctx.setTransform(cs, sn, -sn, cs, M0.e + D * x, M0.f + D * y); };
  for (const c of cars) { rot(c.x + w * .5 * SUN[0], c.y + w * .5 * SUN[1], c.a); rrf(ctx, -c.len / 2 - 1.5, -w / 2 - 1.5, c.len + 3, w + 3, w * .4, 'rgba(10,10,6,.14)'); rrf(ctx, -c.len / 2, -w / 2, c.len, w, w * .3, 'rgba(10,10,6,.22)'); }
  ctx.setTransform(M0); ctx.lineCap = 'butt';
  for (let i = 1; i < cars.length; i++) if (cars[i].j === cars[i - 1].j + 1) seg(ctx, cars[i - 1].xb, cars[i - 1].yb, cars[i].xa, cars[i].ya, '#161616', Math.max(1.2, w * .22));
  for (const c of cars) { rot(c.x, c.y, c.a); trainCar(ctx, c.kind, c.len, w, c.j); if (nb) rrf(ctx, -c.len / 2, -w / 2, c.len, w, w * .25, `rgba(9,13,28,${.1 * nb})`); }
  ctx.setTransform(M0);
}
function drawRail() {
  const blink = ((now / 280) | 0) % 2;
  for (const [x0, y0, ang] of mainX) {
    const x = X(x0), y = Y(y0); if (x < -20 || x > vw + 20 || y < -20 || y > vh + 20) continue;
    if (S.train && G.crossingWarn(x0, y0)) { // crossing signal: two lamps on a black backplate, alternating
      const px = Math.cos(ang + Math.PI / 2) * 9, py = Math.sin(ang + Math.PI / 2) * 9;
      for (const [dx, dy, on] of [[px, py, blink], [-px, -py, !blink]]) {
        ell(ctx, x + dx + 1, y + dy + 1.5, 4, 3, 0, 'rgba(0,0,0,.3)');
        ell(ctx, x + dx, y + dy, 3.6, 3.6, 0, '#121212');
        ell(ctx, x + dx, y + dy, 2.5, 2.5, 0, on ? '#ff2f1c' : '#3a0f0c');
        if (on) ell(ctx, x + dx - .6, y + dy - .6, .9, .9, 0, '#ffd7c8');
      }
    } else if (cam.s > .25) { // St Andrew's cross sign
      ctx.lineCap = 'butt';
      seg(ctx, x - 4, y - 4, x + 4, y + 4, 'rgba(0,0,0,.45)', 3.4); seg(ctx, x + 4, y - 4, x - 4, y + 4, 'rgba(0,0,0,.45)', 3.4);
      seg(ctx, x - 4, y - 4, x + 4, y + 4, '#e6e2d6', 2.4); seg(ctx, x + 4, y - 4, x - 4, y + 4, '#e6e2d6', 2.4);
      seg(ctx, x - 2.4, y - 2.4, x + 2.4, y + 2.4, '#a8261e', 1); seg(ctx, x + 2.4, y - 2.4, x - 2.4, y + 2.4, '#a8261e', 1);
    }
  }
  const tr = S.train; if (!tr) return;
  const body = G.trainBody(); if (body.length < 2) return;
  drawTrain(tr);
  const fx = X(body[0][0]), fy = Y(body[0][1]);
  if (cam.s > .25) { ctx.font = '700 14px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center'; halo(ctx, tr.name, fx, fy - 16, '#4a1210'); }
}
function drawRings() {
  const s = cam.s;
  for (const u of sel) {
    const T = G.UT[u.type]; if (!T.detect && !T.heal) continue;
    const x = X(u.x), y = Y(u.y);
    if (T.detect) { ctx.beginPath(); ctx.arc(x, y, T.detect * s, 0, 6.2832); ctx.strokeStyle = 'rgba(165,200,222,.34)'; ctx.lineWidth = 1; ctx.stroke(); }
    if (T.heal) { ctx.beginPath(); ctx.arc(x, y, (T.healR || 170) * s, 0, 6.2832); ctx.fillStyle = 'rgba(120,170,100,.04)'; ctx.fill(); ctx.strokeStyle = 'rgba(140,185,120,.34)'; ctx.lineWidth = 1; ctx.stroke(); }
  }
}
function drawPaths() {
  const me = player();
  for (const u of sel) {
    if (!u.path || u.side !== me) continue;
    ctx.beginPath(); ctx.moveTo(SX(u), SY(u));
    for (let i = u.pi; i < u.path.length; i += 2) ctx.lineTo(X(u.path[i]), Y(u.path[i + 1]));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = SIDE[u.side]; ctx.lineWidth = 2.5; ctx.stroke();
    const n = u.path.length; if (n < 2) continue;
    const ex = X(u.path[n - 2]), ey = Y(u.path[n - 1]);
    const px = n >= 4 && u.pi < n - 2 ? X(u.path[n - 4]) : X(u.x), py = n >= 4 && u.pi < n - 2 ? Y(u.path[n - 3]) : Y(u.y);
    const a = Math.atan2(ey - py, ex - px);
    ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(a - .5) * 11, ey - Math.sin(a - .5) * 11); ctx.lineTo(ex - Math.cos(a + .5) * 11, ey - Math.sin(a + .5) * 11); ctx.closePath();
    ctx.fillStyle = SIDE[u.side]; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
  }
}
const isGhost = (u, me, nf) => u.side === me && !S.watch && u.reveal <= 0 && (G.UT[u.type].stealth || (G.UT[u.type].night && nf > .5));
// screen px from a unit's anchor to the top edge of its rotated miniature
function miniTop(u, ps) {
  const M = MINI[u.type]; if (!M) return 10;
  const a = G.motion(u).a, sn = Math.sin(a), cs = Math.cos(a); let t = 0;
  for (const p of M.cn) t = Math.max(t, -(p[0] * sn + p[1] * cs));
  return t * ps;
}
// marker centre + scale: the full counter on the unit at low/mid zoom, a compact tag above the miniature when close
function tagPos(u, s) {
  const mt = smooth(MINI0, MINI1, s), x = SX(u), y = SY(u);
  if (mt <= 0) return [x, y, 1, 0];
  const f = 1 + (TAGW / 30 - 1) * mt;
  return [x, y - mt * (miniTop(u, miniPs(s)) * .9 + 11 + 9 * f), f, mt];
}
// picking: squared screen distance if (sx,sy) hits the unit's counter/tag or its miniature, else -1
function unitPick(u, sx, sy) {
  const [tx, ty, f, mt] = tagPos(u, cam.s); let best = -1;
  if (Math.abs(tx - sx) < Math.max(17 * f, 13) && Math.abs(ty - sy) < Math.max(12 * f, 10)) best = (tx - sx) ** 2 + (ty - sy) ** 2;
  if (mt > 0) {
    const M = MINI[u.type], r = Math.max(11, (M ? M.r : 2) * miniPs(cam.s)), dx = SX(u) - sx, dy = SY(u) - sy;
    if (Math.abs(dx) < r && Math.abs(dy) < r) { const d = dx * dx + dy * dy; if (best < 0 || d < best) best = d; }
  }
  return best;
}
function hpBar(x, y, w, hp) {
  ctx.fillStyle = 'rgba(8,8,6,.75)'; ctx.fillRect(x - w / 2, y, w, 4);
  ctx.fillStyle = hp > .6 ? '#6fa557' : hp > .3 ? '#c9a83c' : '#c8483b'; ctx.fillRect(x - w / 2 + .5, y + .5, (w - 1) * hp, 3);
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(x - w / 2 + .5, y + .5, (w - 1) * hp, 1);
}
// slim health strip hung under a unit marker
function hpStrip(x, y, w, hp) {
  const bw = w - 4;
  ctx.fillStyle = 'rgba(6,7,5,.7)'; ctx.fillRect(x - bw / 2 - .5, y, bw + 1, 3.2);
  ctx.fillStyle = hp > .6 ? '#86c06c' : hp > .3 ? '#e0b44a' : '#e2604f'; ctx.fillRect(x - bw / 2, y + .5, bw * hp, 2.2);
}
// selection: corner brackets (no rings)
function brackets(x, y, w, h, col) {
  const l = Math.max(3, Math.min(8, w / 4, h / 3));
  ctx.beginPath();
  ctx.moveTo(x, y + l); ctx.lineTo(x, y); ctx.lineTo(x + l, y);
  ctx.moveTo(x + w - l, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + l);
  ctx.moveTo(x + w, y + h - l); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - l, y + h);
  ctx.moveTo(x + l, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - l);
  ctx.lineCap = 'square'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.stroke();
  ctx.lineWidth = 1.5; ctx.strokeStyle = col || '#ffd23f'; ctx.stroke(); ctx.lineCap = 'butt';
}
function drawMinis(vis, mt, ps, bk, me, nf, selSet) {
  const M0 = ctx.getTransform(), D = M0.a, E = M0.e, F = M0.f, s = cam.s, nb = nightB(), rm = reducedMotion(); mBuilt = 0;
  for (const u of vis) { // aircraft and drones cast their shadow on the ground, under everything else
    const MI = MINI[u.type]; if (!MI || !MI.air) continue;
    const mo = G.motion(u), img = miniImg(u.type, u.side, mBucket(ps * MI.k), MI.fr ? MI.fr(u, mo.v > 2) : 0, 0, true, 0), alt = MI.alt || 1;
    ctx.globalAlpha = mt * (isGhost(u, me, nf) ? .35 : .7);
    const d = (7 + 5 * s) * alt; blit(img, X(u.x) + d * SUN[0], Y(u.y) + d * SUN[1], mo.a, ps * MI.k / img.ps * .94, D, E, F);
  }
  for (const u of vis) { // ground units: soft directional shadow along SUN
    const MI = MINI[u.type]; if (!MI || MI.air) continue;
    const mo = G.motion(u), q = ps * MI.k, img = miniImg(u.type, u.side, mBucket(q), MI.fr ? MI.fr(u, mo.v > 2) : 0, 0, true, 0), d = .5 * q;
    ctx.globalAlpha = mt * (isGhost(u, me, nf) ? .4 : 1);
    blit(img, X(u.x) + d * SUN[0], Y(u.y) + d * SUN[1], mo.a, q / img.ps, D, E, F);
  }
  for (const u of vis) {
    const MI = MINI[u.type]; if (!MI) continue;
    const mo = G.motion(u), x = SX(u), y = SY(u);
    const fr = MI.fr ? MI.fr(u, mo.v > 2) : 0, ph = MI.lamps ? lampPh(u, rm) : 0;
    if (selSet.has(u)) { ctx.setTransform(M0); ctx.globalAlpha = mt; const r = Math.max(9, MI.r * ps * 1.1); brackets(x - r, y - r, 2 * r, 2 * r); }
    ctx.globalAlpha = mt * (isGhost(u, me, nf) ? .45 : 1);
    const img = miniImg(u.type, u.side, mBucket(ps * MI.k), fr, ph, false, nb);
    blit(img, x, y, mo.a, ps * MI.k / img.ps, D, E, F);
  }
  ctx.setTransform(M0); ctx.globalAlpha = 1;
}
function drawUnits() {
  const t0 = G.profUI ? performance.now() : 0;
  const me = player(), nf = G.night(), s = cam.s, k = s < .15 ? .85 : 1, w = 27 * k, h = 16 * k;
  const mt = smooth(MINI0, MINI1, s), ps = miniPs(s), bk = mBucket(ps), rm = reducedMotion();
  const selSet = new Set(sel);
  const list = S.units.filter(u => u._v).sort((a, b) => (isAir(a) - isAir(b)) || (selSet.has(a) - selSet.has(b)) || a.y - b.y);
  const vis = [], mg = 34 + (mt > 0 ? 6 * ps : 0);
  for (const u of list) { const x = X(u.x), y = Y(u.y); if (x > -mg && x < vw + mg && y > -mg - 30 && y < vh + mg) vis.push(u); }
  if (mt > 0) drawMinis(vis, mt, ps, bk, me, nf, selSet);
  ctx.textAlign = 'center';
  for (const u of vis) {
    const T = G.UT[u.type], air = !!T.air, ghost = isGhost(u, me, nf);
    const [x, y, f] = tagPos(u, s), cw = w * f, ch = h * f;
    if (air && mt < 1) { // ground shadow + tether: the counter is airborne
      const gx = X(u.x), gy = Y(u.y); ctx.globalAlpha = 1 - mt;
      ctx.fillStyle = 'rgba(14,13,9,.28)'; ctx.beginPath(); ctx.ellipse(gx + 3, gy + 4, w * .4, 4, 0, 0, 6.2832); ctx.fill();
      seg(ctx, gx, gy + 2, x, y + ch / 2, 'rgba(14,13,9,.25)', 1);
    }
    const ph = T.pic === 'police' ? lampPh(u, rm) : 0;
    const img = counterImg(u.side, T.pic, w, h, u.face < 0 && !air, ph, air);
    const al = ghost ? .72 : 1, hp = Math.max(0, u.hp / T.hp), isSel = selSet.has(u), showHp = hp < .995 || isSel;
    if (mt > 0) { // thin leader from the tag down to the miniature
      const py = y + ch / 2 + (showHp ? 4.5 : 1.5), ec = cpal(u.side).edge; ctx.globalAlpha = al * mt;
      seg(ctx, x, py, x, py + 6, 'rgba(0,0,0,.45)', 2.4); seg(ctx, x, py, x, py + 6, ec, 1);
      ctx.fillStyle = ec; ctx.beginPath(); ctx.arc(x, py + 7, 1.6, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = al;
    ctx.drawImage(img, x - img.cw * f / 2, y - img.ch * f / 2, img.cw * f, img.ch * f);
    const pr = plateR(ch);
    if (ghost) { rr(ctx, x - cw / 2, y - ch / 2, cw, ch, pr); ctx.setLineDash([3, 2]); ctx.strokeStyle = 'rgba(232,232,222,.85)'; ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]); }
    if (isSel) { rr(ctx, x - cw / 2 - 2.5, y - ch / 2 - 2.5, cw + 5, ch + 5, pr + 2); ctx.lineWidth = 2; ctx.strokeStyle = '#ffd23f'; ctx.stroke(); }
    if (u.noisy) drawNoise(x, y, cw, ch, u.id);
    if (showHp) hpStrip(x, y + ch / 2 + 1.2, cw, hp); // only when hurt or selected: full-health markers stay clean
    const ly = y - ch / 2 - 8;
    if (u.panic > 0) { ctx.font = '700 14px "Barlow Condensed", sans-serif'; halo(ctx, 'panika!', x, ly, '#ffd23f', 'rgba(0,0,0,.8)', 3); }
    else if (u.held > 0) { ctx.font = '700 14px "Barlow Condensed", sans-serif'; halo(ctx, 'zápisnica ' + Math.ceil(u.held) + ' s', x, ly, '#9fd0ff', 'rgba(0,0,0,.8)', 3); }
    else if (u.type === 'ars' && u.burnT > 0) { ctx.font = '700 14px "Barlow Condensed", sans-serif'; halo(ctx, 'podpaľuje…', x, ly, '#ffb02e', 'rgba(0,0,0,.8)', 3); }
    else if (u.side !== me && u.reveal > 0 && T.stealth) { ctx.font = '700 14px "Barlow Condensed", sans-serif'; halo(ctx, 'odhalený', x, ly, '#ffd23f', 'rgba(0,0,0,.8)', 3); }
    ctx.globalAlpha = 1;
  }  if (t0) G.profUI.units = performance.now() - t0; // opt-in profiling: set G.profUI = {}
}
// noisy unit during quiet hours: a small muted loudspeaker badge on the marker's corner
function drawNoise(x, y, w, h, id) {
  const bx = x + w / 2 + 1, by = y - h / 2 - 1, pulse = .55 + .35 * Math.sin(now / 260 + id);
  rr(ctx, bx - 6, by - 5, 12, 10, 2); ctx.fillStyle = 'rgba(20,18,12,.88)'; ctx.fill(); ctx.strokeStyle = 'rgba(205,165,62,.85)'; ctx.lineWidth = .8; ctx.stroke();
  ctx.fillStyle = '#d2ad4a'; ctx.beginPath(); ctx.moveTo(bx - 4, by - 1.4); ctx.lineTo(bx - 2.4, by - 1.4); ctx.lineTo(bx - .2, by - 3.4); ctx.lineTo(bx - .2, by + 3.4); ctx.lineTo(bx - 2.4, by + 1.4); ctx.lineTo(bx - 4, by + 1.4); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = `rgba(210,173,74,${pulse})`; ctx.lineWidth = .9; ctx.beginPath(); ctx.arc(bx + .4, by, 2, -.9, .9); ctx.stroke(); ctx.beginPath(); ctx.arc(bx + .4, by, 3.7, -.9, .9); ctx.stroke();
}
function drawFx() {
  const s = cam.s, own = G.FX && G.FX.handles;
  for (const f of S.fx) {
    if (f.t < 0 || (own && own.has(f.k))) continue;
    const p = f.t / f.life;
    switch (f.k) {
      case 'txt': {
        ctx.globalAlpha = Math.max(0, 1 - p); ctx.font = '700 16px "Barlow Condensed", sans-serif'; ctx.textAlign = 'center';
        halo(ctx, f.text, X(f.x), Y(f.y) - 24 - f.t * 22, f.col, 'rgba(20,18,12,.85)', 3.5); break;
      }
      case 'egg': case 'crk': case 'shot': {
        const x0 = X(f.x), y0 = Y(f.y), x1 = X(f.x2), y1 = Y(f.y2);
        if (f.k === 'shot') { ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); break; }
        const q = Math.min(1, p / .8), arc = Math.min(40, Math.hypot(x1 - x0, y1 - y0) * .35) * Math.sin(Math.PI * q);
        const x = x0 + (x1 - x0) * q, y = y0 + (y1 - y0) * q - arc;
        if (p < .8) {
          ctx.beginPath(); ctx.ellipse(x, y, f.k === 'egg' ? 2.6 : 1.8, f.k === 'egg' ? 3.4 : 1.8, 0, 0, 6.2832);
          ctx.fillStyle = f.k === 'egg' ? '#fffdf2' : '#d23b2b'; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = .8; ctx.stroke();
        } else {
          ctx.globalAlpha = 1 - (p - .8) / .2;
          if (f.k === 'egg') { ctx.beginPath(); ctx.arc(x1, y1, 5, 0, 6.2832); ctx.fillStyle = '#ffd84a'; ctx.fill(); ctx.beginPath(); ctx.arc(x1, y1, 7.5, 0, 6.2832); ctx.strokeStyle = '#fffdf2'; ctx.lineWidth = 2; ctx.stroke(); }
          else { ctx.strokeStyle = '#ffcf3a'; ctx.lineWidth = 2; ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * .785; ctx.moveTo(x1 + Math.cos(a) * 3, y1 + Math.sin(a) * 3); ctx.lineTo(x1 + Math.cos(a) * 10, y1 + Math.sin(a) * 10); } ctx.stroke(); }
        }
        break;
      }
      case 'clash': {
        const x = X(f.x), y = Y(f.y), r = 4 + p * 6; ctx.globalAlpha = 1 - p; ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 2; ctx.beginPath();
        for (let i = 0; i < 4; i++) { const a = i * 1.57 + p * 2; ctx.moveTo(x + Math.cos(a) * 2, y + Math.sin(a) * 2); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
        ctx.stroke(); break;
      }
      case 'puff': ctx.globalAlpha = .55 * (1 - p); ctx.fillStyle = '#6b665a'; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), 6 + p * 16, 0, 6.2832); ctx.fill(); break;
      case 'deb': ctx.globalAlpha = 1 - p; ctx.fillStyle = f.col || '#555'; ctx.fillRect(X(f.x) - 2, Y(f.y) - 2, 4, 4); break;
      case 'spark': ctx.globalAlpha = 1 - p; ctx.fillStyle = '#ffb02e'; ctx.fillRect(X(f.x) - 1.5, Y(f.y) - 1.5, 3, 3); break;
      case 'smoke': {
        const r = Math.max(3 + p * 10, (3 + p * 12) * s); ctx.globalAlpha = .32 * (1 - p); ctx.fillStyle = G.night() > .5 ? '#8a8a8a' : '#4a4a4a';
        ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), r, 0, 6.2832); ctx.fill(); break;
      }
      case 'bang': {
        const x = X(f.x), y = Y(f.y), r = Math.max(10, 20 * s) * (.3 + p), hue = (f.x * 7 + f.y * 3) % 360;
        ctx.globalAlpha = 1 - p; ctx.fillStyle = `hsl(${hue},95%,62%)`;
        for (let i = 0; i < 10; i++) { const a = i * .628 + f.x; ctx.fillRect(x + Math.cos(a) * r - 1.5, y + Math.sin(a) * r - 1.5, 3, 3); }
        if (p < .25) { ctx.beginPath(); ctx.arc(x, y, 5, 0, 6.2832); ctx.fillStyle = '#fff8d0'; ctx.fill(); }
        break;
      }
      case 'spray': {
        const x = X(f.x), y = Y(f.y), r = Math.max(14, (f.r || 70) * s) * (.55 + .45 * p);
        ctx.globalAlpha = .6 * (1 - p);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(196,214,60,.95)'); g.addColorStop(.65, 'rgba(160,190,50,.55)'); g.addColorStop(1, 'rgba(150,180,40,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
        ctx.strokeStyle = 'rgba(110,140,20,.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.arc(x, y, r * .82, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
        ctx.globalAlpha = .8 * (1 - p); ctx.fillStyle = '#e8f08a';
        for (let i = 0; i < 9; i++) { const a = i * 2.39 + f.x, d = r * (.25 + .6 * ((i * 37 % 10) / 10)); ctx.fillRect(x + Math.cos(a) * d - 1, y + Math.sin(a) * d - 1 + p * 6, 2, 2); }
        break;
      }
      case 'bird': {
        const x0 = X(f.x), y0 = Y(f.y), x1 = X(f.x2), y1 = Y(f.y2), q = Math.min(1, p / .75);
        const mx = (x0 + x1) / 2 - (y1 - y0) * .35, my = (y0 + y1) / 2 + (x1 - x0) * .35 - 14;
        const bx = (1 - q) ** 2 * x0 + 2 * (1 - q) * q * mx + q * q * x1, by = (1 - q) ** 2 * y0 + 2 * (1 - q) * q * my + q * q * y1;
        ctx.globalAlpha = .5 * (1 - p); ctx.strokeStyle = '#f4efe0'; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(mx, my, bx, by); ctx.stroke(); ctx.setLineDash([]);
        ctx.globalAlpha = 1 - p * .6; const fl = Math.sin(now / 60) * 2.2;
        ctx.strokeStyle = '#2a2418'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(bx - 6, by - 2 - fl); ctx.quadraticCurveTo(bx - 2.5, by - 3, bx, by + 1); ctx.quadraticCurveTo(bx + 2.5, by - 3, bx + 6, by - 2 - fl); ctx.stroke();
        if (p > .72) { ctx.strokeStyle = '#fff6c8'; ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 5; i++) { const a = i * 1.26; ctx.moveTo(x1 + Math.cos(a) * 3, y1 + Math.sin(a) * 3); ctx.lineTo(x1 + Math.cos(a) * 8, y1 + Math.sin(a) * 8); } ctx.stroke(); }
        break;
      }
      case 'water': {
        const x0 = X(f.x), y0 = Y(f.y), x1 = X(f.x2), y1 = Y(f.y2), q = Math.min(1, p * 1.6);
        const mx = (x0 + x1) / 2, my = Math.min(y0, y1) - Math.min(40, Math.hypot(x1 - x0, y1 - y0) * .4);
        const ex = (1 - q) ** 2 * x0 + 2 * (1 - q) * q * mx + q * q * x1, ey = (1 - q) ** 2 * y0 + 2 * (1 - q) * q * my + q * q * y1;
        ctx.globalAlpha = .9 * (1 - p * .7); ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + mx) / 2 + (ex - x0) * .1, (y0 + my) / 2, ex, ey); ctx.stroke();
        ctx.strokeStyle = '#4aa3ff'; ctx.lineWidth = 2.2; ctx.stroke();
        if (q >= 1) { ctx.fillStyle = '#9fd4ff'; for (let i = 0; i < 6; i++) { const a = i * 1.05 + p * 3; ctx.fillRect(x1 + Math.cos(a) * 6 * p - 1, y1 + Math.sin(a) * 6 * p - 1, 2.4, 2.4); } }
        break;
      }
      case 'steam': ctx.globalAlpha = .45 * (1 - p); ctx.fillStyle = '#fbf8ee'; ctx.beginPath(); ctx.arc(X(f.x), Y(f.y), 3 + p * 8, 0, 6.2832); ctx.fill(); break;
      case 'mark': {
        // order confirmation: corner brackets closing in on the point, fading out
        const x = X(f.x), y = Y(f.y); ctx.globalAlpha = .9 * (1 - p);
        cornerMark(x, y, 13 * (1 - p) + 5, 'rgba(10,10,6,.55)', 3); cornerMark(x, y, 13 * (1 - p) + 5, 'rgba(255,210,63,.95)', 1.4); break;
      }
    }
    ctx.globalAlpha = 1;
  }
}
function drawRally() {
  if (S.watch) return;
  const r = S.side[S.player].rally; if (!r) return;
  const x = X(r.x), y = Y(r.y);
  ctx.strokeStyle = '#2a2720'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 18); ctx.stroke();
  ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.moveTo(x, y - 18); ctx.lineTo(x + 12, y - 14); ctx.lineTo(x, y - 10); ctx.closePath(); ctx.fill();
}

// ---------------- visual-effects hooks (fx.js = G.FX, post.js = G.Post) ----------------
// env handed to the effect modules every frame; all coordinates they draw in are CSS px (ctx has the dpr transform)
const fxEnv = { X, Y, WX, WY, get s() { return cam.s; }, get vw() { return vw; }, get vh() { return vh; }, get dpr() { return dpr; },
  get now() { return now; }, get night() { return S ? G.night() : 0; }, get hour() { return S ? S.hour : 12; }, get cine() { return cine; },
  get reduced() { return reducedMotion(); }, get S() { return S; }, cam, lights: [] };
G.fxEnv = fxEnv;
// shared unit motion: heading (radians, screen/world angle) and smoothed ground speed (m per game second)
const MOT = new WeakMap();
G.motion = u => MOT.get(u) || { a: u.face < 0 ? Math.PI : 0, v: 0 };
function updateMotion(gdt) {
  if (!S || !(gdt > 0)) return;
  for (const u of S.units) {
    let m = MOT.get(u);
    if (!m) { MOT.set(u, m = { a: u.face < 0 ? Math.PI : 0, v: 0, px: u.x, py: u.y }); continue; }
    const dx = u.x - m.px, dy = u.y - m.py, d = Math.hypot(dx, dy), v = d / gdt;
    if (d > .05) { const a = Math.atan2(dy, dx); let da = a - m.a; da = Math.atan2(Math.sin(da), Math.cos(da)); m.a += da * Math.min(1, gdt * 8); }
    m.v += (v - m.v) * Math.min(1, gdt * 6); m.px = u.x; m.py = u.y;
  }
}
const fxCall = (mod, fn, ...a) => { const m = G[mod]; if (!m || typeof m[fn] !== 'function') return false; try { m[fn](...a); } catch (e) { if (!fxCall.err) { fxCall.err = 1; console.error(mod + '.' + fn, e); } } return true; };
function render() {
  frame++;
  renderStatic();
  let sx = 0, sy = 0;
  if (S && G.FX && G.FX.shake && !reducedMotion()) { try { const o = G.FX.shake(fxEnv); if (o) { sx = o.x || 0; sy = o.y || 0; } } catch (_) { } }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (sx || sy) { ctx.fillStyle = '#2b2e25'; ctx.fillRect(0, 0, cv.width, cv.height); }
  ctx.drawImage(stc, sx * dpr, sy * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, sx * dpr, sy * dpr);
  if (!S) return;
  computeVis();
  fxEnv.lights = [];
  fxCall('FX', 'collectLights', fxEnv, fxEnv.lights); // FX pushes {x,y (screen px), r (px), i (0..1), c:[r,g,b]}
  fxCall('FX', 'drawGround', ctx, fxEnv);             // decals on the ground: scorch, splats, tracks
  drawCars();
  const nf = G.night();
  if (!fxCall('Post', 'world', ctx, fxEnv)) {         // darkness + light pools (replaces the flat night tint and fire glow)
    if (nf > .01) { ctx.fillStyle = `rgba(12,20,48,${.42 * nf})`; ctx.fillRect(0, 0, vw, vh); }
    drawFireGlow(nf);
  }
  if (!fxCall('FX', 'drawLow', ctx, fxEnv)) drawFlames(); // ground-level fire / dust, under units
  drawBuildings();
  drawSectors();
  drawZones();
  drawRail();
  if (!cine) { drawRally(); drawRings(); drawPaths(); }
  drawUnits();
  fxCall('FX', 'drawAir', ctx, fxEnv);               // projectiles, muzzle flashes, explosions, smoke, debris
  fxCall('Post', 'final', ctx, fxEnv);               // bloom, weather, grade, grain, vignette
  drawFx();                                          // legacy kinds the FX module does not take over (floating text, marks…)
  if (cine) return;
  drawGhost();
  if (targeting) {
    const r = targeting.r * cam.s;
    ctx.beginPath(); ctx.arc(mouse.x, mouse.y, r, 0, 6.2832);
    const g = ctx.createRadialGradient(mouse.x, mouse.y, r * .55, mouse.x, mouse.y, r);
    g.addColorStop(0, 'rgba(255,210,63,0)'); g.addColorStop(1, 'rgba(255,210,63,.10)'); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,63,.45)'; ctx.lineWidth = 1; ctx.stroke();
    cornerMark(mouse.x, mouse.y, 10, 'rgba(255,210,63,.9)', 1.4);
  }
  if (box) {
    const x = Math.min(box.x0, box.x1), y = Math.min(box.y0, box.y1), w = Math.abs(box.x1 - box.x0), h = Math.abs(box.y1 - box.y0);
    ctx.fillStyle = 'rgba(255,210,63,.12)'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, h);
  }
}

// ---------------- minimap ----------------
function drawMini() {
  const c = mctx, w = mm.width, h = mm.height, k = w / G.W;
  if (G.miniBitmap) c.drawImage(G.miniBitmap, 0, 0, w, h);
  if (!S) return;
  if (terr) { c.globalAlpha = .4; c.drawImage(terr, 0, 0, w, h); c.globalAlpha = 1; }
  c.strokeStyle = '#2a2a24'; c.lineWidth = 2; c.beginPath();
  const r = G.rail; c.moveTo(r[0] * k, r[1] * k); for (let i = 2; i < r.length; i += 2) c.lineTo(r[i] * k, r[i + 1] * k); c.stroke();
  for (const sc of S.sectors) {
    c.beginPath(); c.arc(sc.x * k, sc.y * k, sc.hq ? 6.5 : 4.5, 0, 6.2832); c.fillStyle = sc.owner ? SIDE[sc.owner] : NEU; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke();
  }
  const blink = ((now / 300) | 0) % 2;
  for (const car of S.cars) if (car.st === 1 && blink) { c.fillStyle = '#ff7b1a'; c.fillRect(car.x * k - 2, car.y * k - 2, 4, 4); }
  for (const b of blist()) if (b._v) { c.fillStyle = SIDE[b.side] || NEU; c.fillRect(b.x * k - 2.5, b.y * k - 2.5, 5, 5); c.strokeStyle = '#1d1d1d'; c.lineWidth = 1.2; c.strokeRect(b.x * k - 2.5, b.y * k - 2.5, 5, 5); }
  for (const u of S.units) if (u._v) { c.fillStyle = SIDE[u.side]; c.fillRect(u.x * k - 2, u.y * k - 2, 4, 4); c.strokeStyle = '#fff'; c.lineWidth = .8; c.strokeRect(u.x * k - 2, u.y * k - 2, 4, 4); }
  if (S.train) { const b = G.trainBody(); if (b.length) { c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(b[0][0] * k, b[0][1] * k, 4, 0, 6.2832); c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke(); } }
  c.strokeStyle = '#ffd23f'; c.lineWidth = 2;
  c.strokeRect(Math.max(1, WX(0) * k), Math.max(1, WY(0) * k), Math.min(w - 2, vw / cam.s * k), Math.min(h - 2, vh / cam.s * k));
}
{
  let mdown = false;
  const mmTo = e => { const r = mm.getBoundingClientRect(); camPause(); centerOn((e.clientX - r.left) / r.width * G.W, (e.clientY - r.top) / r.height * G.H); };
  mm.addEventListener('pointerdown', e => { mdown = true; mm.setPointerCapture(e.pointerId); mmTo(e); e.preventDefault(); });
  mm.addEventListener('pointermove', e => { if (mdown) mmTo(e); });
  mm.addEventListener('pointerup', () => { mdown = false; });
  mm.addEventListener('pointercancel', () => { mdown = false; });
}

// ---------------- HUD ----------------
const hudC = {};
function setT(id, v) { if (hudC[id] !== v) { hudC[id] = v; $(id).textContent = v; } }
function meter(id, v) {
  const e = $(id), w = Math.round(v) + '%', col = v > 50 ? '#7cc36a' : v > 25 ? '#e0c040' : '#e2574c';
  if (e.style.width !== w) e.style.width = w; if (e._c !== col) { e._c = col; e.style.background = col; }
}
let sunN = -1;
function drawSun(n) {
  const c = $('sun').getContext('2d'); c.clearRect(0, 0, 40, 40);
  if (n > .5) {
    c.fillStyle = '#f1e6b8'; c.beginPath(); c.arc(20, 20, 12, 0, 6.2832); c.fill();
    c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(27, 15, 11, 0, 6.2832); c.fill(); c.globalCompositeOperation = 'source-over';
  } else {
    c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(20, 20, 8, 0, 6.2832); c.fill();
    c.strokeStyle = '#ffd23f'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * .785; c.moveTo(20 + Math.cos(a) * 12, 20 + Math.sin(a) * 12); c.lineTo(20 + Math.cos(a) * 17, 20 + Math.sin(a) * 17); }
    c.stroke();
  }
}
const WD = ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So'];
function updateHUD() {
  const me = S.player, en = G.other(me), a = S.side[me], b = S.side[en];
  setT('money', Math.floor(a.money) + ' €'); setT('income', '+' + (a.inc || 0).toFixed(1) + '/s');
  meter('mymor', a.mor); setT('mymorv', String(Math.round(a.mor)));
  meter('enmor', b.mor); setT('enmorv', String(Math.round(b.mor)));
  setT('ucount', G.unitCount(me) + '/' + G.CAP);
  const d = new Date(2026, 11, S.day), h = Math.floor(S.hour), m = Math.floor((S.hour - h) * 60);
  setT('date', `${WD[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()} ${h}:${String(m).padStart(2, '0')}` + (G.rush(S.hour) ? ' · špička' : '') + (G.quiet && G.quiet() ? ' · nočný kľud' : ''));
  const n = G.night() > .5 ? 1 : 0; if (n !== sunN) { sunN = n; drawSun(n); }
  for (const btn of $('speeds').children) btn.classList.toggle('on', +btn.dataset.s === S.speed);
}
function setSides() {
  const me = S.player, en = G.other(me);
  $('myflag').style.background = SIDE[me]; $('enflag').style.background = SIDE[en];
  setT('myname', G.NAME[me] + (S.watch ? ' (AI)' : '')); setT('enname', G.NAME[en]);
}
// speed buttons
{
  const sp = $('speeds');
  for (let k = 0; k <= 5; k++) {
    const b = el('button'); b.dataset.s = k; b.setAttribute('aria-label', k ? 'Rýchlosť ' + k : 'Pauza'); b.title = k ? 'Rýchlosť ' + k + ' (' + k + ')' : 'Pauza (medzerník)';
    const bars = el('span', 'bars');
    if (!k) { for (let i = 0; i < 2; i++) { const e = el('i', 'f'); e.style.height = '12px'; bars.append(e); } }
    else for (let i = 1; i <= k; i++) { const e = el('i', 'f'); e.style.height = (3 + i * 2) + 'px'; bars.append(e); }
    b.append(bars); b.onclick = () => setSpeed(k); sp.append(b);
  }
}
function setSpeed(k) { if (!S) return; k = Math.max(0, Math.min(5, k)); if (k) lastSpeed = k; S.speed = k; }
function togglePause() { if (!S) return; setSpeed(S.speed ? 0 : lastSpeed || 2); }

// ---------------- banner / news / tooltip ----------------
function flash(text) { flashMsg = { text, until: now + 2000 }; }
function updateBanner() {
  let t = '';
  if (placing) { const T = BT()[placing.type] || {}; t = placing.why ? 'Sem nie: ' + placing.why : (T.n || 'Stavba') + (mouse.touch ? (placing.armed ? ': ťukni znova na potvrdenie' : ': ťukni na miesto') : ': klikni na mapu (Shift = ďalšia, Esc zruší)'); }
  else if (targeting) t = targeting.n + ': klikni na mapu (Esc zruší)';
  else if (flashMsg && now < flashMsg.until) t = flashMsg.text;
  else if (S.train && (trainNear || S.watch)) t = 'Vlak sa blíži! ' + S.train.name;
  else if (S.speed === 0) t = 'Pauza';
  const bn = $('banner');
  if (bn._t !== t) { bn._t = t; bn.textContent = t; bn.style.display = t ? 'block' : 'none'; }
}
function checkTrainNear() {
  trainNear = false; if (!S.train) return;
  for (const u of S.units) if (u.side === S.player && G.railProject(u.x, u.y)[1] < 260) { trainNear = true; return; }
}
const newsBox = $('news'); const newsItems = [];
function drainNews() {
  while (S.texts.length) {
    const m = S.texts.shift(); if (!m || !m.news) continue;
    const d = el('div', 'msg ' + (m.side === 'R' || m.side === 'M' || m.side === 'T' ? m.side : ''));
    if (m.title) { d.append(el('b', null, m.title + ': ')); }
    d.append(document.createTextNode(m.text));
    d.style.transition = 'opacity .6s';
    newsBox.append(d); newsItems.push({ d, t: now });
    while (newsItems.length > (vw < 600 ? 2 : 5)) newsItems.shift().d.remove();
  }
  for (let i = newsItems.length - 1; i >= 0; i--) {
    const it = newsItems[i], age = now - it.t;
    if (age > 9000) it.d.style.opacity = '0';
    if (age > 9700) { it.d.remove(); newsItems.splice(i, 1); }
  }
}
const tip = $('tip');
function showTip(title, lines) {
  tip.textContent = ''; tip.append(el('b', null, title));
  for (const l of lines) { tip.append(document.createElement('br')); tip.append(document.createTextNode(l)); }
  tip.style.display = 'block';
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.min(vw - w - 6, mouse.x + 16) + 'px'; tip.style.top = Math.min(vh - h - 6, mouse.y + 16) + 'px';
}
let tipKey = '';
function updateTip() {
  if (!S || cine || !mouse.in || mouse.touch || gesture || modalOpen || placing || targeting) { if (tipKey) { tip.style.display = 'none'; tipKey = ''; } return; }
  const u = unitAt(mouse.x, mouse.y);
  if (u) {
    const T = G.UT[u.type], st = u.panic > 0 ? 'panika' : u.held > 0 ? 'zápisnica ' + Math.ceil(u.held) + ' s' : u.path ? 'v pohybe' : 'stojí';
    const key = 'u' + u.id + Math.round(u.hp) + st; if (key === tipKey) return; tipKey = key;
    const lines = [G.NAME[u.side] + ' · zdravie ' + Math.round(100 * u.hp / T.hp) + ' % · ' + st];
    if (T.stealth) lines.push('Skrytý: vidno ho len zblízka.');
    else if (T.night) lines.push('V noci takmer neviditeľní.');
    if (T.air) lines.push('Lietadlo: letí priamo, vlak ho nezrazí, sektory neobsadí.');
    if (T.aa > 0) lines.push('Protivzdušná obrana' + (T.aa >= 2 ? ': špecialista na drony a lietadlá.' : '.'));
    if (T.detect) lines.push('Odhalí skrytých nepriateľov do ' + T.detect + ' m.');
    if (T.heal) lines.push('Lieči vlastné jednotky do ' + (T.healR || 170) + ' m.');
    if (T.req === 'druz' || u.type === 'cmel') lines.push('Stavia ho, kto drží Pustu Alžbetu (družstvo).');
    if (G.NOISY && G.NOISY.has(u.type)) lines.push('Hlučná jednotka: počas nočného kľudu (22–6) platí pokuty.');
    showTip(T.n, lines); return;
  }
  const bh = buildingAt(mouse.x, mouse.y);
  if (bh) {
    const T = BT()[bh.type] || { n: bh.type };
    const key = 'b' + bh.id + Math.round(bh.hp) + (bh.done !== false) + Math.round(100 * (bh.prog || 0)); if (key === tipKey) return; tipKey = key;
    const lines = [(G.NAME[bh.side] || '') + ' · zdravie ' + Math.round(100 * bh.hp / (T.hp || bh.hp || 1)) + ' % · ' + (bh.done === false ? 'vo výstavbe ' + Math.round(100 * (bh.prog || 0)) + ' %' : 'hotovo')];
    if (T.d || BSHORT[bh.type]) lines.push(T.d || BSHORT[bh.type]);
    showTip(T.n, lines); return;
  }
  let car = null, bd = 64;
  for (const c of S.cars) { const d = (X(c.x) - mouse.x) ** 2 + (Y(c.y) - mouse.y) ** 2; if (d < bd) { bd = d; car = c; } }
  if (car) {
    const key = 'c' + S.cars.indexOf(car) + car.st; if (key === tipKey) return; tipKey = key;
    showTip(car.ev ? 'Elektromobil' : 'Auto', [(car.st === 0 ? 'Zaparkované' : car.st === 1 ? 'Horí! Hasiči ho môžu zachrániť' : 'Vyhorené') + ' · ' + G.NAME[car.side]]); return;
  }
  const sc = sectorAt(mouse.x, mouse.y, true);
  if (sc) {
    const key = 's' + sc.id + sc.owner + Math.round(sc.prog); if (key === tipKey) return; tipKey = key;
    showTip(sc.name, [(sc.owner ? G.NAME[sc.owner] : 'Neutrálny') + ' · +' + sc.inc.toFixed(1) + ' €/s', sc.pw + ': ' + sc.pd]); return;
  }
  if (tipKey) { tip.style.display = 'none'; tipKey = ''; }
}

// ---------------- picking & orders ----------------
function unitAt(sx, sy, pred) {
  let best = null, bd = 1e9;
  for (const u of S.units) {
    if (!u._v || (pred && !pred(u))) continue;
    const d = unitPick(u, sx, sy); // counter/tag box, or the miniature itself when zoomed in
    if (d >= 0 && d < bd) { bd = d; best = u; }
  }
  return best;
}
function sectorAt(sx, sy, wide) {
  for (const sc of S.sectors) {
    const d = Math.hypot(X(sc.x) - sx, Y(sc.y) - sy);
    if (d < Math.max(26, (wide ? 1 : .3) * sc.r * cam.s)) return sc;
  }
  return null;
}
const canCommand = () => S && !S.watch && !S.over;
const isMine = u => canCommand() && u.side === S.player;
function setSel(list) { sel = list; selSector = null; selB = null; refreshSel(true); }
function nearestEnemyCar(x, y, maxD) {
  let best = null, bd = maxD;
  for (const c of S.cars) if (c.st === 0 && c.side !== S.player) { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = c; } }
  return best;
}
function issueOrder(wx, wy, force, sp) {
  const mine = sel.filter(u => u.hp > 0 && u.side === S.player);
  if (mine.length && sp && G.orderAttackB) {
    const eb = buildingAt(sp.x, sp.y, b => b.side !== S.player);
    if (eb) { G.orderAttackB(mine, eb); S.fx.push({ k: 'mark', x: eb.x, y: eb.y, life: .6, t: 0 }); flash('Útok na stavbu: ' + ((BT()[eb.type] || {}).n || 'stavba')); return; }
  }
  if (!mine.length) {
    if (canCommand()) { S.side[S.player].rally = { x: wx, y: wy }; flash('Zhromaždisko pre nové jednotky nastavené'); }
    return;
  }
  const ars = mine.filter(u => u.type === 'ars');
  const car = ars.length ? nearestEnemyCar(wx, wy, 35) : null;
  if (car) {
    for (const u of ars) G.orderBurn(u, car);
    const rest = mine.filter(u => u.type !== 'ars');
    if (rest.length) G.order(rest, wx, wy, force ? 'move' : 'amove');
  } else G.order(mine, wx, wy, force ? 'move' : 'amove');
  S.fx.push({ k: 'mark', x: wx, y: wy, life: .6, t: 0 });
}
function applyTarget(sx, sy) {
  const t = targeting; targeting = null; cv.classList.remove('target');
  G.lastDecErr = null;
  if (!G.useDec(S.player, t.id, WX(sx), WY(sy))) flash(G.lastDecErr || 'Rozhodnutie sa nepodarilo použiť');
}
function cancelPlacing() { placing = null; cv.classList.remove('target'); if (tab === 'build') refreshPane(); }
function startPlacing(type) {
  targeting = null; placing = { type, sx: mouse.in && !mouse.touch ? mouse.x : vw / 2, sy: mouse.in && !mouse.touch ? mouse.y : vh / 2, armed: null, why: null };
  if (selB) { selB = null; refreshSel(true); }
  cv.classList.add('target'); refreshPane();
}
function doPlace(p, keep) {
  const me = S.player, T = BT()[placing.type] || {}, wx = WX(p.x), wy = WY(p.y);
  let why = null; try { why = G.canPlace(me, placing.type, wx, wy); } catch (e) { why = 'Sem nie'; }
  if (why) { flash(why); return; }
  if (G.build(me, placing.type, wx, wy)) {
    S.fx.push({ k: 'mark', x: wx, y: wy, life: .6, t: 0 }); flash((T.n || 'Stavba') + ': stavba sa začala');
    if (!keep) cancelPlacing(); else { placing.armed = null; refreshPane(); }
  } else flash('Stavba sa nepodarila');
}
function leftClick(p, shift) {
  if (targeting) { applyTarget(p.x, p.y); return; }
  if (placing) { placing.sx = p.x; placing.sy = p.y; doPlace(p, shift); return; }
  const u = unitAt(p.x, p.y, isMine);
  if (u) {
    if (now - lastClick.t < 320 && lastClick.type === u.type) {
      setSel(S.units.filter(o => isMine(o) && o.type === u.type && X(o.x) > 0 && X(o.x) < vw && Y(o.y) > 0 && Y(o.y) < vh));
      lastClick = { t: 0, type: null }; return;
    }
    lastClick = { t: now, type: u.type };
    if (shift) setSel(sel.includes(u) ? sel.filter(o => o !== u) : sel.concat(u)); else setSel([u]);
    return;
  }
  lastClick = { t: 0, type: null };
  const bb = buildingAt(p.x, p.y);
  if (bb && !shift) { sel = []; selSector = null; selB = bb; refreshSel(true); return; }
  const sc = sectorAt(p.x, p.y, false);
  if (sc && !shift) { sel = []; selB = null; selSector = sc; refreshSel(true); return; }
  if (!shift) setSel([]);
}
function boxSelect(x0, y0, x1, y1, shift) {
  const xa = Math.min(x0, x1), xb = Math.max(x0, x1), ya = Math.min(y0, y1), yb = Math.max(y0, y1);
  const got = S.units.filter(u => isMine(u) && SX(u) >= xa && SX(u) <= xb && SY(u) >= ya && SY(u) <= yb);
  setSel(shift ? [...new Set(sel.concat(got))] : got);
}
function tap(p) {
  if (targeting) { applyTarget(p.x, p.y); return; }
  if (placing) {
    if (placing.armed && Math.hypot(p.x - placing.armed.x, p.y - placing.armed.y) < 28) { doPlace(p, false); return; }
    placing.sx = p.x; placing.sy = p.y; placing.armed = { x: p.x, y: p.y }; return;
  }
  const u = unitAt(p.x, p.y, isMine);
  if (u) { setSel(sel.includes(u) && sel.length > 1 ? sel.filter(o => o !== u) : sel.length && !sel.includes(u) && boxMode ? sel.concat(u) : [u]); return; }
  if (sel.length && canCommand()) { issueOrder(WX(p.x), WY(p.y), false, p); return; }
  const bb = buildingAt(p.x, p.y);
  if (bb) { sel = []; selSector = null; selB = bb; refreshSel(true); return; }
  const sc = sectorAt(p.x, p.y, false);
  if (sc) { sel = []; selB = null; selSector = sc; refreshSel(true); return; }
  setSel([]);
}

// ---------------- pointer input ----------------
const ptrs = new Map();
const pos = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  if (!S || modalOpen) return;
  const p = pos(e); ptrs.set(e.pointerId, p);
  try { cv.setPointerCapture(e.pointerId); } catch (_) { }
  mouse.touch = e.pointerType === 'touch';
  if (cine && e.pointerType === 'touch') showCineX(3000);
  if (e.pointerType === 'touch') {
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      gesture = { k: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: cam.s, wx: WX(cx), wy: WY(cy) }; box = null; return;
    }
    if (ptrs.size === 1) gesture = { k: 'touch', x0: p.x, y0: p.y, cx: cam.x, cy: cam.y, moved: false };
    return;
  }
  if (e.button === 0 && !cine) gesture = { k: 'left', x0: p.x, y0: p.y, moved: false };
  else if (e.button === 0 || e.button === 1 || e.button === 2) { gesture = { k: 'pan', btn: e.button, x0: p.x, y0: p.y, cx: cam.x, cy: cam.y, moved: false }; e.preventDefault(); }
});
cv.addEventListener('pointermove', e => {
  const p = pos(e); mouse.x = p.x; mouse.y = p.y; mouse.in = true;
  if (placing && e.pointerType !== 'touch') { placing.sx = p.x; placing.sy = p.y; }
  if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, p);
  const g = gesture; if (!g) return;
  if (g.k === 'pinch') {
    if (ptrs.size < 2) return;
    const [a, b] = [...ptrs.values()], cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    camPause(); cam.s = g.s0 * (Math.hypot(a.x - b.x, a.y - b.y) || 1) / g.d0; clampCam();
    cam.x = g.wx - (cx - vw / 2) / cam.s; cam.y = g.wy - (cy - vh / 2) / cam.s; clampCam(); return;
  }
  const d = Math.hypot(p.x - g.x0, p.y - g.y0);
  if (g.k === 'left') { if (d > 5) g.moved = true; if (g.moved && !targeting && !placing) box = { x0: g.x0, y0: g.y0, x1: p.x, y1: p.y }; }
  else if (g.k === 'pan' || (g.k === 'touch' && (!boxMode || cine))) {
    if (d > (g.k === 'touch' ? 8 : 6)) g.moved = true;
    if (g.moved) { camPause(); cam.x = g.cx - (p.x - g.x0) / cam.s; cam.y = g.cy - (p.y - g.y0) / cam.s; clampCam(); }
  } else if (g.k === 'touch' && boxMode) { if (d > 8) g.moved = true; if (g.moved) box = { x0: g.x0, y0: g.y0, x1: p.x, y1: p.y }; }
});
function endPtr(e, cancel) {
  const p = ptrs.get(e.pointerId) || pos(e); ptrs.delete(e.pointerId);
  const g = gesture; if (!g) return;
  if (g.k === 'pinch') { if (!ptrs.size) gesture = null; return; }
  gesture = null; const b = box; box = null;
  if (cancel || !S) return;
  if (g.k === 'left') { if (g.moved && b) boxSelect(b.x0, b.y0, b.x1, b.y1, e.shiftKey); else if (!g.moved) leftClick(p, e.shiftKey); }
  else if (g.k === 'pan') {
    if (!g.moved && g.btn === 2 && !cine) {
      if (targeting) { targeting = null; cv.classList.remove('target'); return; }
      if (placing) { cancelPlacing(); return; }
      if (canCommand()) issueOrder(WX(p.x), WY(p.y), e.ctrlKey || e.metaKey, p);
    }
  } else if (g.k === 'touch') { if (cine) return; if (!g.moved) tap(p); else if (b) boxSelect(b.x0, b.y0, b.x1, b.y1, true); }
}
cv.addEventListener('pointerup', e => endPtr(e, false));
cv.addEventListener('pointercancel', e => endPtr(e, true));
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') mouse.in = false; });
cv.addEventListener('wheel', e => {
  e.preventDefault(); if (!S && startVisible()) return;
  const p = pos(e); camPause(); zoomAt(p.x, p.y, Math.exp(-Math.max(-300, Math.min(300, e.deltaY)) * .0016));
}, { passive: false });
addEventListener('pointermove', e => { if (cine && e.pointerType === 'mouse') showCineX(2000); });
$('cineX').onclick = e => { e.stopPropagation(); setCine(false); };
$('boxBtn').onclick = () => { boxMode = !boxMode; $('boxBtn').classList.toggle('on', boxMode); };
$('mmBtn').onclick = () => { $('mmwrap').classList.toggle('show'); };

// ---------------- keyboard ----------------
const PANK = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
addEventListener('keydown', e => {
  if (!S || startVisible()) return;
  if (modalOpen) { if (e.code === 'Escape' && menuOpen) closeModal(); return; }
  const c = e.code;
  if (c === 'KeyC' && !e.ctrlKey && !e.metaKey && !e.altKey) { setCine(!cine); return; }
  if (cine && c === 'Escape') { setCine(false); return; }
  const dm = /^(Digit|Numpad)([1-9])$/.exec(c);
  if (cine && ((dm && (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)) || c === 'KeyQ' || c === 'KeyX' || c === 'KeyB')) return;
  if (dm) {
    const n = +dm[2];
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); if (sel.length) { groups[n] = sel.slice(); flash('Skupina ' + n + ': ' + sel.length + ' jednotiek'); } }
    else if (e.shiftKey || e.altKey) {
      e.preventDefault(); const g = (groups[n] || []).filter(u => u.hp > 0 && !u.dead && S.units.includes(u));
      if (g.length) { if (sel.length === g.length && sel.every(u => g.includes(u))) centerOn(g[0].x, g[0].y); setSel(g); }
    } else if (n <= 5) setSpeed(n);
    return;
  }
  if (PANK.has(c)) { keys.add(c); e.preventDefault(); return; }
  switch (c) {
    case 'Space': e.preventDefault(); togglePause(); break;
    case 'NumpadAdd': case 'Equal': case 'BracketRight': setSpeed(S.speed + 1); break;
    case 'NumpadSubtract': case 'Minus': case 'Slash': setSpeed(S.speed - 1); break;
    case 'KeyQ': if (canCommand()) setSel(S.units.filter(u => isMine(u) && u.type !== 'ars' && u.type !== 'fire')); break;
    case 'KeyH': { camPause(); const h = G.hq(S.player); centerOn(h.x, h.y, Math.max(cam.s, .3)); break; }
    case 'KeyX': if (sel.length) { G.stop(sel.filter(isMine)); flash('Stáť!'); } break;
    case 'KeyB': { const tb = document.querySelector('#tabs .tab[data-t="build"]'); if (tb) tb.click(); break; }
    case 'Escape': if (placing) { cancelPlacing(); break; } if (targeting) { targeting = null; cv.classList.remove('target'); } else { sel = []; selSector = null; refreshSel(true); } break;
  }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
function panKeys(dt) {
  if (!keys.size) return;
  camPause();
  const v = 700 * dt / cam.s;
  if (keys.has('KeyW') || keys.has('ArrowUp')) cam.y -= v;
  if (keys.has('KeyS') || keys.has('ArrowDown')) cam.y += v;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) cam.x -= v;
  if (keys.has('KeyD') || keys.has('ArrowRight')) cam.x += v;
  clampCam();
}

// ---------------- dock ----------------
const pane = $('pane'); let cards = [];
pane.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && pane.scrollWidth > pane.clientWidth) { pane.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
for (const t of document.querySelectorAll('#tabs .tab')) t.onclick = () => {
  tab = t.dataset.t; for (const o of document.querySelectorAll('#tabs .tab')) o.classList.toggle('on', o === t); buildPane();
};
const secName = id => (G.sec(id) || { name: id }).name;
function buildPane() {
  pane.textContent = ''; cards = []; if (!S) return;
  const me = S.player;
  if (tab === 'prod') {
    for (const type of G.ROSTER[me]) {
      const T = G.UT[type], b = el('button', 'card'); b.title = T.n + ': ' + T.d + (G.NOISY && G.NOISY.has(type) ? ' Hlučná jednotka: počas nočného kľudu (22–6) platí pokuty.' : '');
      const nm = el('div', 'nm'); nm.append(picCanvas(T.pic, me, 30, 18), el('span', null, T.n));
      const ds = el('div', 'ds'), ct = el('div', 'ct'), c1 = el('span'), c2 = el('span'); ct.append(c1, c2);
      const pr = el('div', 'prog'), q = el('span', 'q');
      b.append(nm, ds, ct, pr, q); b.onclick = () => clickProd(type);
      pane.append(b); cards.push({ k: 'p', b, ds, c1, c2, pr, q, type });
    }
  } else if (tab === 'build') {
    const list = (G.BROSTER && G.BROSTER[me]) || [];
    if (!list.length) { const b = el('div', 'card off'); b.append(el('div', 'nm', 'Stavby'), el('div', 'ds', 'Stavebný úrad ešte nevydal povolenie.')); pane.append(b); }
    for (const type of list) {
      const T = BT()[type] || { n: type }, b = el('button', 'card'); b.title = T.n + (T.d ? ': ' + T.d : '');
      const nm = el('div', 'nm'); nm.append(bIcon(type, me), el('span', null, T.n));
      const ds = el('div', 'ds'), ct = el('div', 'ct'), c1 = el('span'), c2 = el('span'); ct.append(c1, c2);
      b.append(nm, ds, ct); b.onclick = () => clickBuild(type);
      pane.append(b); cards.push({ k: 'b', b, ds, c1, c2, type });
    }
  } else if (tab === 'dec') {
    for (const d of G.DEC.filter(d => d.side === '*' || d.side === me)) {
      const b = el('button', 'card dec'); b.title = d.n + ': ' + d.d;
      const nm = el('div', 'nm', d.n), ds = el('div', 'ds'), ct = el('div', 'ct'), c1 = el('span'), c2 = el('span'); ct.append(c1, c2);
      const cdv = el('div', 'cdv');
      b.append(nm, ds, ct, cdv); b.onclick = () => clickDec(d);
      pane.append(b); cards.push({ k: 'd', b, ds, c1, c2, cdv, d });
    }
  } else {
    for (const sc of S.sectors) {
      const b = el('button', 'card sec'); b.title = sc.pw + ': ' + sc.pd;
      const own = el('span', 'own'), nm = el('div', 'nm'); nm.append(own, el('span', null, sc.name));
      const ds = el('div', 'ds', sc.pw + ': ' + sc.pd), ct = el('div', 'ct'), c1 = el('span', null, '+' + sc.inc.toFixed(1) + ' €/s'), c2 = el('span'); ct.append(c1, c2);
      b.append(nm, ds, ct); b.onclick = () => { centerOn(sc.x, sc.y, Math.max(cam.s, .3)); sel = []; selSector = sc; refreshSel(true); };
      pane.append(b); cards.push({ k: 's', b, own, c2, sc });
    }
  }
  refreshPane();
}
const txt = (e, v) => { if (e._t !== v) { e._t = v; e.textContent = v; } };
function refreshPane() {
  if (!S) return;
  const me = S.player, sd = S.side[me];
  for (const c of cards) {
    if (c.k === 'p') {
      const T = G.UT[c.type], cost = G.cost(me, c.type);
      const why = S.watch ? 'Režim sledovania' : G.canBuild(me, c.type) || (G.unitCount(me) >= G.CAP ? 'Dosiahnutý limit jednotiek' : null);
      c.b.classList.toggle('off', !!why || sd.money < cost);
      txt(c.ds, why || SHORT[c.type] || '');
      txt(c.c1, cost + ' €'); txt(c.c2, T.t + ' s');
      const n = sd.q.filter(q => q.type === c.type).length;
      txt(c.q, String(n)); c.q.style.display = n ? 'block' : 'none';
      let pr = 0; for (const q of sd.q.slice(0, G.LINES || 2)) if (q.type === c.type) pr = Math.max(pr, 1 - q.t / q.t0);
      c.pr.style.width = Math.round(100 * Math.max(0, Math.min(1, pr))) + '%';
    } else if (c.k === 'b') {
      const T = BT()[c.type] || {}, have = blist().filter(b => b.side === me && b.type === c.type && b.hp > 0).length;
      const why = S.watch ? 'Režim sledovania' : T.max && have >= T.max ? 'Max. ' + T.max + ' naraz' : null;
      c.b.classList.toggle('off', !!why || sd.money < (T.cost || 0));
      c.b.classList.toggle('on', !!placing && placing.type === c.type);
      txt(c.ds, why || BSHORT[c.type] || T.d || '');
      txt(c.c1, (T.cost || 0) + ' €'); txt(c.c2, (T.t || 0) + ' s' + (T.max ? ' · ' + have + '/' + T.max : have ? ' · ' + have + ' ks' : ''));
    } else if (c.k === 'd') {
      const d = c.d, avail = G.decAvail(me, d), cd = sd.cd[d.id] || 0, qOff = !!d.quiet && !G.quiet();
      c.b.classList.toggle('off', S.watch || !avail || qOff || cd > 0 || sd.money < d.cost || (d.id === 'train' && !!S.train));
      txt(c.ds, !avail ? 'Vyžaduje: ' + d.req.map(secName).join(' alebo ') : qOff ? G.QUIET_WHY : d.d);
      txt(c.c1, d.cost ? d.cost + ' €' : 'zadarmo');
      txt(c.c2, cd > 0 ? Math.ceil(cd) + ' s' : d.id === 'train' && S.train ? 'vlak ide' : d.target ? 'cieľ na mape' : 'hneď');
      c.cdv.style.transform = 'scaleX(' + (cd > 0 ? cd / d.cd : 0) + ')';
    } else {
      const o = c.sc.owner, col = o ? SIDE[o] : NEU;
      if (c.own._c !== col) { c.own._c = col; c.own.style.background = col; }
      txt(c.c2, o ? G.NAME[o] : 'neutrálny');
    }
  }
}
function clickProd(type) {
  if (!S || S.watch) return;
  const me = S.player, why = G.canBuild(me, type);
  if (why) return flash(why);
  if (G.unitCount(me) >= G.CAP) return flash('Dosiahnutý limit ' + G.CAP + ' jednotiek');
  if (S.side[me].money < G.cost(me, type)) return flash('Chýbajú peniaze v obecnej pokladnici');
  G.queue(me, type); refreshPane();
}
function clickBuild(type) {
  if (!S || S.watch) return;
  const me = S.player, T = BT()[type] || {};
  if (!G.build || !G.canPlace) return flash('Stavby zatiaľ nie sú dostupné');
  if (placing && placing.type === type) { cancelPlacing(); return; }
  const have = blist().filter(b => b.side === me && b.type === type && b.hp > 0).length;
  if (T.max && have >= T.max) return flash((T.n || 'Stavba') + ': max. ' + T.max + ' naraz');
  if (S.side[me].money < (T.cost || 0)) return flash('Chýbajú peniaze na stavbu');
  startPlacing(type);
}
function clickDec(d) {
  if (!S || S.watch) return;
  const me = S.player, sd = S.side[me];
  if (!G.decAvail(me, d)) return flash('Vyžaduje sektor: ' + d.req.map(secName).join(' alebo '));
  if ((sd.cd[d.id] || 0) > 0) return flash(d.n + ': ešte ' + Math.ceil(sd.cd[d.id]) + ' s');
  if (sd.money < d.cost) return flash('Chýbajú peniaze');
  if (d.id === 'train' && S.train) return flash('Na trati už je vlak');
  if (d.quiet && !G.quiet()) return flash(G.QUIET_WHY);
  if (d.target) { targeting = { id: d.id, r: d.target, n: d.n }; cv.classList.add('target'); return; }
  if (!G.useDec(me, d.id)) flash('Rozhodnutie sa nepodarilo použiť');
  refreshPane();
}

// ---------------- selection panel ----------------
let selKey = '';
const selBox = $('sel');
function refreshSel(force) {
  if (!S) { selBox.style.display = 'none'; return; }
  sel = sel.filter(u => u.hp > 0 && !u.dead && S.units.includes(u));
  if (sel.length) {
    const counts = {}; for (const u of sel) counts[u.type] = (counts[u.type] || 0) + 1;
    const key = 'u|' + Object.entries(counts).map(e => e.join(':')).join(',');
    if (key !== selKey || force) {
      selKey = key; selBox.textContent = '';
      selBox.append(el('h3', null, sel.length === 1 ? G.UT[sel[0].type].n : 'Vybrané jednotky: ' + sel.length));
      const chips = el('div', 'chips');
      for (const [type, n] of Object.entries(counts)) { const ch = el('span', 'chip'); ch.append(picCanvas(G.UT[type].pic, sel[0].side, 26, 16), el('span', null, n + '× ' + G.UT[type].n)); chips.append(ch); }
      selBox.append(chips);
      const hp = el('div'); hp.id = 'selhp'; hp.style.marginTop = '4px'; selBox.append(hp);
      if (sel.length === 1) selBox.append(el('div', null, G.UT[sel[0].type].d));
      if (canCommand()) {
        const row = el('div', 'row');
        const bStop = el('button', 'btn', 'Stop'); bStop.title = 'X'; bStop.onclick = () => G.stop(sel.filter(isMine));
        const bHome = el('button', 'btn', 'Domov'); bHome.onclick = () => { const h = G.hq(S.player); G.order(sel.filter(isMine), h.x, h.y, 'move'); };
        row.append(bStop, bHome);
        if (counts.ars) {
          const bB = el('button', 'btn', 'Podpáliť najbližšie auto');
          bB.onclick = () => { for (const u of sel.filter(u => u.type === 'ars' && isMine(u))) { const c = nearestEnemyCar(u.x, u.y, 1e9); if (c) G.orderBurn(u, c); else flash('Žiadne auto nablízku'); } };
          row.append(bB);
        }
        selBox.append(row);
      }
      selBox.style.display = 'block';
    }
    const avg = sel.reduce((a, u) => a + u.hp / G.UT[u.type].hp, 0) / sel.length;
    const h = $('selhp'); if (h) txt(h, 'Zdravie ' + Math.round(avg * 100) + ' %' + (sel.some(u => u.path) ? ' · v pohybe' : ''));
  } else if (selB) {
    const b = selB, T = BT()[b.type] || { n: b.type };
    if (!blist().includes(b) || !(b.hp > 0) || (b.side !== S.player && !S.watch && !b._v)) { selB = null; selKey = ''; selBox.style.display = 'none'; return; }
    const key = 'b|' + b.id + '|' + (b.done !== false);
    if (key !== selKey || force) {
      selKey = key; selBox.textContent = '';
      const h = el('h3'); h.append(bIcon(b.type, b.side)); h.firstChild.style.cssText = 'width:24px;height:24px;vertical-align:-5px;margin-right:6px'; h.append(document.createTextNode(T.n));
      selBox.append(h);
      selBox.append(el('div', null, (G.NAME[b.side] || '') + ' · ' + (T.d || BSHORT[b.type] || '')));
      const st = el('div'); st.id = 'selbst'; st.style.marginTop = '4px'; selBox.append(st);
      if (canCommand() && b.side === S.player && G.demolish) {
        const row = el('div', 'row'), bD = el('button', 'btn', 'Zbúrať');
        bD.onclick = () => { const m0 = S.side[b.side].money; G.demolish(b); selB = null; refreshSel(true); const back = Math.round(S.side[b.side].money - m0); flash('Zbúrané' + (back > 0 ? ' (+' + back + ' €)' : '')); };
        row.append(bD); selBox.append(row);
      }
      selBox.style.display = 'block';
    }
    const st = $('selbst');
    if (st) txt(st, 'Zdravie ' + Math.round(100 * b.hp / (T.hp || b.hp || 1)) + ' % · ' + (b.done === false ? 'Vo výstavbe ' + Math.round(100 * (b.prog || 0)) + ' %' : 'Hotovo'));
  } else if (selSector) {
    const sc = selSector, key = 's|' + sc.id + '|' + sc.owner;
    if (key !== selKey || force) {
      selKey = key; selBox.textContent = '';
      selBox.append(el('h3', null, sc.name));
      selBox.append(el('div', null, (sc.owner ? 'Vlastník: ' + G.NAME[sc.owner] : 'Neutrálny sektor') + ' · príjem +' + sc.inc.toFixed(1) + ' €/s' + (sc.hq ? ' · obecný úrad' : '')));
      const pw = el('div'); pw.style.marginTop = '4px'; pw.append(el('b', null, sc.pw + ': ')); pw.append(document.createTextNode(sc.pd)); selBox.append(pw);
      const pg = el('div'); pg.id = 'selprog'; pg.style.marginTop = '4px'; selBox.append(pg);
      selBox.style.display = 'block';
    }
    const pg = $('selprog');
    if (pg) txt(pg, 'Kontrola: ' + (sc.prog >= 0 ? G.NAME.R + ' ' + Math.round(sc.prog) : G.NAME.M + ' ' + Math.round(-sc.prog)) + ' %' + (sc.contest ? ' · boj o sektor!' : ''));
  } else if (selKey) { selKey = ''; selBox.style.display = 'none'; }
}

// ---------------- modals & events ----------------
function modal(o) {
  if (modalOpen) { modalQ.push(o); return; }
  modalOpen = true; menuOpen = !!o.menu; box = null; gesture = null;
  const mb = $('mbox'); mb.textContent = '';
  mb.append(el('h2', null, o.title));
  if (o.date) mb.append(el('div', 'date', o.date));
  for (const p of o.text || []) mb.append(el('p', null, p));
  const opts = el('div', 'opts');
  for (const op of o.options) {
    const b = el('button', 'btn'); b.append(document.createTextNode(op.label));
    if (op.small) b.append(el('small', null, op.small));
    b.onclick = () => { closeModal(); op.fn && op.fn(); };
    opts.append(b);
  }
  mb.append(opts);
  $('modal').style.display = 'grid';
  const f = opts.querySelector('button'); if (f) f.focus({ preventScroll: true });
}
function closeModal() { $('modal').style.display = 'none'; modalOpen = false; menuOpen = false; if (modalQ.length) modal(modalQ.shift()); }
function stamp() {
  const d = new Date(2026, 11, S.day), h = Math.floor(S.hour), m = Math.floor((S.hour - h) * 60);
  const full = ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'][d.getDay()];
  return full.charAt(0).toUpperCase() + full.slice(1) + ' ' + d.getDate() + '. decembra 2026, ' + h + ':' + String(m).padStart(2, '0');
}
const revealArs = t => { for (const u of S.units) if (u.type === 'ars') u.reveal = Math.max(u.reveal, t); };
function intro() {
  const me = S.player;
  if (me === 'R') modal({
    title: 'Vojna o Žitný ostrov', date: 'Utorok 1. decembra 2026, 15:30',
    text: ['Obecné zastupiteľstvo Rovinky schválilo uznesenie č. 1/2026: Miloslavov si to vyžiadal. Kto presne a čím, sa už nepamätá, ale hlasovanie bolo jednomyseľné.',
      'Máme gang tínedžerov na lacných čínskych kolobežkách, vajcia, delobuchy, jedného veľmi podozrivého pána so zapaľovačom a 180-ročný platan za obecným úradom. O 16:30 bude tma.',
      'Pozor: trať Bratislava – Komárno vedie presne medzi obcami. Vlaky nezastavujú pre nikoho.',
      'Walter proti Walterovi: Rovinka sa kedysi volala Waltersdorf a statky, z ktorých vznikol Miloslavov, patrili Rudolfovi Wienerovi Walterovi. Náhoda? Historici hovoria áno.'],
    options: [{ label: 'Do boja!', small: 'Ľavý klik vyberá, pravý posiela. Sektory dávajú superschopnosti.' },
      { label: 'Ukáž mi Miloslavov', small: 'Kamera sa presunie k nepriateľskému úradu.', fn: () => { const h = G.hq('M'); centerOn(h.x, h.y, .3); } }]
  });
  else modal({
    title: 'Rovinka vyhlásila vojnu', date: 'Utorok 1. decembra 2026, 15:30',
    text: ['Podľa obecného rozhlasu majú v Rovinke tínedžerov na kolobežkách, vajcia, delobuchy a niekoho s veľmi podozrivým zapaľovačom. Na parkovisku pred Lidlom už vraj zbierajú vozíky na barikády.',
      'Miloslavov má jazdecký areál Anna majer, šermiarsku halu, hasičov zo Šamorína a Senca, kamery v Alžbetinom Dvore a developerov, ktorí stavajú rýchlejšie, ako ich stihne niekto dobyť.',
      'Pozor: trať Bratislava – Komárno vedie presne medzi obcami. Na priecestí v Miloslavove sa na červenú nechodí.',
      'Walter proti Walterovi: Rovinka sa kedysi volala Waltersdorf a statky, z ktorých vznikol Miloslavov, patrili Rudolfovi Wienerovi Walterovi. Náhoda? Historici hovoria áno.'],
    options: [{ label: 'Brániť Alžbetin Dvor!', small: 'Ľavý klik vyberá, pravý posiela. Sektory dávajú superschopnosti.' },
      { label: 'Ukáž mi Rovinku', small: 'Kamera sa presunie k nepriateľskému úradu.', fn: () => { const h = G.hq('R'); centerOn(h.x, h.y, .3); } }]
  });
}
// Lore events from real local news (each once; modals at least 40 s apart; in watch mode they become news)
const pay = (side, n) => { S.side[side].money = Math.max(0, S.side[side].money - n); };
const LORE = [
  { id: 'strcka', side: 'R', t: 115, title: 'Potápači v Štrčke',
    text: ['Dobrovoľní potápači a hasiči po prvý raz vyčistili dno jazierka Štrčka. Vylovili vrecia fliaš a plechoviek, gauč, stoličky, rybárske prúty, matrace aj pneumatiky z traktora.', 'Kto tam vlastne býval? A neprenajmeme gauč armáde?'],
    news: 'Potápači v Štrčke vylovili gauč, stoličky aj pneumatiky z traktora.',
    opts: [{ label: 'Zaplatiť potápačov', small: '−40 €, +4 morálka (gauč ide na obecný úrad)', fn: () => { pay('R', 40); G.mor('R', 4); } },
      { label: 'Nechať tak', small: '−2 morálka (v jazere sa radšej nekúpať)', fn: () => G.mor('R', -2) }] },
  { id: 'dialnica', side: '*', t: 140, title: 'Diaľnica duchov',
    news: 'Spomienka na rok 2020: D4 pri Rovinke vyzerala hotová, ale jazdili po nej len stavbári. Motoristi sa pozerali spoza plota.' },
  { id: 'prvaci', side: 'M', t: 115, title: 'Prváci prichádzajú',
    text: ['Žiakov v Miloslavove je za osem rokov desaťkrát viac. Firma, ktorá mala dostavať školu, odstúpila. Zborovňa v jedálni je odteraz 1.B a z kultúrneho domu je škôlka.', 'Prváci sa nepýtajú, či je vojna. Pýtajú sa, kde budú sedieť.'],
    news: 'Miloslavov rieši prvákov: zo zborovne je trieda, z kultúrneho domu škôlka.',
    opts: [{ label: 'Kontajnerová škola', small: '−80 €, +4 morálka', fn: () => { pay('M', 80); G.mor('M', 4); } },
      { label: 'Trieda v zborovni', small: 'Zadarmo, −3 morálka (učitelia sedia na chodbe)', fn: () => G.mor('M', -3) }] },
  { id: 'zastavka', side: 'R', t: 160, title: 'Zastávka na odstrel',
    text: ['Plán modernizácie trate Bratislava – Komárno ráta so zrušením zastávky Rovinka. Cestujúci majú chodiť do Nových Košarísk v Dunajskej Lužnej.', 'Ministerstvo zistilo, že na zastávke nikto nečaká. Obec zistila, že k nej nevedie poriadny chodník.'],
    news: 'Plán modernizácie trate ráta so zrušením zastávky Rovinka. Obec spisuje petíciu.',
    opts: [{ label: 'Petícia!', small: '−30 €, +3 morálka', fn: () => { pay('R', 30); G.mor('R', 3); } },
      { label: 'Súhlasiť', small: '+60 €, ale sektor Zastávka Rovinka už do konca hry nič nezarobí', fn: () => { S.side.R.money += 60; G.closeStopR(); } }] },
  { id: 'desat', side: 'M', t: 160, title: 'Desaťnásobok',
    text: ['V roku 1991 mal Miloslavov 707 obyvateľov. Na konci roka 2025 ich bolo 7 005. Dravce z okolitých polí to zaznamenali ako prvé.', 'Developer ponúka ďalšiu ulicu. Aj s poplatkom do obecnej kasy.'],
    news: 'Miloslavov: zo 707 obyvateľov na 7 005. Dravce si to všimli prvé.',
    opts: [{ label: 'Ďalšia ulica', small: '+100 € (poplatky od developera), −2 morálka (dravce odlietajú)', fn: () => { S.side.M.money += 100; G.mor('M', -2); } },
      { label: 'Stavebná uzávera', small: '+3 morálka', fn: () => G.mor('M', 3) }] },
  { id: 'mumap', side: 'R', t: 205, title: '22. miesto na Slovensku',
    text: ['V rebríčku kvality života obcí od NKÚ je Rovinka 22. z 2 924 a prvá v okrese Senec. Senec je 703. Dunajská Lužná 131.', 'Miloslavov sa v článku vôbec nespomína. Náhoda?'],
    news: 'Rovinka je v rebríčku kvality života 22. na Slovensku. Miloslavov v článku chýba.',
    opts: [{ label: 'Vyvesiť na úrad', small: '+5 morálka', fn: () => G.mor('R', 5) },
      { label: 'Poslať Miloslavovu pohľadnicu', small: '−20 €, Miloslavov −3 morálka', fn: () => { pay('R', 20); G.mor('M', -3); } }] },
  { id: 'ping', side: 'M', t: 205, title: 'Petičný ping-pong',
    text: ['Obyvatelia podali petíciu kvôli zápachu z fabriky. Okresný úrad odpísal, že meranie ovzdušia nie je v jeho kompetencii, časť poslal ďalej a dodal, že obmedziť prevádzku môže len krajský úrad.', 'Zápach medzitým pokračuje.'],
    news: 'Petícia proti zápachu putuje medzi úradmi: „Nie je to v našej kompetencii.“',
    opts: [{ label: 'Podať znova', small: '−20 €, 50 % šanca na +5 morálky', fn: () => { pay('M', 20); if (Math.random() < .5) { G.mor('M', 5); G.news('Petícia konečne dorazila na správny úrad. Miloslavov oslavuje.', 'M', 'Petícia'); } else G.news('Petícia sa vrátila s pečiatkou „postúpené“. Opäť.', 'M', 'Petícia'); } },
      { label: 'Rezignovať', small: '−2 morálka', fn: () => G.mor('M', -2) }] },
  { id: 'hasici', side: '*', t: 235, title: 'Hasiči v akcii',
    news: 'Dobrovoľní hasiči z Rovinky hlásia bežný týždeň: povodne, sršne, mačky na stromoch a ježkovia v studniach.' },
  { id: 'polievka', side: 'R', t: 250, title: 'Polievková diplomacia',
    text: ['Rovinčanský guláš má za sebou desiaty ročník, na hody sa varí fazuľovica a na Vianoce kapustnica. V Rovinke sa spory neriešia v zastupiteľstve, ale v kotlíku.', 'Ktorý kotlík dnes pôjde na front?'],
    news: 'V Rovinke sa varí: guláš, fazuľovica aj kapustnica. Spory sa riešia v kotlíku.',
    opts: [{ label: 'Guláš', small: 'Všetky vlastné jednotky +20 % útok na 60 s', fn: () => { S.side.R.buff.soup = 60; } },
      { label: 'Kapustnica', small: 'Všetky vlastné jednotky sa vyliečia o 40 %', fn: () => { for (const u of S.units) if (u.side === 'R') u.hp = Math.min(G.UT[u.type].hp, u.hp + G.UT[u.type].hp * .4); } }] }
];
function lore(F) {
  for (const e of LORE) {
    const k = 'lore_' + e.id;
    if (F[k] || S.t < e.t) continue;
    if (!S.watch && e.side !== '*' && e.side !== S.player) { F[k] = 1; continue; }
    const asModal = e.opts && !S.watch;
    if (asModal && S.t - (F.lastEvT || 0) < 40) continue;
    F[k] = 1;
    if (!asModal) { G.news(e.news, e.side === '*' ? 'T' : e.side, e.title); continue; }
    F.lastEvT = S.t;
    modal({ title: e.title, date: stamp(), text: e.text, options: e.opts });
    return;
  }
}
G.forceLore = id => { const e = LORE.find(x => x.id === id); if (!e || !S) return; S.flags['lore_' + id] = 1; if (!e.opts || S.watch) G.news(e.news, e.side === '*' ? 'T' : e.side, e.title); else modal({ title: e.title, date: stamp(), text: e.text, options: e.opts }); };
G.events = function () {
  const S = G.S; if (!S) return; const F = S.flags;
  if (!F.quiet1 && G.quiet && G.quiet()) {
    F.quiet1 = 1; F.lastEvT = S.t;
    if (S.watch) G.news('Je 22:00, začína nočný kľud. Traktory, bagre, hasiči a Čmeliak platia pokuty a budia susedov.', 'T', 'Nočný kľud');
    else {
      const me = S.player;
      modal({
        title: 'Nočný kľud', date: stamp(),
        text: ['Podľa VZN obce platí od 22:00 do 6:00 nočný kľud. Hlučné jednotky (traktor, bager, hasiči, Čmeliak) za každú minútu jazdy platia pokuty a budia susedov. Keď budia tých nepriateľských, klesá morálka nepriateľa.',
          'V neďalekej Dunajskej Lužnej sa medzitým noví susedia z Bratislavy sťažujú na kostolné zvony, ktoré tam zvonia od nepamäti, na psov, sliepky aj prasatá. Dedina je však dedina.'],
        options: [{ label: 'Prísne dodržiavať VZN', small: 'Žiadne pokuty a vlastní susedia spia, ale hlučné jednotky sú v noci o 40 % pomalšie', fn: () => { S.side[me].vzn = 'strict'; } },
          { label: 'Ignorovať VZN', small: 'Plná rýchlosť, ale dvojnásobné pokuty', fn: () => { S.side[me].vzn = 'ignore'; } }]
      });
    }
  }
  if (F.night1 && F.hist) lore(F);
  if (!F.night1 && G.night() > .6) {
    F.night1 = 1; F.lastEvT = S.t;
    if (S.watch) G.news('V Rovinke sa zotmelo. Na poľných cestách bzučia lacné elektromotory.', 'R', 'Po zotmení');
    else if (S.player === 'R') modal({
      title: 'Po zotmení', date: stamp(),
      text: ['Je tma ako vo vreci. Maskovaní mladíci v kapucniach a helmách vyťahujú kolobežky. Rodičia si myslia, že sú na krúžku robotiky.'],
      options: [{ label: 'Vajcia do batohov!', small: '2 kolobežky zadarmo pri obecnom úrade', fn: () => { const h = G.hq('R'); for (let i = 0; i < 2; i++) G.spawn('R', 'scoot', h.x + (Math.random() - .5) * 120, h.y + (Math.random() - .5) * 120); } },
        { label: 'Delobuchy!', small: 'Delobuchová noc je hneď pripravená (keď držíte Zásihlie)', fn: () => { S.side.R.cd.crack = 0; } }]
    });
    else modal({
      title: 'V Rovinke sa zotmelo', date: stamp(),
      text: ['Susedia hlásia bzučanie lacných elektromotorov na poľných cestách. V skupinovom chate Alžbetinho Dvora koluje rozmazaná fotka postavy v kapucni.'],
      options: [{ label: 'Zvýšiť hliadky', small: 'Všetci podpaľači odhalení na 15 s', fn: () => revealArs(15) },
        { label: 'Zamknúť autá', small: '+2 morálka', fn: () => G.mor('M', 2) }]
    });
  }
  if (!F.hist && S.t > 70) {
    F.hist = 1; F.lastEvT = S.t;
    if (S.watch) G.news('V Rovinke sa opäť hovorí o návrate k názvu Štefánikovce (1947–1960).', 'R', 'Z histórie');
    else if (S.player === 'R') modal({
      title: 'Návrat k názvu Štefánikovce?', date: stamp(),
      text: ['Obec vznikla zlúčením Dolnej a Hornej Čely, v rokoch 1947 – 1960 sa volala Štefánikovce a až potom Rovinka. Poslanec navrhuje vrátiť historický názov, vraj to znie vojenskejšie.'],
      options: [{ label: 'Áno, Štefánikovce!', small: '+6 morálka, −50 € (nové tabule)', fn: () => { G.mor('R', 6); S.side.R.money = Math.max(0, S.side.R.money - 50); } },
        { label: 'Nie, Rovinka znie lepšie', small: '+40 € (ušetrené na tabuliach)', fn: () => { S.side.R.money += 40; } }]
    });
    else modal({
      title: 'Štvrtok na Ostrove chce svoje pozemky späť', date: stamp(),
      text: ['Miloslavov vznikol v roku 1936 z časti obce Štvrtok na Ostrove. Susedia z východu práve objavili starú katastrálnu mapu a pýtajú si Alžbetin Dvor naspäť. Aj s novostavbami.'],
      options: [{ label: 'Zaplatiť odstupné', small: '−80 €, +3 morálka', fn: () => { S.side.M.money = Math.max(0, S.side.M.money - 80); G.mor('M', 3); } },
        { label: 'Odmietnuť', small: '−3 morálka', fn: () => G.mor('M', -3) }]
    });
  }
};
G.flagEvent = function (kind) {
  const S = G.S; if (!S || kind !== 'carBurn' || S.flags.car1) return;
  S.flags.car1 = 1; S.flags.lastEvT = S.t;
  if (S.watch) { G.news('Prvý požiar elektromobilu na Slovensku? Internet má jasno, hasiči nie: auto nebolo na nabíjačke.', 'M', 'Požiar'); return; }
  if (S.player === 'M') modal({
    title: 'Prvý požiar elektromobilu na Slovensku?!', date: stamp(),
    text: ['V Alžbetinom Dvore v noci horelo auto pred rodinným domom. Sociálne siete majú jasno: elektromobily sú časované bomby a pod článkom je 4 000 komentárov.',
      'Hasiči si však všimli, že auto nebolo pripojené k nabíjačke…'],
    options: [{ label: 'Môžu za to elektromobily!', small: '+4 morálka, −60 € (diskusia v komentároch je drahá)', fn: () => { G.mor('M', 4); S.side.M.money = Math.max(0, S.side.M.money - 60); } },
      { label: 'Pozrime kamerové záznamy', small: '−40 €, všetci podpaľači odhalení na 30 s', fn: () => { S.side.M.money = Math.max(0, S.side.M.money - 40); revealArs(30); } }]
  });
  else modal({
    title: 'Vlna nenávisti voči elektromobilom', date: stamp(),
    text: ['Na sociálnych sieťach vlna nenávisti voči elektromobilom. Podpaľača zatiaľ nikto nehľadá.'],
    options: [{ label: 'Výborne', small: '+3 morálka', fn: () => G.mor('R', 3) }]
  });
};
function gameOver() {
  const w = S.over, l = G.other(w), st = S.stats;
  if (cine && S.watch) {
    G.news(G.NAME[l] + ' ' + (l === 'R' ? 'kapitulovala' : 'kapituloval') + '. O chvíľu začne ďalšia bitka.', w, 'Koniec');
    S.flags.overCine = 1;
    const done = S; setTimeout(() => { if (cine && S === done && !startVisible()) startGame(done.player, done.diff, true); }, 8000);
    return;
  }
  const g = (side, f, m) => side === 'R' ? f : m;
  const lines = [G.NAME[l] + g(l, ' kapitulovala', ' kapituloval') + '. Morálka klesla na nulu.',
    'Zničené jednotky: ' + G.NAME.R + ' ' + st.R.kills + ', ' + G.NAME.M + ' ' + st.M.kills + '. Podpálené autá: ' + st.R.cars + '.',
    'Trvanie: ' + (S.day - 1) + ' d ' + Math.floor(S.hour) + ' h herného času.'];
  if (S.qstats && (S.qstats.R.fines + S.qstats.M.fines) >= 1) lines.push('Pokuty za rušenie nočného kľudu: ' + G.NAME.R + ' ' + Math.round(S.qstats.R.fines) + ' €, ' + G.NAME.M + ' ' + Math.round(S.qstats.M.fines) + ' €.');
  if (S.watch) modal({ title: G.NAME[w] + g(w, ' vyhrala', ' vyhral'), date: stamp(), text: lines, options: [{ label: 'Ďalšia bitka AI', fn: () => startGame(S.player, S.diff, true) }, { label: 'Hlavné menu', fn: showStart }, { label: 'Pozrieť mapu' }] });
  else modal({
    title: w === S.player ? 'Víťazstvo!' : 'Porážka', date: stamp(),
    text: [w === S.player ? G.NAME[l] + g(l, ' podpísala', ' podpísal') + ' kapituláciu na obecnom úrade. Starosta žiada len jedno: vrátiť kolobežky.' : 'Obecný úrad padol. ' + G.NAME[w] + ' už vymieňa tabule na vjazde do obce.'].concat(lines.slice(1)),
    options: [{ label: 'Hrať znova', small: 'Späť na výber strany', fn: showStart }, { label: 'Pozrieť mapu', small: 'Bojisko zostane zobrazené' }]
  });
}
function help() {
  modal({
    title: 'Ako sa hrá', menu: true,
    text: ['Ľavý klik vyberie jednotku, ťahaním vyberieš viac, dvojklik vyberie všetky rovnakého typu. Pravý klik pošle jednotky (cestou bojujú), Ctrl + pravý klik = presun bez boja. Pravý klik bez výberu nastaví zhromaždisko pre nové jednotky.',
      'Posun: pravé alebo prostredné ťahanie, WASD alebo šípky. Zoom: koliesko. Medzerník pauza, 1–5 rýchlosť, Q celá armáda, H obecný úrad, X stop, Esc zrušiť. Ctrl+číslo uloží skupinu, Shift+číslo ju vyberie.',
      'C = kino režim (iba hra, bez rozhrania). Kamera sama hľadá boje, horiace autá a vlaky; koniec C alebo Esc.',
      'Podpaľač: vyber ho a klikni pravým na auto v Miloslavove. V noci ho takmer nevidno, cez deň ho môžu vidieť susedia.',
      'Stavby (karta Stavby alebo B): vyber stavbu a klikni na mapu. Barikády blokujú cestu, posedy vidia ďaleko, chatka je predsunutá základňa, veže strieľajú. Shift položí ďalšiu, Esc alebo pravý klik zruší. Na dotyku ťukni na miesto a potom ešte raz na potvrdenie. Pravý klik jednotkami na nepriateľskú stavbu = útok.',
      'Lietajúce jednotky (drony, Čmeliak) letia priamo, vlak ich nezrazí a sektory obsadzovať nevedia. Zostrelia ich len jednotky s protivzdušnou obranou: sokoliar, kolobežkári s vajcami, hasiči, polícia a drony. Čmeliaka stavia ten, kto drží družstvo v Pustej Alžbete.',
      'Nočný kľud (22:00–6:00): hlučné jednotky (traktor, bager, hasiči, Čmeliak) platia pokuty a budia susedov, čo znižuje morálku. Sťažnosť na hluk ich v tvojom okolí zastaví na 12 s.',
      'Na dotyku: ťuk vyberie, ťuk na mapu pošle, ťahanie posúva, dvoma prstami približuješ. Tlačidlo Výber prepne ťahanie na výber.'],
    options: [{ label: 'Späť', fn: openMenu }]
  });
}
function openMenu() {
  if (!S) return;
  modal({
    title: 'Menu', menu: true, text: [],
    options: [{ label: 'Pokračovať' }, { label: 'Ako sa hrá', fn: help },
      { label: 'Zvuk: ' + (muted ? 'vypnutý' : 'zapnutý'), fn: () => { muted = !muted; ensureAudio(); openMenu(); } },
      { label: 'Kino režim', small: 'Iba hra, bez rozhrania; kamera sa hýbe sama (C, koniec C alebo Esc)', fn: () => setCine(true) },
      { label: 'Nová hra', small: 'Rozohraná vojna sa stratí', fn: showStart }]
  });
}
$('menuBtn').onclick = openMenu;

// ---------------- sound ----------------
let actx = null;
function ensureAudio() { try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (_) { actx = null; } }
G.sfx = function (name) {
  if (muted || !actx || actx.state !== 'running') return;
  try {
    const t = actx.currentTime, out = actx.createGain(); out.connect(actx.destination);
    if (name === 'horn') {
      const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(out);
      const tones = [[0, .55, [311, 370]], [.68, 1.35, [277, 330]]];
      out.gain.value = .07;
      for (const [a, b, fs] of tones) for (const f of fs) {
        const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sawtooth'; o.frequency.value = f;
        g.gain.setValueAtTime(0, t + a); g.gain.linearRampToValueAtTime(1, t + a + .04); g.gain.setValueAtTime(1, t + b - .08); g.gain.linearRampToValueAtTime(0, t + b);
        o.connect(g); g.connect(lp); o.start(t + a); o.stop(t + b + .05);
      }
    } else if (name === 'bang') {
      const n = actx.sampleRate * .3, buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) { const k = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 3) * (Math.random() < .02 ? 1 : .6); }
      const src = actx.createBufferSource(); src.buffer = buf; const hp = actx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
      out.gain.value = .25; src.connect(hp); hp.connect(out); src.start(t);
    }
  } catch (_) { }
};

// ---------------- start screen & game lifecycle ----------------
let pickSide = 'R', pickDiff = 1;
try { const p = JSON.parse(localStorage.getItem('rvm-pref') || '{}'); if (p.side === 'R' || p.side === 'M') pickSide = p.side; if (p.diff >= 0 && p.diff <= 2) pickDiff = p.diff; } catch (_) { }
function syncPick() {
  $('pickR').classList.toggle('on', pickSide === 'R'); $('pickM').classList.toggle('on', pickSide === 'M');
  for (const b of $('diff').children) b.classList.toggle('on', +b.dataset.d === pickDiff);
}
$('pickR').onclick = () => { pickSide = 'R'; syncPick(); };
$('pickM').onclick = () => { pickSide = 'M'; syncPick(); };
for (const b of $('diff').children) b.onclick = () => { pickDiff = +b.dataset.d; syncPick(); };
$('go').onclick = () => { ensureAudio(); startGame(pickSide, pickDiff, false); };
$('watch').onclick = () => { ensureAudio(); startGame(pickSide, pickDiff, true); };
$('cineBtn').onclick = () => { ensureAudio(); startGame(pickSide, pickDiff, true); setCine(true); };
syncPick();

function showStart() {
  setCine(false);
  $('start').style.display = 'grid'; targeting = null; placing = null; sel = []; selSector = null; selB = null; refreshSel(true);
}
function afterLoad() {
  S = G.S; sel = []; selSector = null; selB = null; targeting = null; placing = null; flashMsg = null; box = null; gesture = null; cv.classList.remove('target');
  acam.next = 0; acam.fly = null; acam.hold = null; acam.last = null; acam.pause = 0;
  for (const k in groups) delete groups[k];
  for (const k in hudC) delete hudC[k];
  newsBox.textContent = ''; newsItems.length = 0;
  terr = null; buildTerr(); staticKey = '';
  setSides(); $('start').style.display = 'none';
  const a = G.hq('R'), b = G.hq('M');
  centerOn((a.x + b.x) / 2, (a.y + b.y) / 2, vw / 7600);
  buildPane(); refreshSel(true); updateHUD();
}
function startGame(side, diff, watch) {
  try { localStorage.setItem('rvm-pref', JSON.stringify({ side, diff })); } catch (_) { }
  modalQ.length = 0; if (modalOpen) closeModal(); modalQ.length = 0;
  G.newState(side, diff, watch);
  afterLoad();
  if (!watch) intro();
  else G.news('Sleduješ bitku AI proti AI. Rýchlosť môžeš meniť vpravo hore.', 'T', 'Pozorovateľ');
}

// ---------------- main loop ----------------
let last = performance.now();
function loop(t) {
  now = t; const rdt = Math.min(.1, Math.max(0, (t - last) / 1000)); last = t;
  if (S && S !== G.S) S = G.S;
  let gdt = 0; // game seconds simulated this frame (0 while paused)
  if (S && !modalOpen && !startVisible() && !S.over) {
    let acc = rdt * (SPEEDS[S.speed] || 0);
    while (acc > 1e-6 && !modalOpen && !S.over) { const d = Math.min(1 / 30, acc); G.step(d); acc -= d; gdt += d; }
  }
  updateMotion(gdt);
  if (S) fxCall('FX', 'update', rdt, gdt, fxEnv);
  if (S && S.terrDirty) { S.terrDirty = false; buildTerr(); }
  if (!modalOpen) panKeys(rdt);
  cineCam(rdt);
  try { render(); } catch (e) { if (!loop.err) { loop.err = 1; console.error(e); } }
  if (S) {
    if (frame % 3 === 0) drawMini();
    if (frame % 15 === 0) checkTrainNear();
    if (frame % 15 === 1) { refreshPane(); refreshSel(false); }
    if (frame % 4 === 0) updateTip();
    updateHUD(); updateBanner(); drainNews();
    if (S.over && !S.flags.overShown && !modalOpen) { S.flags.overShown = 1; gameOver(); }
  } else if (frame % 10 === 0) drawMini();
  requestAnimationFrame(loop);
}

function boot(data) {
  if (data && data.v === 1) {
    try { G.restore(data); afterLoad(); }
    catch (e) { console.warn('restore failed', e); showStart(); }
  } else showStart();
  requestAnimationFrame(loop);
}
function init() {
  try { G.buildBitmap(); G.buildGrid(); }
  catch (e) { $('load').textContent = 'Mapu sa nepodarilo načítať: ' + e.message; console.error(e); return; }
  mainX = (MAP.xings || []).map(([x, y]) => { const [s, d] = G.railProject(x, y); return d < 40 ? [x, y, G.railAt(s)[2]] : null; }).filter(Boolean);
  $('load').style.display = 'none';
  resize();
  cam.s = minS() * 1.15; clampCam();
  try { window.claude?.hot?.snapshot?.(() => G.snapshot()); } catch (_) { }
  const hot = window.claude?.hot;
  if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
}
setTimeout(init, 30);
}
