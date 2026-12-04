'use strict';
// fx.js — G.FX: gunfire, explosions, fire, smoke, debris, ground decals, lights, screen shake.
// Purely cosmetic: uses Math.random only and never changes gameplay state (the one exception is the
// agreed `f._fx` mark on S.fx entries it has consumed). All sprites are pre-rendered once.
(function () {
const G = window.G;
const PI = Math.PI, TAU = PI * 2, rnd = Math.random;
const R = (a, b) => a + (b - a) * rnd();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sm = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const pick = a => a[(rnd() * a.length) | 0];
const KMIN = .5, CAP = 1900, AIRPX = 11, FS = 2.1;
// effects are exaggerated against the map (unit counters are ~30 px whatever the zoom): local offsets/sizes use
// kOf(s) px per metre; lights and decals tied to real objects (cars, spray area) use the physical scale
const kOf = s => Math.pow(s < KMIN ? KMIN : s, .8) * FS;
const kPhys = s => s < KMIN ? KMIN : s;

// particle types / layers / palettes
const SMK = 0, FIRE = 1, GLOW = 2, SPK = 3, EMB = 4, CHK = 5, DROP = 6, FTH = 7, MUZ = 8;
const LOW = 0, AIR = 1;
const BLK = 0, GRY = 1, LGT = 2, DST = 3, STM = 4, TOX = 5, MUD = 6, WARM = 7; // smoke families (WARM: fire-lit underside, additive)
const GW = 0, GY = 1, GO = 2, GR = 3, GB = 4;                             // glow colours
const SPC = ['#fff3d2', '#ffcf70', '#ff9436', '#c9dcff'];                 // spark colours: white-hot, yellow, orange, electric
const LV = [1, .8, .62, .47, .35];                                        // night shading levels for lit (non-emissive) stuff
const SIDEC = { R: '#2f6fd0', M: '#c8372d' };
const SCRAP = ['#2b2a27', '#3d3b37', '#55524c', '#1c1b19', '#4a3f33', '#62605a'];
const VCOL = {
  trac: ['#3d6b2c', '#2e5222', '#7a2e1e', '#2a2a26'], bager: ['#d4a020', '#b8871a', '#2b2b28', '#6d6e68'],
  police: ['#e6e8ea', '#2d4e9a', '#1c1c1c', '#9aa3a8'], fire: ['#b8231c', '#d9d9d6', '#262626', '#8f1a14'],
  kotlik: ['#2a2a2a', '#6b3b1f', '#8b8b8b', '#4a2a16'], cmel: ['#d8c84a', '#e9e9e2', '#3a3a36', '#7a7a70'],
  drone: ['#e6e6e6', '#2a2a2a', '#8a8a8a'], realdron: ['#f0f0f0', '#333333', '#b0b0b0']
};
const WOODC = ['#6b4a2a', '#8a6238', '#4a3420', '#a37a4a', '#5a3d22'];
const METALC = ['#9aa3a8', '#6e767b', '#c0c6ca', '#4d5357'];

// ---------------- sprites (built once) ----------------
let SP = null;
function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function noise(seed) {
  const r = rng(seed), p = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const h = (x, y) => p[p[x & 255] + (y & 255)] / 255;
  const vn = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y, o) => { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x * f + i * 17.3, y * f + i * 9.1); n += a; f *= 2.03; a *= .5; } return s / n; };
}
function imgSprite(W, H, fn) {
  const c = cnv(W, H), g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data, o = [0, 0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    o[3] = 0; fn((x + .5) / W * 2 - 1, (y + .5) / H * 2 - 1, x, y, o);
    if (o[3] <= 0) continue;
    const i = (y * W + x) * 4; d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = o[3];
  }
  g.putImageData(im, 0, 0); return c;
}
// lumpy volumetric puff density (cauliflower outline + internal billows)
function puffDensity(N, seed, lump, con) {
  const fb = noise(seed), D = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (x + .5) / N * 2 - 1, dy = (y + .5) / N * 2 - 1, r = Math.hypot(dx, dy);
    const n = fb(dx * 1.6 + 5, dy * 1.6 + 5, 3), n2 = fb(dx * 4.2 + 11, dy * 4.2 + 3, 3);
    const rr = r / (.5 + .5 * n);
    let d = 1 - sm(.25, 1, rr); d *= (1 - lump) + lump * clamp(con ? (n2 - .3) * con : n2 * 1.35, 0, 1);
    D[y * N + x] = clamp(d, 0, 1);
  }
  return D;
}
function puffSprite(D, N, rgb, L) {
  const c = cnv(N, N), g = c.getContext('2d'), im = g.createImageData(N, N), d = im.data;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, a = D[i]; if (a <= .004) continue;
    const up = y >= 3 ? D[i - 3 * N] : 0, dn = y < N - 3 ? D[i + 3 * N] : 0;
    const sh = clamp(1 + 1.5 * (a - up) - .9 * (a - dn) * .5 - .25 * (y / N - .5), .55, 1.32) * L;
    d[i * 4] = Math.min(255, rgb[0] * sh); d[i * 4 + 1] = Math.min(255, rgb[1] * sh); d[i * 4 + 2] = Math.min(255, rgb[2] * sh);
    d[i * 4 + 3] = Math.pow(a, 1.15) * 255;
  }
  g.putImageData(im, 0, 0); return c;
}
const FPAL = [[0, 40, 8, 2], [.2, 150, 35, 8], [.38, 225, 85, 18], [.55, 255, 145, 40], [.72, 255, 200, 95], [.86, 255, 236, 172], [1, 255, 252, 236]];
function firePal(t, o) {
  t = clamp(t, 0, 1);
  for (let i = 1; i < FPAL.length; i++) if (t <= FPAL[i][0]) {
    const a = FPAL[i - 1], b = FPAL[i], k = (t - a[0]) / (b[0] - a[0]);
    o[0] = a[1] + (b[1] - a[1]) * k; o[1] = a[2] + (b[2] - a[2]) * k; o[2] = a[3] + (b[3] - a[3]) * k; return o;
  }
  o[0] = 255; o[1] = 252; o[2] = 236; return o;
}
function tongueDensity(W, H, seed) {
  const fb = noise(seed), D = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x + .5) / W * 2 - 1, v = (y + .5) / H * 2 - 1, vv = (v + 1) / 2;
    let wp = .1 + .8 * Math.pow(vv, .75); if (vv > .74) wp *= Math.sqrt(Math.max(0, 1 - ((vv - .74) / .26) ** 2));
    const n = fb(u * 1.4 + 3, v * 2.4 + 7, 3);
    const uu = u + (n - .5) * .9 * (1 - vv);
    let d = 1 - sm(.2, 1, Math.abs(uu) / Math.max(.02, wp));
    d *= .55 + .6 * fb(u * 3.5 + 9, v * 4.5 + 1, 2);
    D[y * W + x] = clamp(d, 0, 1);
  }
  return D;
}
function fireSprite(D, W, H, T) {
  const c = cnv(W, H), g = c.getContext('2d'), im = g.createImageData(W, H), d = im.data, o = [0, 0, 0];
  for (let i = 0; i < W * H; i++) {
    const a = D[i]; if (a <= .004) continue;
    firePal(T * (.42 + .62 * a), o);
    d[i * 4] = o[0]; d[i * 4 + 1] = o[1]; d[i * 4 + 2] = o[2];
    d[i * 4 + 3] = clamp(Math.pow(a, 1.25) * (.3 + .7 * Math.min(1, T * 1.5)), 0, 1) * 255;
  }
  g.putImageData(im, 0, 0); return c;
}
function glowSprite(rgb) {
  const c = cnv(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32), s = rgb.join(',');
  gr.addColorStop(0, `rgba(${s},1)`); gr.addColorStop(.18, `rgba(${s},.7)`); gr.addColorStop(.45, `rgba(${s},.22)`); gr.addColorStop(.75, `rgba(${s},.05)`); gr.addColorStop(1, `rgba(${s},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c;
}
// elongated muzzle flash, muzzle at the left edge, pointing +x
function muzzleSprite(seed, len) {
  const fb = noise(seed), o = [0, 0, 0];
  return imgSprite(64, 32, (u, v, x, y, out) => {
    const q = (u + 1) / 2;
    const core = Math.exp(-(((q - .1) / .09) ** 2) - ((v / .42) ** 2));
    const plume = Math.exp(-(((q - .34) / (.3 * len)) ** 2)) * Math.exp(-((v / (.1 + .38 * q)) ** 2)) * (q > .03 ? 1 : 0);
    const side = .55 * Math.exp(-(((q - .1) / .06) ** 2)) * Math.exp(-(((Math.abs(v) - .5) / .2) ** 2));
    let d = (core * 1.1 + plume * .95 + side) * (.7 + .55 * fb(u * 3 + 2, v * 3 + 5, 2));
    d = clamp(d, 0, 1); if (d < .01) return;
    firePal(.35 + .75 * d, o); out[0] = o[0]; out[1] = o[1]; out[2] = o[2]; out[3] = clamp(d * 1.25, 0, 1) * 255;
  });
}
function blobPath(g, cx, cy, r, irr, n, r1, spikes) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU; let k = 1 + (r1() - .5) * irr;
    if (spikes && r1() < spikes) k *= 1.25 + r1() * .6;
    pts.push([cx + Math.cos(a) * r * k, cy + Math.sin(a) * r * k]);
  }
  g.beginPath();
  const m0x = (pts[n - 1][0] + pts[0][0]) / 2, m0y = (pts[n - 1][1] + pts[0][1]) / 2; g.moveTo(m0x, m0y);
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; g.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
  g.closePath();
}
function scorchSprite(seed, N, crater) {
  const fb = noise(seed), fb2 = noise(seed + 7);
  return imgSprite(N, N, (u, v, x, y, o) => {
    const r = Math.hypot(u, v); if (r > 1) return;
    const ca = u / (r || 1), sa = v / (r || 1);
    const ns = fb(ca * 2.2 + 10, sa * 2.2 + 10, 4), st = fb(ca * 8 + 20, sa * 8 + 20, 2);
    const rr = r / (.3 + .5 * ns + .28 * st), m = fb2(u * 5 + 1, v * 5 + 1, 4);
    let a = (1 - sm(.12, 1, rr)) * (.5 + .55 * m);
    let cr = 18 + 46 * sm(.15, .95, rr), cg = 15 + 34 * sm(.15, .95, rr), cb = 12 + 22 * sm(.15, .95, rr);
    if (m > .66 && rr < .55) { const k = (m - .66) * 3; cr += 70 * k; cg += 68 * k; cb += 64 * k; }
    if (crater) {
      const hole = 1 - sm(0, .34, r / (.75 + .5 * m));
      cr *= 1 - .5 * hole; cg *= 1 - .5 * hole; cb *= 1 - .5 * hole; a = Math.max(a, hole * .95);
      const rim = Math.exp(-(((rr - .6) / .16) ** 2)) * clamp(.2 + 1.1 * fb2(u * 9 + 3, v * 9 + 3, 2) - .3, 0, 1);
      if (rim > .02) { cr += (92 - cr) * rim; cg += (76 - cg) * rim; cb += (56 - cb) * rim; a = Math.max(a, rim * .8); }
    }
    if (a <= .01) return;
    o[0] = cr; o[1] = cg; o[2] = cb; o[3] = clamp(a, 0, 1) * 235;
  });
}
function blotchSprite(seed, N, rgb, amax, edge, sheen) {
  const fb = noise(seed);
  return imgSprite(N, N, (u, v, x, y, o) => {
    const r = Math.hypot(u, v); if (r > 1) return;
    const n = fb(u * 1.7 + 3, v * 1.7 + 3, 4), m = fb(u * 7 + 9, v * 7 + 2, 3);
    const rr = r / (.42 + .58 * n); let a = 1 - sm(edge, 1, rr); if (a <= 0) return;
    a *= amax * (.7 + .45 * m);
    o[0] = rgb[0]; o[1] = rgb[1]; o[2] = rgb[2];
    if (sheen && m > .7 && rr < .7) { o[0] = 118; o[1] = 130; o[2] = 142; a = Math.max(a, .3); }
    o[3] = clamp(a, 0, 1) * 255;
  });
}
function eggSplat(seed) {
  const r1 = rng(seed), c = cnv(96, 96), g = c.getContext('2d');
  g.fillStyle = 'rgba(232,229,210,.5)'; blobPath(g, 46, 48, 21, .5, 24, r1, .3); g.fill();
  g.strokeStyle = 'rgba(190,184,160,.4)'; g.lineWidth = 1; g.stroke();
  for (let i = 0; i < 9; i++) { const a = R(-.7, .7) + (r1() < .25 ? PI : 0), d = R(26, 44); g.fillStyle = 'rgba(232,229,210,.55)'; blobPath(g, 46 + Math.cos(a) * d, 48 + Math.sin(a) * d, R(1.5, 4.5), .6, 9, r1, 0); g.fill(); }
  const yx = 42 + R(-4, 4), yy = 48 + R(-4, 4);
  g.save(); g.translate(yx + 10, yy); g.scale(2.3, .5); g.fillStyle = 'rgba(232,160,30,.55)'; blobPath(g, 0, 0, 8, .5, 12, r1, 0); g.fill(); g.restore();
  g.fillStyle = 'rgba(226,146,20,.96)'; blobPath(g, yx, yy, 10, .38, 16, r1, .12); g.fill();
  g.fillStyle = 'rgba(255,214,120,.55)'; blobPath(g, yx - 3, yy - 3, 3.5, .5, 8, r1, 0); g.fill();
  for (let i = 0; i < 6; i++) {
    const a = r1() * TAU, d = R(8, 30), x = 46 + Math.cos(a) * d, y = 48 + Math.sin(a) * d, s = R(1.6, 3.6);
    g.beginPath(); g.moveTo(x - s, y - s * .4); g.lineTo(x + s * .7, y - s); g.lineTo(x + s, y + s * .5); g.lineTo(x - s * .3, y + s * .8); g.closePath();
    g.fillStyle = '#f2efe4'; g.fill(); g.strokeStyle = 'rgba(120,110,90,.6)'; g.lineWidth = .6; g.stroke();
  }
  return c;
}
function goulashSplat(seed) {
  const r1 = rng(seed), c = cnv(96, 96), g = c.getContext('2d');
  g.fillStyle = 'rgba(92,40,18,.75)'; blobPath(g, 48, 48, 18, .6, 20, r1, .35); g.fill();
  for (let i = 0; i < 12; i++) { const a = r1() * TAU, d = R(20, 42); g.fillStyle = i % 3 ? 'rgba(110,46,18,.7)' : 'rgba(170,74,24,.7)'; blobPath(g, 48 + Math.cos(a) * d, 48 + Math.sin(a) * d, R(2, 6), .6, 10, r1, 0); g.fill(); }
  g.fillStyle = 'rgba(176,86,30,.6)'; blobPath(g, 44, 46, 8, .5, 12, r1, 0); g.fill();
  for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(190,150,90,.85)'; g.fillRect(48 + R(-16, 16), 48 + R(-16, 16), 3, 2.4); } // potato bits
  return c;
}
function charredSprite(seed) {
  const fb = noise(seed);
  return imgSprite(128, 64, (u, v, x, y, o) => {
    const n = fb(u * 2 + 4, v * 2 + 4, 4), m = fb(u * 8, v * 8, 3);
    const d = Math.max(Math.abs(u) / .72, Math.abs(v) / .5) + (n - .5) * .4;
    const halo = 1 - sm(.6, 1.05, Math.hypot(u * .95, v * 1.1) + (n - .5) * .3);
    let a = Math.max(halo * .45, (1 - sm(.75, 1.02, d)) * .92);
    if (a <= .01) return;
    let c = 14 + 20 * m;
    for (const [tx, ty] of [[-.5, -.62], [.5, -.62], [-.5, .62], [.5, .62]]) { const e = Math.hypot((u - tx) * 2.6, (v - ty) * 2.2); if (e < .5) { c *= .5; a = Math.max(a, .9); } }
    if (m > .7 && d < .8) c += 70 * (m - .7) * 3;
    o[0] = c; o[1] = c * .92; o[2] = c * .85; o[3] = a * 255;
  });
}
function rubbleSprite(seed, metal) {
  const base = blotchSprite(seed, 128, metal ? [100, 100, 96] : [128, 112, 88], .34, .35, false), g = base.getContext('2d'), r1 = rng(seed + 3);
  for (let i = 0; i < (metal ? 22 : 16); i++) {
    const a = r1() * TAU, d = Math.sqrt(r1()) * 46, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d;
    g.save(); g.translate(x, y); g.rotate(r1() * TAU);
    if (metal) { g.strokeStyle = pick(METALC); g.lineWidth = 1; g.strokeRect(-4, -3, R(5, 9), R(4, 7)); g.beginPath(); g.moveTo(-4, 0); g.lineTo(4, 0); g.stroke(); }
    else { g.fillStyle = pick(WOODC); g.fillRect(-R(6, 12), -1.4, R(12, 24), R(2.2, 3.6)); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(-6, 1, 12, .8); }
    g.restore();
  }
  for (let i = 0; i < 14; i++) { g.fillStyle = metal ? '#1d1d1d' : pick(['#6a675f', '#57544d', '#7d7a70']); const a = r1() * TAU, d = Math.sqrt(r1()) * 50; g.fillRect(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, R(1.5, 3.5), R(1.5, 3)); }
  return base;
}
function rutSprite(kind) {
  const c = cnv(64, 32), g = c.getContext('2d'), r1 = rng(kind.length * 31 + 5);
  if (kind === 'hoof') {
    for (const [x, y] of [[14, 9], [22, 22], [42, 10], [50, 23]]) {
      g.fillStyle = 'rgba(46,36,26,.6)'; g.beginPath(); g.ellipse(x, y, 3.4, 3, 0, PI * .15, PI * 1.85); g.lineTo(x + 1, y); g.closePath(); g.fill();
    }
    return c;
  }
  // churned mud bands with a faint, irregular tread imprint (kept soft so it never reads as rail track)
  const tw = kind === 'trk' ? 9 : 6, fb = noise(kind.length * 7 + 1);
  const im = g.createImageData(64, 32), d = im.data;
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    let a = 0;
    for (const yc of [8, 24]) {
      const e = Math.abs(y + .5 - yc) / (tw / 2); if (e > 1.25) continue;
      const n = fb(x * .18, y * .3, 3), band = 1 - sm(.7, 1.25, e + (n - .5) * .5);
      const tread = kind === 'trk' ? .75 + .25 * Math.sin((x + n * 3) * 1.25) : .8 + .2 * Math.sin((x + Math.abs(y - yc) * 1.2 + n * 2) * 1.6);
      a = Math.max(a, band * tread * (.55 + .45 * n));
    }
    if (a <= .01) continue;
    const i = (y * 64 + x) * 4; d[i] = 50; d[i + 1] = 40; d[i + 2] = 29; d[i + 3] = a * 120;
  }
  g.putImageData(im, 0, 0);
  // soften ends
  g.globalCompositeOperation = 'destination-out';
  const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.12, 'rgba(0,0,0,0)'); gr.addColorStop(.88, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 32);
  return c;
}
// dropped gear (infantry deaths): small top-down items
function gearSprite(kind, side) {
  const c = cnv(48, 48), g = c.getContext('2d'), r1 = rng(kind.length * 97 + (side === 'R' ? 1 : 2));
  g.translate(24, 24); g.lineCap = 'round'; g.lineJoin = 'round';
  const shadow = () => { g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 2; g.shadowOffsetX = 1; g.shadowOffsetY = 1.5; };
  shadow();
  switch (kind) {
    case 'rag': { const col = SIDEC[side]; g.fillStyle = col; blobPath(g, 0, 0, 9, .6, 10, r1, 0); g.fill(); g.shadowColor = 'transparent'; g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-5, -2); g.quadraticCurveTo(0, 2, 6, -1); g.moveTo(-3, 4); g.lineTo(4, 3); g.stroke(); break; }
    case 'fork': g.strokeStyle = '#8a6238'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-16, 12); g.lineTo(8, -6); g.stroke(); g.strokeStyle = '#9aa0a3'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(5, -9); g.lineTo(11, -3);
      for (const k of [-1, 0, 1]) { g.moveTo(5 + 3 * k + 3, -9 + 3 * k * -1 + 3 - 3); g.lineTo(5 + 3 * k + 3 + 7, -9 - 3 * k + 3 - 3 - 5); } g.stroke(); break;
    case 'scoot': g.fillStyle = '#4a4d50'; g.fillRect(-12, -2, 22, 4); g.strokeStyle = '#2d3033'; g.lineWidth = 2; g.beginPath(); g.moveTo(9, 0); g.lineTo(14, -9); g.moveTo(10, -11); g.lineTo(18, -7); g.stroke(); g.fillStyle = '#151515'; g.fillRect(-15, -2.5, 4, 5); g.fillRect(12, -2.5, 4, 5); break;
    case 'sabre': g.strokeStyle = '#c9cfd3'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-15, 10); g.quadraticCurveTo(0, 2, 15, -12); g.stroke(); g.strokeStyle = '#3a3026'; g.lineWidth = 3; g.beginPath(); g.moveTo(-17, 12); g.lineTo(-13, 8); g.stroke(); g.strokeStyle = '#b09040'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-15, 6); g.lineTo(-10, 11); g.stroke(); break;
    case 'can': g.fillStyle = '#a5281e'; g.fillRect(-7, -9, 14, 17); g.fillStyle = '#7a1c15'; g.fillRect(-7, -9, 14, 4); g.fillStyle = '#c9cfd3'; g.fillRect(4, -12, 3, 4); g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-6, 0); g.lineTo(6, 6); g.stroke(); g.fillStyle = 'rgba(60,40,20,.35)'; blobPath(g, 10, 10, 6, .6, 9, r1, 0); g.fill(); break;
    case 'fins': for (const k of [-1, 1]) { g.save(); g.translate(k * 5, 0); g.rotate(k * .25); g.fillStyle = '#e0c020'; g.beginPath(); g.moveTo(-3, -12); g.lineTo(3, -12); g.lineTo(5, 12); g.lineTo(-5, 12); g.closePath(); g.fill(); g.fillStyle = '#1c1c1c'; g.fillRect(-3, -12, 6, 7); g.restore(); } break;
    case 'glove': g.fillStyle = '#7a5a36'; blobPath(g, -2, 2, 7, .3, 10, r1, 0); g.fill(); g.fillRect(-9, 4, 8, 8); g.shadowColor = 'transparent';
      for (let i = 0; i < 3; i++) { g.save(); g.rotate(R(-1, 1) + 1.2 * i); g.fillStyle = i % 2 ? '#d8d0c0' : '#6b5a48'; g.beginPath(); g.ellipse(10, 0, 6, 1.6, 0, 0, TAU); g.fill(); g.restore(); } break;
    case 'saddle': g.fillStyle = '#5b3a20'; blobPath(g, 0, 0, 10, .25, 12, r1, 0); g.fill(); g.fillStyle = '#3e2714'; g.fillRect(-2, -12, 4, 24); g.strokeStyle = '#9aa0a3'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-12, 5); g.lineTo(-14, 12); g.moveTo(12, 5); g.lineTo(14, 12); g.stroke(); break;
    case 'carton': g.fillStyle = '#a89a80'; g.fillRect(-9, -6, 18, 11); g.fillStyle = '#8a7c64'; for (let i = 0; i < 3; i++) g.fillRect(-8 + i * 6, -5, 4, 4); break;
  }
  return c;
}
function eggSprite() {
  const c = cnv(14, 18), g = c.getContext('2d'), gr = g.createRadialGradient(5, 6, 1, 7, 9, 9);
  gr.addColorStop(0, '#fffdf4'); gr.addColorStop(.7, '#e9e1cc'); gr.addColorStop(1, '#b8ad92');
  g.fillStyle = gr; g.beginPath(); g.moveTo(7, 1); g.bezierCurveTo(12.5, 1, 13.5, 11, 12.5, 13); g.bezierCurveTo(11.5, 17, 2.5, 17, 1.5, 13); g.bezierCurveTo(.5, 11, 1.5, 1, 7, 1); g.fill();
  return c;
}
function crkSprite() {
  const c = cnv(8, 20), g = c.getContext('2d');
  g.fillStyle = '#a3201a'; g.fillRect(1, 3, 6, 15); g.fillStyle = '#d23b2b'; g.fillRect(1, 3, 2.5, 15); g.fillStyle = '#e9e0c8'; g.fillRect(1, 9, 6, 2); g.fillStyle = '#3a2a20'; g.fillRect(3.5, 0, 1, 3);
  return c;
}
function build() {
  const t0 = performance.now();
  SP = {};
  const N = 64;
  const FAM = [[38, 35, 32], [92, 90, 86], [158, 156, 150], [170, 156, 130], [228, 231, 234], [176, 190, 78], [86, 72, 56], [255, 128, 48]];
  const dens = [0, 1, 2, 3].map(i => puffDensity(N, 101 + i * 37, .6));
  SP.smoke = FAM.map(rgb => LV.map(L => dens.map(D => puffSprite(D, N, rgb, L))));
  const fd = [0, 1, 2].map(i => puffDensity(N, 500 + i * 13, .9, 2.6)), td = [0, 1, 2].map(i => tongueDensity(40, 72, 900 + i * 7));
  SP.fire = [[], []];
  for (let j = 0; j < 10; j++) { const T = 1 - j * .085; SP.fire[0][j] = fd.map(D => fireSprite(D, N, N, T)); SP.fire[1][j] = td.map(D => fireSprite(D, 40, 72, T)); }
  SP.glow = [[255, 250, 236], [255, 205, 120], [255, 132, 42], [206, 62, 24], [175, 208, 255]].map(glowSprite);
  SP.muz = [0, 1, 2].map(i => muzzleSprite(300 + i, .8 + i * .2));
  SP.shadow = (() => { const c = cnv(32, 32), g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(.6, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return c; })();
  SP.egg = eggSprite(); SP.crk = crkSprite();
  SP.dec = {
    scorch: [0, 1, 2].map(i => scorchSprite(40 + i, 128, false)), crater: [0, 1].map(i => scorchSprite(60 + i, 128, true)),
    small: [0, 1, 2].map(i => scorchSprite(80 + i, 48, false)),
    egg: [0, 1, 2].map(i => eggSplat(120 + i)), goulash: [goulashSplat(140)],
    wet: [0, 1].map(i => blotchSprite(160 + i, 96, [24, 30, 36], .4, .5, true)), tox: [0, 1].map(i => blotchSprite(170 + i, 128, [150, 168, 46], .26, .3, false)),
    dust: [0, 1].map(i => blotchSprite(175 + i, 96, [150, 134, 108], .3, .3, false)),
    charred: [0, 1].map(i => charredSprite(180 + i)), rubble: [0, 1].map(i => rubbleSprite(190 + i, false)), scrap: [rubbleSprite(200, true)],
    trk: [rutSprite('trk')], tyr: [rutSprite('tyr')], hoof: [rutSprite('hoof')]
  };
  SP.gear = {};
  for (const k of ['fork', 'scoot', 'sabre', 'can', 'fins', 'glove', 'saddle', 'carton']) SP.gear[k] = gearSprite(k, 'R');
  SP.gear.ragR = gearSprite('rag', 'R'); SP.gear.ragM = gearSprite('rag', 'M');
  FX.stats.buildMs = +(performance.now() - t0).toFixed(1);
}

// ---------------- state ----------------
let S0 = null, env = null, K = 1, NLV = 0, NIGHT = 0, LOD = 1, frameNo = 0, prepFrame = -1, gt = 0, RED = false;
const P = [], pool = [], DEC = [], LT = [], EM = [], SCH = [], PROJ = [], TRC = [], JET = [], BIRD = [], DEF = [];
const DCNT = {}, DCAP = { egg: 110, bang: 90, rut: 200, wet: 40, tox: 20, gear: 60, big: 140 };
let carSt = new Map(), UST = new WeakMap();
let trauma = 0, shT = 0;

function reset() {
  for (const p of P) pool.push(p);
  P.length = 0; DEC.length = 0; DEF.length = 0; LT.length = 0; EM.length = 0; SCH.length = 0; PROJ.length = 0; TRC.length = 0; JET.length = 0; BIRD.length = 0;
  for (const k in DCNT) DCNT[k] = 0;
  carSt = new Map(); UST = new WeakMap(); trauma = 0;
}

// ---------------- spawning helpers ----------------
const budget = [.55, .8, .95, 1];
const ok = pri => P.length < CAP * budget[pri];
function mk(L, T, ax, ay, x, y, z, life) {
  if (P.length >= CAP) return null;
  const p = pool.pop() || {};
  p.L = L; p.T = T; p.ax = ax; p.ay = ay; p.x = x; p.y = y; p.z = z; p.vx = 0; p.vy = 0; p.vz = 0; p.age = 0; p.life = life;
  p.s0 = 1; p.s1 = 1; p.a = 1; p.drag = 0; p.g = 0; p.buoy = 0; p.wind = 0; p.f = 0; p.v = (rnd() * 12) | 0; p.rot = rnd() * TAU; p.vr = 0; p.asp = 1;
  p.col = null; p.trail = 0; p.tt = 0; p.bounce = 0; p.rest = false; p.seed = rnd() * 100; p.drawn = false; p.min = 1; p.max = 300; p.turb = 0;
  p.toSmk = 0; p.lit = 0; p.over = 0; p.h0 = 0; p.h1 = 9; p.grow = 0; p.fade = 1.3; p.sx = 0; p.sy = 0; p.gy = 0; p.ps = 0; p.al = 0; p.vis = false;
  P.push(p); return p;
}
function smk(pri, L, ax, ay, x, y, z, fam, s0, s1, life, a) {
  if (!ok(pri)) return null;
  const p = mk(L, SMK, ax, ay, x, y, z, life); if (!p) return null;
  p.f = fam; p.s0 = s0; p.s1 = s1; p.a = a; p.vr = R(-.4, .4); p.wind = 1; p.min = 2; p.max = 150; return p;
}
function fire(pri, L, ax, ay, x, y, z, s0, s1, life, kind) {
  if (!ok(pri)) return null;
  const p = mk(L, FIRE, ax, ay, x, y, z, life); if (!p) return null;
  p.f = kind; p.s0 = s0; p.s1 = s1; p.min = 1.5; p.max = 110; if (kind === 1) { p.asp = 1.8; p.rot = R(-.25, .25); } else p.vr = R(-1.5, 1.5);
  return p;
}
function glow(L, ax, ay, x, y, z, col, s0, s1, life, a, min) {
  const p = mk(L, GLOW, ax, ay, x, y, z, life); if (!p) return null;
  p.f = col; p.s0 = s0; p.s1 = s1; p.a = a; p.min = min || 2; p.max = 420; return p;
}
function spark(pri, L, ax, ay, x, y, z, vx, vy, vz, life, col) {
  if (!ok(pri)) return null;
  const p = mk(L, SPK, ax, ay, x, y, z, life); if (!p) return null;
  p.vx = vx; p.vy = vy; p.vz = vz; p.f = col; p.drag = 1.6; p.g = 9.8; p.bounce = .3; return p;
}
function ember(pri, L, ax, ay, x, y, z, life) {
  if (!ok(pri)) return null;
  const p = mk(L, EMB, ax, ay, x, y, z, life); if (!p) return null;
  p.s0 = R(.18, .34); p.min = 1.2; p.max = 4; p.wind = 1; p.drag = 1.2; p.g = .4; p.vx = R(-2, 2); p.vy = R(-2, 2); p.vz = R(2, 6); p.a = R(.6, 1); return p;
}
function chunk(pri, L, ax, ay, x, y, z, vx, vy, vz, size, col, life) {
  if (!ok(pri)) return null;
  const p = mk(L, CHK, ax, ay, x, y, z, life); if (!p) return null;
  p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = size; p.col = col; p.g = 24; p.drag = .2; p.vr = R(-14, 14); p.bounce = .32; p.asp = R(.5, 1.5); p.min = 1.3; p.max = 9; return p;
}
function light(x, y, z, r, minR, i, c, life, fall) {
  if (LT.length > 140) return;
  LT.push({ x, y, z, r, minR, i, c, age: 0, life, fall: fall || 1.5, drawn: false });
}
function decal(x, y, cat, img, r, rot, life, a, o) {
  if (!img) return null;
  if ((DCNT[cat] || 0) >= DCAP[cat]) { const i = DEC.findIndex(d => d.cat === cat); if (i >= 0) { DEC.splice(i, 1); DCNT[cat]--; } }
  const d = { x, y, cat, img, r, rot, life, a, age: 0, fin: (o && o.fin) || .15, min: (o && o.min) || 0, hide: (o && o.hide) || 0, phys: !!(o && o.phys), asp: img.height / img.width };
  DEC.push(d); DCNT[cat] = (DCNT[cat] || 0) + 1; return d;
}
function later(t, fn) { SCH.push({ t, fn }); }
// big one-off blasts that happen off-screen are kept briefly, so a camera jump (cinematic cut, minimap click) still catches them
function onOrDefer(x, y, m, fn) { if (vis(x, y, m)) { fn(); return true; } if (DEF.length < 24) DEF.push({ x, y, m, fn, t: 0 }); return false; }
function addShake(x, y, mag) {
  if (!env) return;
  const dx = env.X(x) - env.vw / 2, dy = env.Y(y) - env.vh / 2, D = Math.hypot(dx, dy) / Math.max(env.vw, env.vh);
  if (D > 1.3) return;
  const zf = clamp((env.s - .1) / .9, .06, 1.25);
  trauma = Math.min(1, trauma + mag * zf / (1 + (D / .45) ** 2));
}
function vis(x, y, m) { if (!env) return false; const sx = env.X(x), sy = env.Y(y); return sx > -m && sx < env.vw + m && sy > -m && sy < env.vh + m; }
const ter = (x, y) => { try { return G.terrain(x, y); } catch (_) { return 0; } };
const airZ = () => AIRPX / K;
function nearestUnit(x, y, maxD, pred) {
  let best = null, bd = maxD * maxD;
  for (const u of S0.units) { if (pred && !pred(u)) continue; const d = (u.x - x) ** 2 + (u.y - y) ** 2; if (d < bd) { bd = d; best = u; } }
  return best;
}
function nearestBld(x, y, maxD) {
  let best = null, bd = maxD * maxD;
  for (const b of (S0.buildings || [])) { const d = (b.x - x) ** 2 + (b.y - y) ** 2; if (d < bd) { bd = d; best = b; } }
  return best;
}
const isAirU = u => !!(u && G.UT[u.type] && G.UT[u.type].air);
const VEH = { trac: 1, bager: 1, police: 1, fire: 1, kotlik: 1 };

// ---------------- effect builders ----------------
function dustPuffs(L, x, y, n, sz, sp, fam, a, life) {
  for (let i = 0; i < n; i++) {
    const an = rnd() * TAU, v = R(.3, 1) * sp, p = smk(1, L, x, y, Math.cos(an) * sz * .3, Math.sin(an) * sz * .3, R(.2, .8), fam, sz * R(.35, .6), sz * R(1.1, 1.6), R(.7, 1.2) * life, a * R(.7, 1));
    if (p) { p.vx = Math.cos(an) * v; p.vy = Math.sin(an) * v * .8; p.vz = R(.4, 1.6); p.drag = 2.2; p.wind = .7; }
  }
}
function sparksBurst(L, x, y, z, n, sp, cols, life, up) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, v = R(.35, 1) * sp;
    const p = spark(1, L, x, y, 0, 0, z, Math.cos(a) * v, Math.sin(a) * v * .85, R(.2, 1) * (up || sp * .5), R(.5, 1) * life, pick(cols));
    if (p) { p.drag = 2.2; }
  }
}
// big vehicle / plane explosion
function explode(x, y, z0, sc, o) {
  o = o || {};
  const rd = RED;
  addShake(x, y, .95 * sc);
  light(x, y, z0 + 3, 100 * sc, 130, rd ? .55 : 1, [255, 228, 186], .32, 2);
  light(x, y, z0 + 5, 60 * sc, 80, .9, [255, 138, 48], 2.2, 1.3);
  if (!o.air) {
    decal(x, y, 'big', pick(SP.dec.crater), 7.5 * sc, rnd() * TAU, 150, .95, { fin: .2 });
    if (o.wreck) decal(x + R(-1, 1), y + R(-1, 1), 'big', pick(SP.dec.charred), 3.4 * sc, rnd() * TAU, 240, .95, { fin: 2, min: 5 });
  }
  if (o.fire) wreckFire(x, y, 2.2 * sc, o.fire, sc);
  onOrDefer(x, y, 380, () => explodeParts(x, y, z0, sc, o));
}
function explodeParts(x, y, z0, sc, o) {
  const lod = LOD, g = sc * 1.3, rd = RED;
  glow(AIR, x, y, 0, 0, z0 + 2, GW, 10 * g, 18 * g, .18, rd ? .4 : 1, 18);
  glow(AIR, x, y, 0, 0, z0 + 3, GY, 22 * g, 38 * g, .55, rd ? .2 : .25 + .3 * NIGHT, 30);
  const nF = Math.round((22 + 18 * sc) * lod);
  for (let i = 0; i < nF; i++) {
    const a = rnd() * TAU, e = Math.sqrt(rnd()), sp = R(7, 24) * g * e, rr = R(0, 4) * g;
    const p = fire(3, AIR, x, y, Math.cos(a) * rr, Math.sin(a) * rr, z0 + R(.3, 2.5) * g, R(2, 3.5) * g, R(6, 11) * g, R(.8, 1.6), 0);
    if (!p) break;
    p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp * .8; p.vz = R(4, 14) * g; p.drag = 2.6; p.buoy = 7 * g; p.wind = .25;
    p.h0 = rnd() < .2 ? 0 : rnd() < .5 ? 1 : rnd() < .6 ? 2 : 4; p.h1 = 9; p.grow = 1; p.toSmk = rnd() < .75 ? 1 : 0;
  }
  // sooty rim: black smoke already boiling off the edge of the fireball
  for (let i = 0; i < 8 * lod + 2; i++) {
    const a = rnd() * TAU, d = R(3, 6) * g;
    const p = smk(2, AIR, x, y, Math.cos(a) * d, Math.sin(a) * d * .8, z0 + R(1, 3) * g, BLK, R(2.5, 4) * g, R(8, 12) * g, R(2.5, 4), R(.45, .6));
    if (p) { p.vx = Math.cos(a) * R(4, 9) * g; p.vy = Math.sin(a) * R(4, 9) * g * .8; p.vz = R(3, 7) * g; p.drag = 1.8; p.lit = 1; p.over = 1; p.age = -R(.05, .25); }
  }
  // hot inner core
  for (let i = 0; i < 5; i++) { const p = fire(3, AIR, x, y, R(-1, 1) * g, R(-1, 1) * g, z0 + 1, 3 * g, 6 * g, R(.3, .45), 0); if (p) { p.h0 = 0; p.h1 = 4; p.grow = 1; p.vz = R(2, 5); p.drag = 3; } }
  // dark smoke mushroom rolling up behind the fireball
  const nS = Math.round((12 + 14 * sc) * lod);
  for (let i = 0; i < nS; i++) {
    const p = smk(2, AIR, x, y, R(-3, 3) * g, R(-3, 3) * g, z0 + R(1, 4) * g, rnd() < .7 ? BLK : GRY, R(4, 6) * g, R(13, 22) * g, R(5, 9), R(.55, .75));
    if (!p) break;
    p.age = -R(.1, .45); p.vx = R(-3.5, 3.5) * g; p.vy = R(-3.5, 3.5) * g; p.vz = R(6, 14) * g; p.drag = 1.1; p.buoy = .9 * g; p.fade = 1.1; p.lit = .8;
  }
  // ground shockwave: a fast ring of soft dust puffs hugging the ground
  if (!o.air) {
    const nD = Math.round(24 * lod * (.6 + .4 * sc));
    for (let i = 0; i < nD; i++) {
      const a = i / nD * TAU + R(-.15, .15), v = R(50, 80) * g;
      const p = smk(1, LOW, x, y, Math.cos(a) * 2 * g, Math.sin(a) * 2 * g, .4, rnd() < .65 ? DST : MUD, R(2, 3) * g, R(6, 10) * g, R(1.6, 2.8), R(.4, .55));
      if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v * .85; p.drag = 3.6; p.vz = R(.4, 2); p.wind = .5; }
    }
  }
  // debris
  const cols = o.cols || SCRAP, nC = Math.round((14 + 14 * sc) * lod);
  for (let i = 0; i < nC; i++) {
    const a = rnd() * TAU, sp = R(5, 24) * g, r = rnd();
    const col = r < .3 ? pick(cols) : r < .38 && o.side ? SIDEC[o.side] : pick(SCRAP);
    const c = chunk(2, AIR, x, y, 0, 0, z0 + R(.5, 2) * g, Math.cos(a) * sp, Math.sin(a) * sp * .85, R(8, 24) * Math.sqrt(g), R(.5, 1.4) * Math.sqrt(g), col, R(5, 10));
    if (c) { c.g = 24 * Math.sqrt(g); c.min = 1.6; if (rnd() < .3) c.trail = 1; }
  }
  sparksBurst(AIR, x, y, z0 + 1.5, Math.round(36 * sc * lod), 45 * g, [0, 1, 1, 2, 2], 1, 18);
  for (let i = 0; i < 16 * sc * lod; i++) { const e = ember(1, AIR, x, y, R(-3, 3) * g, R(-3, 3) * g, z0 + R(1, 4), R(2, 4.5)); if (e) { e.vx = R(-6, 6); e.vy = R(-6, 6); e.vz = R(3, 10); } }
}
// lingering wreck/building fire
function wreckFire(x, y, rad, life, sc) {
  if (EM.length > 60) return;
  EM.push({ k: 'wreck', x, y, a: 0, len: rad, wid: rad, t: 0, life, sc, int: 1, af: 0, as: 0, ae: 0, ast: 0, c: null });
}
function smoulder(x, y, life, steam) { if (EM.length > 70) return; EM.push({ k: steam ? 'steam' : 'smoulder', x, y, a: 0, len: 1.5, wid: 1, t: 0, life, sc: 1, int: 1, af: 0, as: 0, ae: 0, ast: 0, c: null }); }

function bang(x, y, sz) {
  sz = sz || 1;
  const rd = RED;
  addShake(x, y, .03 * sz);
  light(x, y, 1, 24 * sz, 34, rd ? .45 : .95, [255, 238, 210], .14, 2);
  decal(x + R(-.5, .5), y + R(-.5, .5), 'bang', pick(SP.dec.small), R(1.4, 2.2) * sz, rnd() * TAU, 50, .8);
  if (!vis(x, y, 60)) return;
  const z = R(.2, .8);
  glow(AIR, x, y, 0, 0, z, GW, 1.4 * sz, 3.2 * sz, .06, rd ? .35 : .8, 9);   // small white-hot point, not a disc
  glow(AIR, x, y, 0, 0, z, GY, 3.5 * sz, 7 * sz, .18, rd ? .15 : .3, 14);
  const n = Math.round(R(18, 28) * sz * (.5 + .5 * LOD));
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, v = R(8, 46) * sz, p = spark(1, AIR, x, y, R(-.8, .8), R(-.8, .8), z + R(0, .6), Math.cos(a) * v, Math.sin(a) * v * .85, R(-2, 14), R(.12, .6), rnd() < .45 ? 0 : rnd() < .6 ? 1 : 2);
    if (p) { p.drag = R(2.5, 4.5); p.age = R(0, .04); }
  }
  for (let i = 0; i < 4; i++) {
    const p = smk(1, AIR, x, y, R(-1, 1), R(-1, 1), R(.3, 1.2), rnd() < .6 ? LGT : GRY, R(1, 1.8) * sz, R(4.5, 7.5) * sz, R(2.4, 4), R(.38, .52));
    if (p) { p.vx = R(-2, 2); p.vy = R(-2, 2); p.vz = R(.4, 1.6); p.drag = 1.4; }
  }
  // crackle: a few sharp secondary reports around the main blast
  const pops = (rnd() * 4) | 0;
  for (let i = 0; i < pops; i++) later(R(.07, .6), () => {
    const px = x + R(-3.5, 3.5), py = y + R(-3.5, 3.5);
    light(px, py, .5, 9, 16, .5, [255, 236, 200], .06, 2);
    glow(AIR, px, py, 0, 0, .4, GW, 1.2, 2.6, .05, rd ? .35 : .9, 5);
    for (let j = 0; j < 5; j++) { const a = rnd() * TAU, v = R(10, 26); spark(0, AIR, px, py, 0, 0, .4, Math.cos(a) * v, Math.sin(a) * v, R(0, 5), R(.1, .25), rnd() < .5 ? 0 : 1); }
    const p = smk(0, AIR, px, py, 0, 0, .5, LGT, .4, R(1.6, 2.6), R(1.2, 2), .28); if (p) p.vz = .8;
  });
}

// gunfire: one round (muzzle flash, smoke wisp, brass, tracer)
function fireRound(x0, y0, z0, x1, y1, z1, o) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, mo = Math.min(d * .4, Math.max(o.muzzle, (o.small ? 11 : 14) / K));
  const mx = ux * mo, my = uy * mo;
  light(x0 + mx, y0 + my, z0, o.small ? 9 : 14, o.small ? 18 : 26, RED ? .35 : .75, [255, 205, 130], .05, 1);
  if (vis(x0, y0, 80)) {
    const m = mk(AIR, MUZ, x0, y0, mx, my, z0, .045);
    if (m) { m.rot = Math.atan2(uy * K - 0, ux * K); m.s0 = (o.small ? 2 : 3) * R(.85, 1.2); m.min = o.small ? 7 : 11; m.max = o.small ? 18 : 28; m.a = RED ? .5 : 1; m.v = (rnd() * 3) | 0; }
    glow(AIR, x0, y0, mx, my, z0, GY, 1.2, 2.4, .06, RED ? .3 : .75, 7);
    const w = smk(0, AIR, x0, y0, mx + ux * .6, my + uy * .6, z0, LGT, .4, R(1.8, 2.8), R(.7, 1.1), .35);
    if (w) { w.vx = ux * 3; w.vy = uy * 3; w.drag = 3; w.vz = .6; }
    if (o.brass && K > .9) {
      const b = chunk(0, AIR, x0, y0, mx * .4, my * .4, z0, -uy * R(2.5, 4) + ux * R(-.5, .5), ux * R(2.5, 4), R(2, 4), .2, '#c9a24a', 1.4);
      if (b) { b.min = 1; b.max = 2.4; b.asp = 2.2; b.bounce = .4; b.g = 18; }
    }
  }
  TRC.push({ x0: x0 + mx, y0: y0 + my, z0, x1, y1, z1, d: Math.max(1, d - mo), ux, uy, pos: 0, v: o.v || 380, len: o.len || 9, w: o.small ? .7 : 1, hit: o.hit, done: false });
}
function impactFx(x, y, z, kind, ux, uy) {
  if (!vis(x, y, 40)) return;
  if (kind === 'metal' || kind === 'air') {
    glow(AIR, x, y, 0, 0, z, GY, .8, 1.8, .06, .9, 5);
    light(x, y, z, 5, 10, .4, [255, 210, 150], .05, 1);
    for (let i = 0; i < 8; i++) { const a = Math.atan2(-uy, -ux) + R(-1.4, 1.4), v = R(10, 28); spark(1, AIR, x, y, 0, 0, z, Math.cos(a) * v, Math.sin(a) * v, R(1, 7), R(.15, .4), rnd() < .5 ? 0 : 1); }
    if (kind === 'air') for (let i = 0; i < 3; i++) chunk(0, AIR, x, y, 0, 0, z, R(-3, 3), R(-3, 3), R(0, 2), .2, pick(['#e6e6e6', '#555555']), 1.5);
    const p = smk(0, AIR, x, y, 0, 0, z, GRY, .6, R(2.2, 3.2), R(.6, 1), .4); if (p) p.vz = .8;
  } else if (kind === 'wood') {
    for (let i = 0; i < 5; i++) { const c = chunk(0, AIR, x, y, 0, 0, z + .5, R(-5, 5) - ux * 3, R(-5, 5) - uy * 3, R(2, 6), .3, pick(WOODC), 2); if (c) c.asp = 3; }
    const p = smk(0, AIR, x, y, 0, 0, z + .4, DST, .6, R(2.4, 3.4), 1, .45); if (p) p.vz = .7;
  } else {
    // dirt kick: a little column of dust and clods, thrown up against the shot direction
    for (let i = 0; i < 3; i++) { const p = smk(0, AIR, x, y, R(-.4, .4), R(-.4, .4), .2, rnd() < .6 ? DST : MUD, .6, R(2.4, 3.6), R(.7, 1.2), .55); if (p) { p.vz = R(2, 4.5); p.vx = -ux * 2.5; p.vy = -uy * 2.5; p.drag = 2.5; p.age = .05; } }
    for (let i = 0; i < 4; i++) chunk(0, AIR, x, y, 0, 0, .1, R(-2.5, 2.5) - ux * 2, R(-2.5, 2.5) - uy * 2, R(3, 7), .22, pick(['#4a3a28', '#5c4a34', '#3a2e22']), 1.2);
  }
}
function shotFx(f) {
  const sh = nearestUnit(f.x, f.y, 10), tg = nearestUnit(f.x2, f.y2, 8, u => !sh || u.side !== sh.side);
  const dron = sh && sh.type === 'realdron';
  const z0 = dron ? airZ() : 1.3, tAir = isAirU(tg), z1 = tAir ? airZ() : R(.3, 1.2);
  let kind = tAir ? 'air' : tg && VEH[tg.type] ? 'metal' : tg ? 'soft' : 'ground';
  if (!tg) { const b = nearestBld(f.x2, f.y2, 14); if (b) kind = b.type === 'barik' || b.type === 'kamera' || b.type === 'delo' ? 'metal' : 'wood'; }
  const n = dron ? 3 : rnd() < .5 ? 2 : 3, gap = dron ? .055 : R(.08, .13);
  for (let i = 0; i < n; i++) {
    const miss = rnd() < .3 && !tAir, j = miss ? R(2, 6) : R(0, 1.6), a = rnd() * TAU;
    let x1 = f.x2 + Math.cos(a) * j, y1 = f.y2 + Math.sin(a) * j;
    const go = () => fireRound(f.x, f.y, z0, x1, y1, miss ? 0 : z1, { muzzle: dron ? .6 : 1.6, small: dron, brass: !dron, v: dron ? 300 : 380, len: dron ? 6 : 9, hit: miss ? 'ground' : kind === 'soft' ? 'ground' : kind });
    if (i === 0) go(); else later(i * gap, go);
  }
}
// lobbed egg / firecracker
function throwFx(f) {
  const sh = nearestUnit(f.x, f.y, 8), tg = nearestUnit(f.x2, f.y2, 8);
  const fromAir = isAirU(sh), fromB = !sh && nearestBld(f.x, f.y, 10);
  const z0 = fromAir ? airZ() : fromB ? 5 : 1.4, z1 = isAirU(tg) ? airZ() : .2;
  const d = Math.hypot(f.x2 - f.x, f.y2 - f.y);
  PROJ.push({ k: f.k, x0: f.x, y0: f.y, z0, x1: f.x2 + R(-1.2, 1.2), y1: f.y2 + R(-1.2, 1.2), z1, h: fromAir ? 0 : Math.min(16, d * .22) + (f.k === 'crk' ? 2 : 0), age: Math.max(0, f.t), T: .36, rot: rnd() * TAU, vr: R(-14, 14), tt: 0, air: z1 > 1 });
}
function eggImpact(x, y, z, ang, air) {
  if (!air) decal(x, y, 'egg', pick(SP.dec.egg), R(1.3, 1.9), ang + R(-.4, .4), 70, .95, { min: 3 });
  if (!vis(x, y, 40)) return;
  for (let i = 0; i < 6; i++) { const a = ang + R(-1.2, 1.2), v = R(2, 6); const c = chunk(0, AIR, x, y, 0, 0, z + .1, Math.cos(a) * v, Math.sin(a) * v, R(1, 4), .12, i < 2 ? '#e8a020' : '#eeeadb', .7); if (c) { c.bounce = 0; c.min = 1; } }
  for (let i = 0; i < 3; i++) { const c = chunk(0, AIR, x, y, 0, 0, z + .1, R(-3, 3), R(-3, 3), R(2, 5), .1, '#f4f1e6', 1.2); if (c) c.min = 1; }
}
function clashFx(f) {
  // find attacker/target pair mirrored around the midpoint
  let best = null, bd = 16;
  for (const u of S0.units) {
    const dx = u.x - f.x, dy = u.y - f.y; if (dx * dx + dy * dy > 46 * 46) continue;
    const tx = 2 * f.x - u.x, ty = 2 * f.y - u.y;
    for (const o of S0.units) if (o.side !== u.side) { const e = (o.x - tx) ** 2 + (o.y - ty) ** 2; if (e < bd) { bd = e; best = [u, o]; } }
    for (const b of (S0.buildings || [])) if (b.side !== u.side) { const e = (b.x - tx) ** 2 + (b.y - ty) ** 2; if (e < bd) { bd = e; best = [u, b]; } }
  }
  const at = best && best[0], tg = best && best[1], type = at ? at.type : '';
  let x = f.x, y = f.y, ux = 1, uy = 0;
  if (at) { const dx = tg.x - at.x, dy = tg.y - at.y, d = Math.hypot(dx, dy) || 1; ux = dx / d; uy = dy / d; x = tg.x - ux * Math.min(3, d * .3); y = tg.y - uy * Math.min(3, d * .3); }
  if (type === 'fire') { waterFx(at.x, at.y, tg.x, tg.y, 0, 2.2, isAirU(tg)); return; }
  if (!vis(x, y, 50)) return;
  const tgB = tg && !G.UT[tg.type];
  if (tgB) impactFx(x, y, 1, tg.type === 'barik' || tg.type === 'kamera' || tg.type === 'delo' ? 'metal' : 'wood', ux, uy);
  switch (type) {
    case 'fence':
      glow(AIR, x, y, 0, 0, 1.3, GW, .4, 1, .05, RED ? .3 : .9, 3); light(x, y, 1.3, 6, 12, .35, [255, 240, 210], .06, 1);
      for (let i = 0; i < 7; i++) { const a = rnd() * TAU, v = R(8, 20); spark(1, AIR, x, y, 0, 0, 1.3, Math.cos(a) * v, Math.sin(a) * v, R(1, 5), R(.1, .3), rnd() < .6 ? 0 : 1); }
      break;
    case 'horse': dustPuffs(LOW, x, y, 5, 3, 5, DST, .4, 1.6); for (let i = 0; i < 4; i++) chunk(0, AIR, x, y, 0, 0, .3, R(-5, 5), R(-5, 5), R(3, 7), .25, pick(['#4a3a28', '#5c4a34']), 1.6); break;
    case 'trac': case 'bager':
      dustPuffs(LOW, x, y, 6, 4.5, 6, rnd() < .5 ? DST : MUD, .45, 2);
      for (let i = 0; i < 6; i++) chunk(0, AIR, x, y, 0, 0, .5, R(-6, 6), R(-6, 6), R(4, 9), R(.25, .5), pick(['#4a3a28', '#5c4a34', '#55524c']), 2.5);
      sparksBurst(AIR, x, y, 1, 4, 14, [0, 1], .3, 4); addShake(x, y, .05);
      break;
    case 'divers':
      for (let i = 0; i < 10; i++) { const a = rnd() * TAU, v = R(2, 6); const p = mk(AIR, DROP, x, y, 0, 0, .8, R(.4, .7)); if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.vz = R(2, 5); p.g = 14; p.min = 1; p.max = 2.4; p.s0 = .12; } }
      { const p = smk(0, AIR, x, y, 0, 0, .6, STM, .5, 2, .8, .3); if (p) p.vz = .6; }
      break;
    case 'kotlik': { const p = smk(0, AIR, x, y, 0, 0, 1, STM, .5, 2.4, 1.2, .4); if (p) p.vz = 1.2; break; }
    default:
      dustPuffs(LOW, x, y, 3, 2.2, 3, DST, .35, 1.2);
      for (let i = 0; i < 3; i++) { const a = rnd() * TAU, v = R(6, 14); spark(0, AIR, x, y, 0, 0, 1.1, Math.cos(a) * v, Math.sin(a) * v, R(1, 4), R(.08, .2), rnd() < .5 ? 0 : 1); }
  }
}
function waterFx(x0, y0, x1, y1, t, z0, air) {
  const sh = z0 == null ? nearestUnit(x0, y0, 6) : null;
  if (z0 == null) z0 = sh && sh.type === 'fire' ? 2.2 : 3.2;
  if (air == null) air = isAirU(nearestUnit(x1, y1, 8));
  JET.push({ x0, y0, z0, x1: x1 + R(-.8, .8), y1: y1 + R(-.8, .8), z1: air ? airZ() : .2, age: Math.max(0, t || 0), life: .5, wet: !air, ad: 0, am: 0 });
}
function birdFx(f) {
  const tg = nearestUnit(f.x2, f.y2, 8);
  BIRD.push({ x0: f.x, y0: f.y, x1: f.x2, y1: f.y2, z1: isAirU(tg) ? airZ() : .8, age: Math.max(0, f.t), life: .5, hit: false, prey: tg && (tg.type === 'drone' || tg.type === 'realdron' || tg.type === 'cmel'), side: rnd() < .5 ? -1 : 1 });
}
function sprayFx(f) {
  const r = f.r || 75;
  decal(f.x, f.y, 'tox', pick(SP.dec.tox), r * R(.75, .95), rnd() * TAU, 45, .9, { fin: 1.5, phys: 1 });
  if (!vis(f.x, f.y, r * K + 80)) return;
  const n = Math.round(16 * (.5 + .5 * LOD));
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * .8;
    const p = smk(1, AIR, f.x, f.y, Math.cos(a) * d, Math.sin(a) * d, R(3, 9), TOX, R(5, 9), R(14, 24), R(3.5, 5.5), R(.2, .32));
    if (p) { p.vz = R(-1.2, -.3); p.vx = Math.cos(a) * R(1, 4); p.vy = Math.sin(a) * R(1, 4); p.drag = .6; p.wind = 1; p.fade = 1.1; }
  }
  for (let i = 0; i < 26 * LOD; i++) {
    const a = rnd() * TAU, d = Math.sqrt(rnd()) * r * .8, p = mk(AIR, DROP, f.x, f.y, Math.cos(a) * d, Math.sin(a) * d, R(4, 10), R(.8, 1.4));
    if (p) { p.vz = R(-6, -2); p.g = 4; p.wind = .6; p.s0 = .12; p.min = 1; p.max = 2; p.col = 'rgba(200,214,90,.85)'; }
  }
}
function steamFx(f) {
  if (!vis(f.x, f.y, 60)) return;
  for (let i = 0; i < 2; i++) { const p = smk(0, AIR, f.x, f.y, R(-.6, .6), R(-.6, .6), R(1.5, 2.5), STM, R(.6, 1), R(2.5, 4), R(2, 3), R(.25, .38)); if (p) { p.vz = R(1, 2); p.drag = .8; p.wind = .8; } }
}
// unit death
const VEXP = { bager: [1.05, 9], trac: [.95, 8], cmel: [1.2, 12], fire: [.8, 6], police: [.75, 6], kotlik: [.65, 5] };
const GEAR = { dom: 'fork', scoot: 'scoot', ars: 'can', fence: 'sabre', horse: 'saddle', sokol: 'glove', divers: 'fins' };
function deathFx(f) {
  const ut = f.ut, x = f.x, y = f.y, side = f.side;
  const ve = VEXP[ut];
  if (ve) {
    explode(x, y, 0, ve[0], { cols: VCOL[ut], side, fire: ve[1], wreck: true });
    if (ut === 'kotlik') {
      decal(x + R(-2, 2), y + R(-2, 2), 'big', SP.dec.goulash[0], R(4, 6), rnd() * TAU, 120, .9);
      if (vis(x, y, 80)) for (let i = 0; i < 10; i++) { const p = smk(1, AIR, x, y, R(-2, 2), R(-2, 2), 1, STM, 1.5, R(5, 8), R(2, 3.5), .45); if (p) { p.vz = R(3, 7); p.drag = 1; } }
    }
    if (ut === 'fire' && vis(x, y, 80)) for (let i = 0; i < 24; i++) { const a = rnd() * TAU, v = R(3, 10); const p = mk(AIR, DROP, x, y, 0, 0, 1.5, R(.5, 1)); if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.vz = R(3, 9); p.g = 16; p.s0 = .14; p.min = 1; p.max = 2.6; } }
    if (ut === 'police' && vis(x, y, 80)) sparksBurst(AIR, x, y, 1.5, 10, 16, [3], .5, 6);
    if (ut === 'cmel') { const a = rnd() * TAU; decal(x - Math.cos(a) * 10, y - Math.sin(a) * 10, 'big', pick(SP.dec.scorch), 9, a, 160, .8); }
    return;
  }
  if (ut === 'drone' || ut === 'realdron') {
    const z = airZ();
    addShake(x, y, .12); light(x, y, z, 26, 40, RED ? .4 : .85, [255, 214, 160], .22, 2);
    later(R(.6, .9), () => decal(x + R(-2, 2), y + R(-2, 2), 'gear', SP.dec.scrap[0], 2.2, rnd() * TAU, 90, .9, { min: 4 }));
    if (!vis(x, y, 80)) return;
    glow(AIR, x, y, 0, 0, z, GW, 1.4, 3.6, .1, RED ? .4 : 1, 10); glow(AIR, x, y, 0, 0, z, GO, 3, 6, .3, .4, 14);
    for (let i = 0; i < 6; i++) { const p = fire(2, AIR, x, y, R(-.8, .8), R(-.8, .8), z, R(.7, 1.1), R(1.8, 2.8), R(.3, .55), 0); if (p) { p.vz = R(0, 3); p.drag = 3; p.grow = 1; p.h0 = 0; p.toSmk = 1; } }
    sparksBurst(AIR, x, y, z, 14, 20, [3, 0, 1], .6, 6);
    const cols = VCOL[ut];
    for (let i = 0; i < 9; i++) { const c = chunk(1, AIR, x, y, 0, 0, z, R(-6, 6), R(-6, 6), R(-1, 5), R(.18, .45), i === 0 ? SIDEC[side] : pick(cols), R(4, 7)); if (c && i < 2) c.trail = 2; }
    for (let i = 0; i < 3; i++) { const p = smk(1, AIR, x, y, R(-1, 1), R(-1, 1), z, GRY, .8, R(3, 5), R(2, 3), .45); if (p) p.vz = R(.5, 1.5); }
    return;
  }
  // infantry / riders: dust burst, dropped gear (no gore)
  const water = ter(x, y) === 5;
  if (!water) {
    const g = GEAR[ut];
    if (g) decal(x + R(-1.5, 1.5), y + R(-1.5, 1.5), 'gear', SP.gear[g], ut === 'horse' ? 2.6 : 2.1, rnd() * TAU, 90, 1, { min: 7, hide: .55 });
    decal(x + R(-2, 2), y + R(-2, 2), 'gear', SP.gear['rag' + (side === 'M' ? 'M' : 'R')], 1.8, rnd() * TAU, 90, 1, { min: 6, hide: .55 });
    if (ut === 'scoot') decal(x + R(-2, 2), y + R(-2, 2), 'egg', pick(SP.dec.egg), 1.4, rnd() * TAU, 70, .9, { min: 3 });
    decal(x, y, 'tox', pick(SP.dec.dust), ut === 'horse' ? 5 : 3.5, rnd() * TAU, 30, .7);
  }
  if (!vis(x, y, 60)) return;
  if (water) {
    for (let i = 0; i < 16; i++) { const a = rnd() * TAU, v = R(2, 6); const p = mk(AIR, DROP, x, y, 0, 0, .3, R(.5, .9)); if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.vz = R(3, 7); p.g = 15; p.s0 = .13; p.min = 1; p.max = 2.6; } }
    for (let i = 0; i < 3; i++) { const p = smk(1, LOW, x, y, R(-1, 1), R(-1, 1), .2, STM, .8, 3, 1.2, .35); if (p) p.vz = .5; }
  } else {
    const big = ut === 'horse' ? 1.6 : 1;
    dustPuffs(LOW, x, y, Math.round(8 * big), 3.2 * big, 7 * big, DST, .5, 1.7);
    dustPuffs(AIR, x, y, 3, 2.4 * big, 3, DST, .3, 1.4);
  }
  for (let i = 0; i < 4; i++) { const a = rnd() * TAU, v = R(2, 6); chunk(0, AIR, x, y, 0, 0, 1, Math.cos(a) * v, Math.sin(a) * v, R(3, 7), R(.2, .35), i === 0 ? SIDEC[side] : pick(['#5a5048', '#3a3a36', '#7a6a50']), R(3, 5)); }
  if (ut === 'sokol') for (let i = 0; i < 12; i++) feather(x, y, 1.5);
  if (ut === 'ars') { fireFlare(x, y, .35); decal(x, y, 'bang', pick(SP.dec.small), 2.4, rnd() * TAU, 60, .9); }
}
function feather(x, y, z) {
  const p = mk(AIR, FTH, x, y, R(-.5, .5), R(-.5, .5), z, R(1.6, 2.8));
  if (p) { p.vx = R(-4, 4); p.vy = R(-4, 4); p.vz = R(1, 4); p.g = 3; p.drag = 2.8; p.s0 = R(.22, .32); p.min = 2.4; p.max = 6; p.col = pick(['#6b5a48', '#d8d0c0', '#8a7a66', '#4a3e32']); p.wind = .5; }
}
function fireFlare(x, y, sc) {
  light(x, y, 1, 30 * sc + 10, 40, .8, [255, 150, 60], .7, 1.5);
  if (!vis(x, y, 80)) return;
  for (let i = 0; i < 10 * sc + 4; i++) { const p = fire(2, AIR, x, y, R(-1.5, 1.5) * sc, R(-1.5, 1.5) * sc, R(0, 1), R(1.2, 2) * sc + .6, R(3, 5) * sc + 1, R(.4, .8), 0); if (p) { p.vz = R(3, 7); p.drag = 2.5; p.buoy = 3; p.grow = 1; p.h0 = 1; p.toSmk = 1; } }
}
// building destroyed
const BEXP = { chatka: [1.1, 14, 'wood'], posed: [.85, 10, 'wood'], vajco: [.95, 10, 'wood'], barik: [.7, 0, 'metal'], delo: [.8, 0, 'water'], kamera: [.55, 0, 'elec'], pasca: [.45, 0, 'pyro'] };
function bldFx(f) {
  const x = f.x, y = f.y, cfg = BEXP[f.bt] || [.8, 0, 'wood'], sc = cfg[0], mat = cfg[2];
  addShake(x, y, .45 * sc);
  decal(x, y, 'big', mat === 'metal' || mat === 'elec' ? SP.dec.scrap[0] : pick(SP.dec.rubble), 6 * sc, rnd() * TAU, 180, .95, { fin: .5, min: 4 });
  if (cfg[1]) { decal(x, y, 'big', pick(SP.dec.scorch), 8 * sc, rnd() * TAU, 160, .85, { fin: 3 }); wreckFire(x, y, 3 * sc, cfg[1], sc); light(x, y, 3, 50 * sc, 70, .8, [255, 150, 60], 1.2, 1.2); }
  if (mat === 'water') decal(x, y, 'wet', pick(SP.dec.wet), 9, rnd() * TAU, 50, .9);
  if (mat === 'pyro') { for (let i = 0; i < 7; i++) later(R(0, .5), () => bang(x + R(-6, 6), y + R(-6, 6), .8)); return; }
  onOrDefer(x, y, 300, () => bldParts(f, x, y, sc, mat, cfg));
}
function bldParts(f, x, y, sc, mat, cfg) {
  // collapse dust cloud
  const nD = Math.round((12 + 10 * sc) * LOD);
  for (let i = 0; i < nD; i++) {
    const a = rnd() * TAU, d = R(0, 3) * sc, v = R(4, 11) * sc;
    const p = smk(2, AIR, x, y, Math.cos(a) * d, Math.sin(a) * d, R(.5, 3), rnd() < .7 ? DST : GRY, R(2, 3.5) * sc, R(7, 12) * sc, R(2.5, 4.5), R(.4, .6));
    if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v * .8; p.vz = R(.5, 3); p.drag = 1.6; p.fade = 1.1; }
  }
  const cols = mat === 'wood' ? WOODC : mat === 'water' ? METALC : METALC, nC = Math.round((14 + 10 * sc) * LOD);
  for (let i = 0; i < nC; i++) {
    const a = rnd() * TAU, v = R(3, 14) * sc;
    const c = chunk(2, AIR, x, y, R(-1, 1), R(-1, 1), R(1, 4), Math.cos(a) * v, Math.sin(a) * v * .85, R(5, 16), R(.3, .8) * Math.sqrt(sc), pick(cols), R(5, 9));
    if (c) { if (mat === 'wood') { c.asp = R(2.5, 5); c.max = 12; } if (f.bt === 'barik' && rnd() < .2) { c.col = '#151515'; c.asp = 1; } if (cfg[1] && rnd() < .2) c.trail = 1; }
  }
  if (f.bt === 'vajco') for (let i = 0; i < 6; i++) decal(x + R(-8, 8), y + R(-8, 8), 'egg', pick(SP.dec.egg), R(1.2, 1.8), rnd() * TAU, 70, .9, { min: 3 });
  if (mat === 'metal') sparksBurst(AIR, x, y, 1.5, 14, 22, [0, 1, 2], .5, 8);
  if (mat === 'elec') { glow(AIR, x, y, 0, 0, 5, GB, 2, 6, .18, RED ? .35 : .9, 14); light(x, y, 5, 30, 40, .8, [170, 205, 255], .25, 2); sparksBurst(AIR, x, y, 5, 22, 18, [3, 3, 0], .8, 6); }
  if (mat === 'water') for (let i = 0; i < 30; i++) { const a = rnd() * TAU, v = R(3, 12); const p = mk(AIR, DROP, x, y, 0, 0, 2, R(.5, 1)); if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.vz = R(3, 10); p.g = 16; p.s0 = .14; p.min = 1; p.max = 2.6; } }
  if (cfg[1]) fireFlare(x, y, sc);
}
function debFx(f, seen) {
  // sim debris (buildings, train hits): a chunk each, plus a dust puff per burst
  if (!vis(f.x, f.y, 120)) return;
  const k = Math.round(f.x) + ',' + Math.round(f.y);
  if (!seen.has(k)) { seen.add(k); dustPuffs(AIR, f.x, f.y, 4, 3.5, 5, DST, .4, 1.6); }
  const c = chunk(1, AIR, f.x, f.y, 0, 0, R(.5, 2), f.vx * .35, f.vy * .35, R(5, 13), R(.3, .6), f.col && f.col[0] === '#' && f.col.length === 7 ? f.col : pick(SCRAP), R(5, 8));
  if (c) c.drag = .4;
}

// ---------------- burning cars ----------------
function carFireStart(c, r, whoomp) {
  if (r.em) return;
  r.em = { k: 'car', x: c.x, y: c.y, a: c.a || 0, len: 2.1, wid: .85, t: 0, life: 1e9, sc: 1, int: 0, af: 0, as: 0, ae: 0, ast: 0, c };
  EM.push(r.em);
  if (!r.dec) r.dec = decal(c.x, c.y, 'big', pick(SP.dec.charred), 3.3, c.a || 0, 900, .95, { fin: 18, min: 4, phys: 1 });
  if (!whoomp) return;
  addShake(c.x, c.y, .28);
  light(c.x, c.y, 2, 45, 60, RED ? .55 : 1, [255, 170, 80], .55, 1.5);
  if (!vis(c.x, c.y, 120)) return;
  glow(AIR, c.x, c.y, 0, 0, 1.5, GO, 5, 11, .35, RED ? .3 : .7, 16);
  for (let i = 0; i < 14; i++) {
    const a = rnd() * TAU, v = R(2, 7), p = fire(3, AIR, c.x, c.y, R(-2, 2), R(-1, 1), R(.3, 1.2), R(1.4, 2.2), R(3.5, 5.5), R(.45, .9), 0);
    if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.vz = R(3, 8); p.drag = 2.6; p.buoy = 3.5; p.grow = 1; p.h0 = rnd() < .5 ? 0 : 1; p.toSmk = 1; }
  }
  sparksBurst(AIR, c.x, c.y, 1, 10, 14, [1, 2], .7, 8);
}
function carBurnOut(c, r) {
  if (r.em) { r.em.done = true; r.em = null; }
  if (r.dec) { r.dec.age = Math.max(r.dec.age, r.dec.fin); r.dec.life = 1e9; } else r.dec = decal(c.x, c.y, 'big', pick(SP.dec.charred), 3.3, c.a || 0, 1e9, .95, { fin: .1, min: 4, phys: 1 });
  smoulder(c.x, c.y, 28, false);
  light(c.x, c.y, 2, 35, 50, .75, [255, 140, 50], .7, 1.2);
  if (!vis(c.x, c.y, 120)) return;
  for (let i = 0; i < 12; i++) { const a = rnd() * TAU, v = R(2, 6); const p = smk(2, AIR, c.x, c.y, R(-1.5, 1.5), R(-1, 1), R(.5, 2), BLK, R(1.5, 2.5), R(6, 10), R(3, 5.5), .55); if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.vz = R(1, 4); p.drag = 1.5; } }
  for (let i = 0; i < 8; i++) { const p = fire(2, AIR, c.x, c.y, R(-2, 2), R(-.8, .8), R(0, 1), R(1, 1.6), R(2.5, 4), R(.4, .7), 0); if (p) { p.vz = R(2, 6); p.grow = 1; p.h0 = 1; p.drag = 2; p.buoy = 3; } }
  for (let i = 0; i < 32 * LOD; i++) { const e = ember(1, AIR, c.x, c.y, R(-2, 2), R(-1, 1), R(.5, 2), R(1.5, 3.8)); if (e) { e.vx = R(-5, 5); e.vy = R(-5, 5); e.vz = R(4, 11); } }
  sparksBurst(AIR, c.x, c.y, 1, 14, 12, [1, 2, 2], .8, 9);
}
function carExtinguished(c, r) {
  if (r.em) { r.em.done = true; r.em = null; }
  decal(c.x, c.y, 'wet', pick(SP.dec.wet), R(5, 7), rnd() * TAU, 45, .9, { phys: 1 });
  smoulder(c.x, c.y, 6, true);
  if (!vis(c.x, c.y, 120)) return;
  for (let i = 0; i < 14; i++) { const p = smk(2, AIR, c.x, c.y, R(-2, 2), R(-1, 1), R(.5, 1.5), STM, R(1.2, 2), R(5, 8.5), R(2, 3.8), R(.45, .6)); if (p) { p.vz = R(3, 7); p.vx = R(-2, 2); p.vy = R(-2, 2); p.drag = 1.2; } }
}
function carsUpdate() {
  for (const c of S0.cars) {
    let r = carSt.get(c);
    if (!r) {
      r = { st: c.st, em: null, dec: null }; carSt.set(c, r);
      if (c.st === 1) carFireStart(c, r, false);
      else if (c.st === 2) r.dec = decal(c.x, c.y, 'big', pick(SP.dec.charred), 3.3, c.a || 0, 1e9, .95, { fin: .1, min: 4, phys: 1 });
      continue;
    }
    if (r.st === c.st) continue;
    const from = r.st; r.st = c.st;
    if (c.st === 1) carFireStart(c, r, true);
    else if (c.st === 2) carBurnOut(c, r);
    else if (c.st === 0 && from === 1) carExtinguished(c, r);
  }
}

// ---------------- emitters (car fires, wreck fires, smoulder, steam) ----------------
function emitIntensity(e) {
  if (e.k === 'car') {
    const c = e.c, t = c.t; let i = clamp((28 - t) / 2.2, .35, 1);
    if (t < 6) i *= .35 + .65 * t / 6;
    if (c.ext > 0) i *= 1 - .65 * clamp(c.ext / 2.5, 0, 1);
    return i;
  }
  const u = e.t / e.life; return e.k === 'wreck' ? Math.pow(1 - u, .7) * clamp(e.t / .4, .3, 1) : 1 - u;
}
function emitUpdate(e, dt) {
  e.t += dt; e.int = emitIntensity(e);
  if (e.k !== 'car' && e.t >= e.life) e.done = true;
  if (e.done || dt <= 0) return;
  const on = vis(e.x, e.y, e.k === 'car' || e.k === 'wreck' ? 500 : 200), near = vis(e.x, e.y, 80);
  if (!on) return;
  const i = e.int, lod = LOD, ca = Math.cos(e.a), sa = Math.sin(e.a), sc = e.sc || 1;
  const pos = (spread) => { const l = R(-e.len, e.len) * spread, w = R(-e.wid, e.wid) * spread; return [ca * l - sa * w, sa * l + ca * w]; };
  if (e.k === 'car' || e.k === 'wreck') {
    const big = e.k === 'wreck' ? .7 + .5 * sc : 1;
    if (near) {
      e.af += dt * 30 * i * lod * big;
      while (e.af >= 1) {
        e.af--;
        const [x, y] = pos(.85), p = fire(2, LOW, e.x, e.y, x, y, R(0, .6), R(1.2, 2.1) * Math.sqrt(big) / Math.sqrt(lod), R(.35, .7), R(.35, .75), 1);
        if (p) { p.vz = R(2.5, 5) * (.6 + .4 * i); p.buoy = 2.5; p.drag = 1.4; p.turb = R(1.5, 3); p.h0 = rnd() < .35 ? 0 : 1; p.h1 = 8; p.wind = .25; p.rot = clamp(G.WIND.x * .03, -.4, .4) + R(-.2, .2); }
      }
      e.ae += dt * 4 * i * lod * big;
      while (e.ae >= 1) { e.ae--; const [x, y] = pos(.7); ember(0, AIR, e.x, e.y, x, y, R(1, 3), R(1.5, 3.2)); }
    }
    e.as += dt * 9 * Math.max(.5, i) * (.5 + .5 * lod) * big;
    while (e.as >= 1) {
      e.as--;
      const [x, y] = pos(.6), p = smk(2, AIR, e.x, e.y, x, y, R(2, 3.5), i > .45 ? BLK : GRY, R(2, 3) * big / Math.sqrt(lod), R(9, 15) * big / Math.sqrt(lod), R(5, 8.5), R(.55, .7) * (.6 + .4 * i));
      if (p) { p.vz = R(2.5, 4.5); p.buoy = .4; p.drag = .35; p.fade = 1; p.vx = R(-.8, .8); p.vy = R(-.8, .8); p.lit = i; }
    }
    if (e.k === 'car' && e.c.ext > 0) {
      e.ast += dt * 7;
      while (e.ast >= 1) { e.ast--; const [x, y] = pos(.8), p = smk(1, AIR, e.x, e.y, x, y, R(.5, 1.5), STM, R(1, 1.6), R(4, 7), R(1.6, 2.6), .45); if (p) { p.vz = R(2.5, 5); p.drag = .9; } }
    }
  } else if (e.k === 'smoulder') {
    e.as += dt * 2.2 * i;
    while (e.as >= 1) { e.as--; const [x, y] = pos(.6), p = smk(0, AIR, e.x, e.y, x, y, R(.5, 1.5), GRY, R(.8, 1.3), R(5, 9), R(4, 6.5), .3 * (.4 + .6 * i)); if (p) { p.vz = R(1.2, 2.4); p.drag = .4; p.buoy = .2; } }
    if (near) { e.ae += dt * 1.2 * i; while (e.ae >= 1) { e.ae--; ember(0, AIR, e.x, e.y, R(-1.5, 1.5), R(-.8, .8), .4, R(1, 2)); } }
  } else if (e.k === 'steam') {
    e.as += dt * 5 * i;
    while (e.as >= 1) { e.as--; const [x, y] = pos(.7), p = smk(0, AIR, e.x, e.y, x, y, R(.4, 1.2), STM, R(.8, 1.3), R(4, 6.5), R(1.8, 3), .38 * (.4 + .6 * i)); if (p) { p.vz = R(1.5, 3.5); p.drag = .7; } }
  }
}

// ---------------- ambient: dust trails, exhaust, ruts ----------------
const DUSTR = { trac: 7, bager: 6, horse: 8, police: 5, fire: 5, kotlik: 3.5, scoot: 2.5, dom: .8, fence: .8, ars: .5, sokol: .8, divers: .8 };
const RUT = { trac: 'trk', bager: 'trk', police: 'tyr', fire: 'tyr', kotlik: 'tyr', horse: 'hoof' };
function ambient(dt) {
  if (!(dt > 0) || !G.motion || env.s < .42) return;
  const vw = env.vw, vh = env.vh;
  for (const u of S0.units) {
    if (!u._v) continue;
    const T = G.UT[u.type]; if (!T || T.air) continue;
    const sx = env.X(u.x), sy = env.Y(u.y); if (sx < -80 || sx > vw + 80 || sy < -80 || sy > vh + 80) continue;
    let st = UST.get(u); if (!st) { st = { d: 0, e: R(0, .3), lx: u.x, ly: u.y }; UST.set(u, st); }
    const m = G.motion(u), v = m.v, a = m.a, ca = Math.cos(a), sa = Math.sin(a);
    const tr = ter(u.x, u.y), soft = tr === 0 || tr === 2;
    const heavy = u.type === 'trac' || u.type === 'bager';
    if (v > 4) {
      const rate = (DUSTR[u.type] || 1) * Math.min(1.6, v / Math.max(8, T.spd * .6)) * (soft ? 1 : VEH[u.type] ? .25 : 0);
      st.d += dt * rate * LOD;
      while (st.d >= 1) {
        st.d--;
        const back = R(1.5, 3.5), lat = R(-1.5, 1.5), big = VEH[u.type] || u.type === 'horse' ? 1 : .55;
        const p = smk(0, LOW, u.x, u.y, -ca * back - sa * lat, -sa * back + ca * lat, .3, soft ? DST : LGT, .9 * big, R(2.6, 4.2) * big, R(1.3, 2.4), soft ? R(.22, .32) : .12);
        if (p) { p.vx = -ca * v * .25 + R(-1, 1); p.vy = -sa * v * .25 + R(-1, 1); p.vz = R(.3, 1); p.drag = 1.6; p.wind = .6; }
      }
    }
    if (heavy || u.type === 'kotlik') {
      st.e -= dt * (1 + v / 6);
      if (st.e <= 0) {
        st.e = R(.22, .4);
        const p = smk(0, AIR, u.x, u.y, -ca * 1.2, -sa * 1.2, 3.2, u.type === 'kotlik' ? GRY : BLK, .35, R(1.6, 2.6), R(1.2, 2), u.type === 'kotlik' ? .25 : .32);
        if (p) { p.vz = R(1, 2); p.drag = 1; p.wind = 1; }
      }
    }
    const rk = RUT[u.type];
    if (rk && soft && env.s > .6) {
      const d = Math.hypot(u.x - st.lx, u.y - st.ly);
      if (d > 3.6) { decal((u.x + st.lx) / 2, (u.y + st.ly) / 2, 'rut', SP.dec[rk][0], u.type === 'horse' ? 1.6 : u.type === 'bager' ? 2.3 : 2, Math.atan2(u.y - st.ly, u.x - st.lx), 40, .65, { fin: .1 }); st.lx = u.x; st.ly = u.y; }
    } else { st.lx = u.x; st.ly = u.y; }
  }
}

// ---------------- update ----------------
const debSeen = new Set();
function ingest(f) {
  switch (f.k) {
    case 'shot': shotFx(f); break;
    case 'egg': case 'crk': throwFx(f); break;
    case 'clash': clashFx(f); break;
    case 'water': waterFx(f.x, f.y, f.x2, f.y2, f.t); break;
    case 'bird': birdFx(f); break;
    case 'spray': sprayFx(f); break;
    case 'bang': bang(f.x, f.y, 1); break;
    case 'puff': if (f.ut) deathFx(f); else if (f.bt) bldFx(f); else { if (vis(f.x, f.y, 60)) dustPuffs(AIR, f.x, f.y, 6, 3, 5, DST, .45, 1.5); } break;
    case 'deb': debFx(f, debSeen); break;
    case 'steam': steamFx(f); break;
    // 'spark' and 'smoke' are replaced by the car-state effects
  }
}
function update(rdt, gdt, e) {
  const t0 = performance.now();
  env = e; frameNo++;
  const S = e.S; if (!S) return;
  if (!SP) build();
  if (S !== S0) { reset(); S0 = S; }
  K = kOf(e.s); RED = !!e.reduced; NIGHT = e.night || 0;
  LOD = clamp((e.s - .12) / .75, .3, 1);
  const dt = gdt > 0 ? gdt : 0; gt += dt;
  shT += rdt; trauma = Math.max(0, trauma - rdt * 2.3);
  // new sim effects
  debSeen.clear();
  for (const f of S.fx) { if (f._fx || f.t < 0) continue; f._fx = 1; try { ingest(f); } catch (err) { if (!update.err) { update.err = 1; console.error('FX ingest', f.k, err); } } }
  carsUpdate();
  if (dt > 0) advance(dt);
  FX.stats.upd = performance.now() - t0;
}
function advance(dt) {
  {
    for (let i = DEF.length - 1; i >= 0; i--) { const d = DEF[i]; d.t += dt; if (d.t > .6) DEF.splice(i, 1); else if (vis(d.x, d.y, d.m)) { DEF.splice(i, 1); d.fn(); } }
    // scheduled sub-events (gun bursts, crackles)
    for (let i = SCH.length - 1; i >= 0; i--) { const s = SCH[i]; s.t -= dt; if (s.t <= 0) { SCH.splice(i, 1); s.fn(); } }
    for (let i = EM.length - 1; i >= 0; i--) { const m = EM[i]; emitUpdate(m, dt); if (m.done) EM.splice(i, 1); }
    ambient(dt);
    stepProj(dt); stepTracers(dt); stepJets(dt); stepBirds(dt);
    stepParts(dt);
    for (let i = DEC.length - 1; i >= 0; i--) { const d = DEC[i]; d.age += dt; if (d.age >= d.life) { DEC.splice(i, 1); DCNT[d.cat]--; } }
    for (let i = LT.length - 1; i >= 0; i--) { const l = LT[i]; l.age += dt; if (l.age >= l.life && l.drawn) LT.splice(i, 1); }
  }
}
function stepParts(dt) {
  const W = G.WIND || { x: 0, y: 0 };
  let w = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p.age < 0) { p.age += dt; P[w++] = p; continue; }
    p.age += dt;
    if (p.age >= p.life && (p.drawn || p.age > p.life + .4)) { pool.push(p); continue; }
    if (!p.rest) {
      if (p.drag) { const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; p.vz *= d; }
      p.vz += (p.buoy - p.g) * dt;
      let wf = p.wind; if (wf && p.T === SMK) wf *= Math.min(1, .3 + p.z / 14);
      p.x += (p.vx + W.x * wf) * dt; p.y += (p.vy + W.y * wf) * dt; p.z += p.vz * dt;
      if (p.turb) p.x += Math.sin(p.age * 11 + p.seed) * p.turb * dt;
      if (p.T === FTH) { p.x += Math.sin(p.age * 5 + p.seed) * 1.6 * dt; p.rot = Math.sin(p.age * 4 + p.seed) * .9 + p.seed; }
      else p.rot += p.vr * dt;
      if (p.z < 0) {
        if (p.g > 0) {
          if (p.bounce > .05 && p.vz < -2.5) { p.z = -p.z * .3; p.vz = -p.vz * p.bounce; p.vx *= .5; p.vy *= .5; p.vr *= .5; p.bounce *= .5; }
          else {
            p.z = 0; p.vz = 0; p.vx = 0; p.vy = 0; p.vr = 0; p.rest = true;
            if (p.T === CHK) { p.L = LOW; if (p.trail) p.trail = 0; }
            if (p.T === DROP || p.T === SPK) p.life = Math.min(p.life, p.age + .05);
          }
        } else p.z = 0;
      }
      if (p.trail && p.z > .3) {
        p.tt -= dt;
        if (p.tt <= 0) {
          p.tt = .035;
          if (p.trail === 1) { const q = fire(0, AIR, p.ax, p.ay, p.x, p.y, p.z, .5, .2, R(.2, .35), 0); if (q) { q.h0 = 2; q.vz = .5; } }
          if (rnd() < .5) { const q = smk(0, AIR, p.ax, p.ay, p.x, p.y, p.z, p.trail === 1 ? BLK : GRY, .4, R(1.6, 2.6), R(.9, 1.6), .4); if (q) q.vz = .3; }
        }
      }
      if (p.toSmk === 1 && p.age > p.life * .42) {
        p.toSmk = 2;
        const u = p.age / p.life, sz = p.s0 + (p.s1 - p.s0) * (1 - (1 - u) * (1 - u));
        const q = smk(1, p.L, p.ax, p.ay, p.x, p.y, p.z, rnd() < .65 ? BLK : GRY, sz * .8, sz * R(1.8, 2.5), R(2.5, 5), R(.4, .55));
        if (q) { q.vx = p.vx * .5; q.vy = p.vy * .5; q.vz = Math.max(.8, p.vz * .6); q.drag = 1; q.buoy = .5; q.age = 0; q.lit = 1; q.over = 1; }
      }
    }
    P[w++] = p;
  }
  P.length = w;
}
function stepProj(dt) {
  for (let i = PROJ.length - 1; i >= 0; i--) {
    const p = PROJ[i]; p.age += dt; p.rot += p.vr * dt;
    const q = Math.min(1, p.age / p.T);
    if (p.k === 'crk' && q < 1) {
      p.tt -= dt;
      if (p.tt <= 0) {
        p.tt = .03;
        const x = p.x0 + (p.x1 - p.x0) * q, y = p.y0 + (p.y1 - p.y0) * q, z = p.z0 + (p.z1 - p.z0) * q + 4 * p.h * q * (1 - q);
        if (vis(x, y, 30)) {
          spark(0, AIR, x, y, 0, 0, z, R(-4, 4), R(-4, 4), R(-1, 3), R(.08, .2), rnd() < .5 ? 0 : 1);
          if (rnd() < .45) { const s = smk(0, AIR, x, y, 0, 0, z, LGT, .15, R(.6, 1.1), R(.4, .7), .3); if (s) s.wind = .5; }
        }
      }
    }
    if (q >= 1) {
      PROJ.splice(i, 1);
      const ang = Math.atan2(p.y1 - p.y0, p.x1 - p.x0);
      if (p.k === 'egg') eggImpact(p.x1, p.y1, p.z1, ang, p.air);
      else bang(p.x1, p.y1, .6);
    }
  }
}
function stepTracers(dt) {
  for (let i = TRC.length - 1; i >= 0; i--) {
    const t = TRC[i];
    if (t.done) { if (t.drawn) TRC.splice(i, 1); continue; }
    t.pos += t.v * dt;
    if (t.pos >= t.d) { t.pos = t.d; t.done = true; impactFx(t.x1, t.y1, t.z1, t.hit || 'ground', t.ux, t.uy); }
  }
}
function stepJets(dt) {
  for (let i = JET.length - 1; i >= 0; i--) {
    const j = JET[i]; j.age += dt;
    const head = Math.min(1, j.age / .14), tail = clamp((j.age - .32) / .16, 0, 1);
    if (j.age >= j.life) { JET.splice(i, 1); continue; }
    if (!vis((j.x0 + j.x1) / 2, (j.y0 + j.y1) / 2, 200)) continue;
    // droplets shed along the stream
    j.ad += dt * 70 * LOD;
    while (j.ad >= 1) {
      j.ad--;
      const q = tail + (head - tail) * rnd(), P0 = jetPt(j, q);
      const p = mk(AIR, DROP, P0[0], P0[1], 0, 0, P0[2], R(.25, .5));
      if (p) { p.vx = R(-2, 2) + (j.x1 - j.x0) * .3; p.vy = R(-2, 2) + (j.y1 - j.y0) * .3; p.vz = R(-1, 2); p.g = 14; p.s0 = .12; p.min = 1; p.max = 2.2; p.drag = 1; }
    }
    if (head >= 1 && tail < 1) {
      j.am += dt * 22 * LOD;
      while (j.am >= 1) {
        j.am--;
        const a = rnd() * TAU, v = R(2, 7), p = mk(AIR, DROP, j.x1, j.y1, 0, 0, j.z1 + .2, R(.3, .6));
        if (p) { p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.vz = R(1, 5); p.g = 14; p.s0 = .13; p.min = 1; p.max = 2.4; }
        if (rnd() < .3) { const s = smk(0, AIR, j.x1, j.y1, R(-.8, .8), R(-.8, .8), j.z1 + .3, STM, .6, R(2.2, 3.4), R(.6, 1), .3); if (s) { s.vz = R(.3, 1.2); s.drag = 1.5; } }
      }
      if (j.wet) { j.wet = false; decal(j.x1, j.y1, 'wet', pick(SP.dec.wet), R(3, 4.5), rnd() * TAU, 35, .75); }
    }
  }
}
function jetPt(j, q) {
  const d = Math.hypot(j.x1 - j.x0, j.y1 - j.y0), h = Math.min(12, d * .22);
  return [j.x0 + (j.x1 - j.x0) * q, j.y0 + (j.y1 - j.y0) * q, j.z0 + (j.z1 - j.z0) * q + 4 * h * q * (1 - q)];
}
function stepBirds(dt) {
  for (let i = BIRD.length - 1; i >= 0; i--) {
    const b = BIRD[i]; b.age += dt;
    if (!b.hit && b.age >= b.life * .75) {
      b.hit = true;
      if (vis(b.x1, b.y1, 60)) {
        for (let k = 0; k < (b.prey ? 6 : 9); k++) feather(b.x1, b.y1, b.z1);
        if (b.prey) { sparksBurst(AIR, b.x1, b.y1, b.z1, 6, 12, [3, 0], .4, 4); for (let k = 0; k < 3; k++) chunk(0, AIR, b.x1, b.y1, 0, 0, b.z1, R(-3, 3), R(-3, 3), R(0, 3), .16, pick(['#e6e6e6', '#444', '#8a8a8a']), 3); }
        else dustPuffs(AIR, b.x1, b.y1, 2, 1.6, 2, DST, .3, 1);
      }
    }
    if (b.age >= b.life + .15) BIRD.splice(i, 1);
  }
}

// ---------------- lights ----------------
function flick(seed, sp) { if (RED) return 1; const t = gt * sp + seed; return .78 + .12 * Math.sin(t * 1.7) + .07 * Math.sin(t * 4.3 + 1.3) + .05 * Math.sin(t * 9.1 + 2.1); }
function collectLights(e, out) {
  if (!S0 || !SP) return;
  env = e;
  const s = e.s, k = kPhys(s), vw = e.vw, vh = e.vh, list = [];
  const push = (x, y, z, r, minR, i, c) => {
    const sx = e.X(x), sy = e.Y(y) - z * k, rp = Math.max(minR, r * k);
    if (i < .02 || sx < -rp || sx > vw + rp || sy < -rp || sy > vh + rp) return;
    list.push({ x: sx, y: sy, r: rp, i: Math.min(1, i), c });
  };
  for (const l of LT) { const u = Math.min(1, l.age / l.life); push(l.x, l.y, l.z, l.r, l.minR, l.i * Math.pow(1 - u, l.fall), l.c); l.drawn = true; }
  for (const m of EM) {
    if (m.k === 'steam') continue;
    const sc = m.k === 'wreck' ? .7 + .5 * (m.sc || 1) : m.k === 'smoulder' ? .35 : 1, i = m.int * flick(m.x * .13, 9) * (m.k === 'smoulder' ? .35 : .8);
    push(m.x, m.y, 2, 34 * sc, 46 * Math.sqrt(sc), i, [255, 132, 46]);
  }
  // goulash pot cooking fire at night (vehicle headlights/strobes are drawn by post.js)
  if (NIGHT > .25) {
    const nf = clamp((NIGHT - .25) / .5, 0, 1);
    for (const u of S0.units) if (u._v && u.type === 'kotlik') push(u.x, u.y, .5, 6, 12, .35 * nf * flick(u.id, 8), [255, 140, 50]);
  }
  if (list.length > 60) { list.sort((a, b) => b.i * b.r - a.i * a.r); list.length = 60; }
  for (const l of list) out.push(l);
}

// ---------------- drawing ----------------
function prep(e) {
  if (prepFrame === frameNo) return;
  prepFrame = frameNo;
  const s = e.s, k = K = kOf(s), cam = e.cam, cx = e.vw / 2 - cam.x * s, cy = e.vh / 2 - cam.y * s, vw = e.vw, vh = e.vh;
  NIGHT = e.night || 0; NLV = clamp(Math.round(NIGHT * 4), 0, 4);
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (p.age < 0) { p.vis = false; continue; }
    const u = Math.min(1, p.age / p.life), bx = p.ax * s + cx + p.x * k, gy = p.ay * s + cy + p.y * k, sy = gy - p.z * k;
    let r, al;
    switch (p.T) {
      case SMK: { const g = 1 - Math.pow(1 - u, 2.2); r = (p.s0 + (p.s1 - p.s0) * g) * k; al = p.a * (u < .08 ? u / .08 : 1) * Math.pow(1 - u, p.fade); break; }
      case FIRE: { const g = p.grow ? 1 - (1 - u) * (1 - u) : u; r = (p.s0 + (p.s1 - p.s0) * g) * k; al = (u < .06 ? u / .06 : 1) * (1 - u * u); break; }
      case GLOW: { const g = 1 - (1 - u) * (1 - u); r = (p.s0 + (p.s1 - p.s0) * g) * k; al = p.a * (1 - u) * (1 - u); break; }
      case SPK: r = 1; al = Math.pow(1 - u, 1.2); break;
      case EMB: r = p.s0 * k; al = p.a * (1 - u) * (RED ? 1 : .55 + .45 * Math.sin(p.age * 17 + p.seed)); break;
      case MUZ: r = p.s0 * k; al = p.a; break;
      default: r = p.s0 * k; al = u > .75 ? (1 - u) / .25 : 1;
    }
    r = r < p.min ? p.min : r > p.max ? p.max : r;
    p.sx = bx; p.sy = sy; p.gy = gy; p.ps = r; p.al = al;
    const m = r * (p.asp > 1 ? p.asp : 1) + 24;
    p.vis = bx > -m && bx < vw + m && sy > -m && sy < vh + m && al > .003;
  }
}
const SPB = [];
function drawParts(ctx, L) {
  const M = ctx.getTransform(), A = M.a, E = M.e, F = M.f, lv = NLV, wN = clamp(1 - NIGHT * 1.25, 0, 1), wA = clamp(.3 + NIGHT * .85, 0, 1);
  ctx.globalCompositeOperation = 'source-over';
  // shadows of airborne solids
  const shA = .32 * (1 - .75 * NIGHT);
  if (shA > .03) for (const p of P) {
    if (p.L !== L || !p.vis || p.T !== CHK || p.z < .15) continue;
    const r = Math.max(1.4, p.ps * (1 + p.z * .03)) * 1.1;
    ctx.globalAlpha = shA * clamp(1 - p.z / 30, .2, 1) * p.al; ctx.drawImage(SP.shadow, p.sx - r, p.gy - r * .6, r * 2, r * 1.2);
  }
  // smoke / dust / steam (lit, darkened at night)
  for (const p of P) {
    if (p.L !== L || !p.vis || p.T !== SMK || p.over) continue;
    const r = p.ps, c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
    ctx.setTransform(c, sn, -sn, c, E + A * p.sx, F + A * p.sy); ctx.globalAlpha = p.al > 1 ? 1 : p.al;
    ctx.drawImage(SP.smoke[p.f][lv][p.v & 3], -r, -r, r * 2, r * 2);
  }
  // at night the low part of fire smoke is lit orange from below
  if (NIGHT > .15) {
    ctx.globalCompositeOperation = 'lighter';
    for (const p of P) {
      if (p.L !== L || !p.vis || p.T !== SMK || !p.lit) continue;
      const la = p.al * p.lit * NIGHT * clamp(1 - p.age / Math.min(2.2, p.life * .4), 0, 1) * clamp(1 - p.z / 14, 0, 1) * .55; if (la < .01) continue;
      const r = p.ps, c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
      ctx.setTransform(c, sn, -sn, c, E + A * p.sx, F + A * p.sy); ctx.globalAlpha = la;
      ctx.drawImage(SP.smoke[WARM][0][p.v & 3], -r, -r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.setTransform(M);
  // solids: debris, droplets, feathers
  for (const p of P) {
    if (p.L !== L || !p.vis) continue;
    if (p.T === CHK) {
      const w = p.ps * (p.asp > 1 ? p.asp : 1), h = p.ps * (p.asp > 1 ? 1 : p.asp), c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
      ctx.setTransform(c, sn, -sn, c, E + A * p.sx, F + A * p.sy); ctx.globalAlpha = p.al; ctx.fillStyle = shade(p.col, lv);
      ctx.fillRect(-w / 2, -h / 2, w, h);
    } else if (p.T === DROP) {
      ctx.setTransform(M); ctx.globalAlpha = p.al * .9; ctx.fillStyle = p.col || (lv > 2 ? 'rgba(150,165,180,.9)' : 'rgba(215,232,248,.95)');
      const r = p.ps; ctx.fillRect(p.sx - r / 2, p.sy - r / 2, r, r);
    } else if (p.T === FTH) {
      const c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
      ctx.setTransform(c, sn, -sn, c, E + A * p.sx, F + A * p.sy); ctx.globalAlpha = p.al; ctx.fillStyle = shade(p.col, lv);
      ctx.beginPath(); ctx.ellipse(0, 0, p.ps, p.ps * .28, 0, 0, TAU); ctx.fill();
    }
  }
  ctx.setTransform(M);
  // fire body in daylight (keeps the colour on bright ground), muzzle flashes too
  if (wN > .02) {
    for (const p of P) {
      if (p.L !== L || !p.vis) continue;
      if (p.T === FIRE) { drawFire(ctx, p, M, A, E, F, p.al * wN * .92); }
      else if (p.T === MUZ) { drawMuz(ctx, p, A, E, F, p.al * wN * .85); }
    }
    ctx.setTransform(M);
  }
  // soot that engulfs fireballs: drawn over the flame body
  for (const p of P) {
    if (p.L !== L || !p.vis || p.T !== SMK || !p.over) continue;
    const r = p.ps, c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
    ctx.setTransform(c, sn, -sn, c, E + A * p.sx, F + A * p.sy); ctx.globalAlpha = p.al > 1 ? 1 : p.al;
    ctx.drawImage(SP.smoke[p.f][lv][p.v & 3], -r, -r, r * 2, r * 2);
  }
  ctx.setTransform(M);
  // emissive: fire glow, flashes, embers, muzzle
  ctx.globalCompositeOperation = 'lighter';
  const wF = clamp(.14 + NIGHT * 1.05, 0, 1);
  for (const p of P) {
    if (p.L !== L || !p.vis) continue;
    switch (p.T) {
      case FIRE: drawFire(ctx, p, M, A, E, F, p.al * wF); break;
      case GLOW: { ctx.setTransform(M); const r = p.ps; ctx.globalAlpha = p.al > 1 ? 1 : p.al; ctx.drawImage(SP.glow[p.f], p.sx - r, p.sy - r, r * 2, r * 2); p.drawn = true; break; }
      case EMB: { ctx.setTransform(M); const r = p.ps * 2.2; ctx.globalAlpha = p.al; ctx.drawImage(SP.glow[p.age / p.life < .5 ? GY : GO], p.sx - r, p.sy - r, r * 2, r * 2); break; }
      case MUZ: drawMuz(ctx, p, A, E, F, p.al * Math.max(wA, .5)); p.drawn = true; break;
    }
  }
  ctx.setTransform(M);
  // sparks: short motion-blurred streaks, batched per colour/alpha bucket
  SPB.length = 0;
  for (const p of P) if (p.L === L && p.vis && p.T === SPK) SPB.push(p);
  if (SPB.length) {
    const k = K, lw = clamp(.09 * k, .8, 1.7);
    ctx.lineWidth = lw; ctx.lineCap = 'round';
    for (let c = 0; c < 4; c++) for (let b = 0; b < 3; b++) {
      let any = false;
      for (const p of SPB) {
        const col = p.f === 3 ? 3 : Math.min(2, p.f + (p.age > p.life * .55 ? 1 : 0));
        if (col !== c) continue;
        const ab = p.al > .66 ? 0 : p.al > .33 ? 1 : 2; if (ab !== b) continue;
        if (!any) { ctx.beginPath(); any = true; }
        const vx = p.vx * k, vy = (p.vy - p.vz) * k; let tl = .035, L2 = Math.hypot(vx, vy) * tl;
        if (L2 > 16) tl *= 16 / L2; else if (L2 < 1.5) tl = L2 > 0 ? tl * 1.5 / L2 : 0;
        ctx.moveTo(p.sx, p.sy); ctx.lineTo(p.sx - vx * tl - (tl ? 0 : .8), p.sy - vy * tl);
        p.drawn = true;
      }
      if (any) { ctx.globalAlpha = [1, .62, .3][b]; ctx.strokeStyle = SPC[c]; ctx.stroke(); }
    }
    ctx.lineCap = 'butt';
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
function drawFire(ctx, p, M, A, E, F, al) {
  if (al < .004) return;
  const u = Math.min(1, p.age / p.life), j = Math.min(9, Math.round(p.h0 + (p.h1 - p.h0) * Math.pow(u, .75))), set = SP.fire[p.f][j], img = set[p.v % set.length];
  const r = p.ps, c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
  ctx.setTransform(c, sn, -sn, c, E + A * p.sx, F + A * p.sy); ctx.globalAlpha = al > 1 ? 1 : al;
  if (p.f === 1) ctx.drawImage(img, -r, -r * p.asp * 1.2, r * 2, r * 2 * p.asp);
  else ctx.drawImage(img, -r, -r, r * 2, r * 2);
  p.drawn = true;
}
function drawMuz(ctx, p, A, E, F, al) {
  const len = p.ps, c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
  ctx.setTransform(c, sn, -sn, c, E + A * p.sx, F + A * p.sy); ctx.globalAlpha = al > 1 ? 1 : al;
  ctx.drawImage(SP.muz[p.v % 3], -len * .08, -len * .28, len, len * .56);
}
const shadeCache = new Map();
function shade(col, lv) {
  if (!lv || !col || col[0] !== '#') return col;
  const key = col + lv; let v = shadeCache.get(key);
  if (!v) { const n = parseInt(col.slice(1), 16), L = LV[lv]; v = `rgb(${((n >> 16) & 255) * L | 0},${((n >> 8) & 255) * L | 0},${(n & 255) * L | 0})`; shadeCache.set(key, v); }
  return v;
}

function drawGround(ctx, e) {
  if (!S0 || !SP) return;
  const t0 = performance.now();
  env = e; prep(e);
  const s = e.s, kd = Math.max(s, .3) * .8, kx = kOf(s) * .85, vw = e.vw, vh = e.vh, M = ctx.getTransform(), A = M.a, E = M.e, F = M.f;
  let n = 0;
  for (const d of DEC) {
    if (s < d.hide) continue;
    const r = Math.max(d.min, d.r * (d.phys ? kd * 1.25 : kx)); if (r < .8) continue;
    const sx = e.X(d.x), sy = e.Y(d.y); if (sx < -r * 1.2 || sx > vw + r * 1.2 || sy < -r * 1.2 || sy > vh + r * 1.2) continue;
    const fo = d.life > 1e8 ? 1 : clamp((d.life - d.age) / (d.life * .3), 0, 1), al = d.a * Math.min(1, d.age / d.fin) * fo;
    if (al < .01) continue;
    const c = Math.cos(d.rot) * A, sn = Math.sin(d.rot) * A;
    ctx.setTransform(c, sn, -sn, c, E + A * sx, F + A * sy); ctx.globalAlpha = al;
    ctx.drawImage(d.img, -r, -r * d.asp, r * 2, r * 2 * d.asp); n++;
  }
  ctx.setTransform(M); ctx.globalAlpha = 1;
  FX.stats.decalsDrawn = n;
  FX.stats.gnd = performance.now() - t0;
}
function drawLow(ctx, e) {
  if (!S0 || !SP) return;
  const t0 = performance.now();
  env = e; prep(e);
  const k = K, M = ctx.getTransform();
  // soot base under fires
  for (const m of EM) {
    if (m.k !== 'car' && m.k !== 'wreck') continue;
    const sx = e.X(m.x), sy = e.Y(m.y), r = Math.max(5, (m.k === 'wreck' ? 2.6 * (m.sc || 1) : 3) * k);
    if (sx < -r || sx > e.vw + r || sy < -r || sy > e.vh + r) continue;
    ctx.globalAlpha = .5 * m.int; ctx.drawImage(SP.smoke[BLK][NLV][1], sx - r, sy - r * .8, r * 2, r * 1.6);
  }
  ctx.globalAlpha = 1;
  drawParts(ctx, LOW);
  // fire glow pooled on the ground
  ctx.globalCompositeOperation = 'lighter';
  for (const m of EM) {
    if (m.k === 'steam') continue;
    const sm2 = m.k === 'smoulder', sc = m.k === 'wreck' ? .7 + .5 * (m.sc || 1) : sm2 ? .5 : 1;
    const sx = e.X(m.x), sy = e.Y(m.y), r = Math.max(12, 6 * sc * k), f = flick(m.x * .21, 11);
    if (sx < -r || sx > e.vw + r || sy < -r || sy > e.vh + r) continue;
    ctx.globalAlpha = clamp(m.int * f * (sm2 ? .18 : .42) * (.6 + .4 * NIGHT), 0, 1); ctx.drawImage(SP.glow[GO], sx - r, sy - r * .8 - k, r * 2, r * 1.6);
    if (!sm2) { const r2 = r * .45; ctx.globalAlpha = clamp(m.int * f * .45, 0, 1); ctx.drawImage(SP.glow[GY], sx - r2, sy - r2 - k * .5, r2 * 2, r2 * 2); }
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.setTransform(M);
  FX.stats.low = performance.now() - t0;
}
function drawAir(ctx, e) {
  if (!S0 || !SP) return;
  const t0 = performance.now();
  env = e; prep(e);
  const s = e.s, k = K, M = ctx.getTransform(), A = M.a, E = M.e, F = M.f, lv = NLV, X = e.X, Y = e.Y;
  const wN = clamp(1 - NIGHT * 1.25, 0, 1), wA = clamp(.3 + NIGHT * .85, 0, 1);
  // water jets
  if (JET.length) {
    ctx.lineCap = 'round';
    for (const j of JET) {
      const head = Math.min(1, j.age / .14), tail = clamp((j.age - .32) / .16, 0, 1); if (head <= tail) continue;
      const a = jetPt(j, tail), b = jetPt(j, head), m = jetPt(j, (tail + head) / 2);
      const ax = X(a[0]), ay = Y(a[1]) - a[2] * k, bx = X(b[0]), by = Y(b[1]) - b[2] * k, mx = X(m[0]), my = Y(m[1]) - m[2] * k;
      const cx = 2 * mx - (ax + bx) / 2, cy = 2 * my - (ay + by) / 2;
      // ground shadow of the stream
      ctx.globalAlpha = .18 * (1 - .7 * NIGHT); ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(2, .9 * k);
      ctx.beginPath(); ctx.moveTo(ax, Y(a[1])); ctx.lineTo(bx, Y(b[1])); ctx.stroke();
      const fade = 1 - tail * .6;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by);
      ctx.globalAlpha = .32 * fade; ctx.strokeStyle = lv > 2 ? '#7d8fa0' : '#cfe0ee'; ctx.lineWidth = clamp(1.6 * k, 2.5, 8); ctx.stroke();
      ctx.globalAlpha = .75 * fade; ctx.strokeStyle = lv > 2 ? '#a9b8c6' : '#f2f8ff'; ctx.lineWidth = clamp(.6 * k, 1.1, 3); ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }
  // eggs and firecrackers in flight (with ground shadow)
  for (const p of PROJ) {
    const q = Math.min(1, p.age / p.T), wx = p.x0 + (p.x1 - p.x0) * q, wy = p.y0 + (p.y1 - p.y0) * q;
    const z = p.h ? p.z0 + (p.z1 - p.z0) * q + 4 * p.h * q * (1 - q) : p.z0 + (p.z1 - p.z0) * q * q;
    const gx = X(wx), gy = Y(wy), sy = gy - z * k; if (gx < -20 || gx > e.vw + 20 || sy < -40 || gy > e.vh + 20) continue;
    ctx.setTransform(M); ctx.globalAlpha = .28 * (1 - .7 * NIGHT) * clamp(1 - z / 25, .25, 1);
    const sr = Math.max(1.6, .3 * k); ctx.drawImage(SP.shadow, gx - sr, gy - sr * .6, sr * 2, sr * 1.2);
    const c = Math.cos(p.rot) * A, sn = Math.sin(p.rot) * A;
    ctx.setTransform(c, sn, -sn, c, E + A * gx, F + A * sy); ctx.globalAlpha = 1;
    if (p.k === 'egg') { const w = clamp(.36 * k, 2.6, 7), h = w * 1.3; ctx.drawImage(SP.egg, -w / 2, -h / 2, w, h); }
    else { const w = clamp(.14 * k, 1.6, 3.5), h = w * 2.6; ctx.drawImage(SP.crk, -w / 2, -h / 2, w, h); }
  }
  ctx.setTransform(M);
  // falcons
  for (const b of BIRD) drawBird(ctx, b, e, k, lv);
  ctx.setTransform(M); ctx.globalAlpha = 1;
  drawParts(ctx, AIR);
  // tracers (drawn last so they stay crisp)
  if (TRC.length) {
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      const w = pass === 0 ? wN : wA; if (w < .03) continue;
      ctx.globalCompositeOperation = pass === 0 ? 'source-over' : 'lighter';
      for (const t of TRC) {
        const hp = t.pos, tp = Math.max(0, hp - t.len), q1 = hp / t.d, q0 = tp / t.d;
        const hx = X(t.x0 + (t.x1 - t.x0) * q1), hy = Y(t.y0 + (t.y1 - t.y0) * q1) - (t.z0 + (t.z1 - t.z0) * q1) * k;
        let tx = X(t.x0 + (t.x1 - t.x0) * q0), ty = Y(t.y0 + (t.y1 - t.y0) * q0) - (t.z0 + (t.z1 - t.z0) * q0) * k;
        const dl = Math.hypot(hx - tx, hy - ty); if (dl < 7 && hp > 0) { const f = 7 / (dl || 1); tx = hx - (hx - tx) * f; ty = hy - (hy - ty) * f; }
        if (hx < -20 && tx < -20 || hx > e.vw + 20 && tx > e.vw + 20) { t.drawn = true; continue; }
        const fade = t.done ? .5 : 1;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy);
        ctx.globalAlpha = .6 * w * fade; ctx.strokeStyle = '#ffa23a'; ctx.lineWidth = clamp(.42 * k, 2, 3.6) * t.w; ctx.stroke();
        ctx.globalAlpha = w * fade; ctx.strokeStyle = '#fff6d8'; ctx.lineWidth = clamp(.17 * k, 1.1, 1.9) * t.w; ctx.stroke();
        t.drawn = true;
      }
    }
    ctx.globalCompositeOperation = 'source-over'; ctx.lineCap = 'butt';
  }
  ctx.setTransform(M); ctx.globalAlpha = 1;
  const air = performance.now() - t0;
  const st = FX.stats; st.air = air; st.parts = P.length; st.decals = DEC.length; st.emitters = EM.length; st.lights = LT.length;
  const tot = (st.upd || 0) + (st.gnd || 0) + (st.low || 0) + air; st.ms = st.ms ? st.ms * .9 + tot * .1 : tot; st.last = tot;
}
function drawBird(ctx, b, e, k, lv) {
  const q = Math.min(1.25, b.age / (b.life * .75));
  const sx0 = e.X(b.x0), sy0 = e.Y(b.y0) - 1.8 * k, sx1 = e.X(b.x1), sy1 = e.Y(b.y1) - b.z1 * k;
  const dx = sx1 - sx0, dy = sy1 - sy0, d = Math.hypot(dx, dy) || 1;
  const mx = (sx0 + sx1) / 2 - dy / d * d * .3 * b.side, my = (sy0 + sy1) / 2 + dx / d * d * .3 * b.side - Math.min(40, d * .35);
  const at = t => { const u = 1 - t; return [u * u * sx0 + 2 * u * t * mx + t * t * sx1, u * u * sy0 + 2 * u * t * my + t * t * sy1]; };
  const qq = Math.min(1, q), p = at(qq), pn = at(Math.min(1, qq + .03));
  let x = p[0], y = p[1];
  if (q > 1) { const ex = q - 1; x += (pn[0] - at(qq - .03)[0]) * ex * 20; y -= ex * 60; }
  const ang = Math.atan2(pn[1] - p[1], pn[0] - p[0]) || 0, al = q > 1 ? Math.max(0, 1 - (q - 1) * 4) : 1;
  if (al <= 0 || x < -30 || x > e.vw + 30 || y < -30 || y > e.vh + 30) return;
  const span = clamp(1.1 * k, 12, 26), fl = Math.sin(b.age * 55) * .5;
  const M = ctx.getTransform(), A = M.a;
  // ground shadow
  const gy = e.Y(b.y0 + (b.y1 - b.y0) * qq); ctx.globalAlpha = .22 * al * (1 - .7 * NIGHT); ctx.drawImage(SP.shadow, x - span * .4, gy - span * .15, span * .8, span * .3);
  const c = Math.cos(ang) * A, sn = Math.sin(ang) * A;
  ctx.setTransform(c, sn, -sn, c, M.e + A * x, M.f + A * y); ctx.globalAlpha = al;
  const body = shade('#3b3128', lv), wing = shade('#54473a', lv);
  ctx.fillStyle = wing;
  for (const sd of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(span * .12, 0); ctx.quadraticCurveTo(-span * .05, sd * span * (.3 + fl * .2), -span * .22, sd * span * (.5 + fl * .25)); ctx.lineTo(-span * .12, sd * span * .08); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(span * .3, 0); ctx.quadraticCurveTo(span * .1, span * .07, -span * .25, span * .03); ctx.lineTo(-span * .34, 0); ctx.lineTo(-span * .25, -span * .03); ctx.quadraticCurveTo(span * .1, -span * .07, span * .3, 0); ctx.fill();
  ctx.setTransform(M);
}

function shake(e) {
  if (trauma <= .001 || (e && e.reduced)) return { x: 0, y: 0 };
  const a = Math.min(7, 7 * trauma * trauma), t = shT;
  return { x: a * (Math.sin(t * 61) * .6 + Math.sin(t * 107 + 1) * .4), y: a * (Math.sin(t * 73 + 2) * .6 + Math.sin(t * 131 + 3) * .4) };
}

const FX = G.FX = {
  handles: new Set(['egg', 'crk', 'shot', 'clash', 'water', 'bird', 'spray', 'bang', 'puff', 'deb', 'spark', 'smoke', 'steam']),
  update, collectLights, drawGround, drawLow, drawAir, shake,
  stats: { parts: 0, decals: 0, ms: 0 },
  // debug / test hooks (cosmetic only)
  test: {
    explode: (x, y, sc) => explode(x, y, 0, sc || 1, { fire: 8, wreck: true }),
    bang: (x, y) => bang(x, y, 1),
    parts: () => P, sprites: () => SP, advance: dt => { gt += dt; advance(dt); },
    counts: () => ({ parts: P.length, decals: DEC.length, emitters: EM.length, lights: LT.length, tracers: TRC.length, proj: PROJ.length, jets: JET.length })
  }
};
})();
