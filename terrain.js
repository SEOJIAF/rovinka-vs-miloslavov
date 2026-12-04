'use strict';
// terrain.js — gritty, photo-real "winter ortho" map renderer.
// Overrides G.drawStatic / G.buildBitmap from map.js (the originals stay as G.drawStaticOSM / G.buildBitmapOSM).
// Look: cold overcast December day seen from a satellite: muddy ploughed fields with furrows, khaki winter grass,
// dark canopy with soft shadows, wet asphalt, gravel tracks, tile roofs with hip/gable shading and cast shadows.
// Everything heavy (procedural textures, field parcels, roof facets, shadows, tree rows, dash geometry) is computed
// once in prep(). The live path renders world-aligned 512 px tiles at quantised zoom levels and caches them, so
// panning / the kino camera mostly just blits cached tiles; patterns are anchored in world space (no swimming).
{
const G = window.G, L = G.layers, W = G.W, H = G.H;
if (!G.drawStaticOSM) { G.drawStaticOSM = G.drawStatic; G.buildBitmapOSM = G.buildBitmap; }

// ---------------------------------------------------------------- helpers
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const SUN = [0.62, 0.78]; // direction shadows fall (light from the upper left / north-west)
function canvas(w, h, read) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', read ? { willReadFrequently: true } : undefined)]; }

// tileable fractal value noise, normalised to 0..1
function fbm(nx, ny, cx, cy, oct, seed) {
  const out = new Float32Array(nx * ny), R = rng(seed); let amp = 1;
  for (let o = 0; o < oct; o++, cx *= 2, cy *= 2, amp *= .5) {
    const lat = new Float32Array(cx * cy); for (let i = 0; i < lat.length; i++) lat[i] = R();
    const xi0 = new Int32Array(nx), xi1 = new Int32Array(nx), xw = new Float32Array(nx);
    for (let x = 0; x < nx; x++) { const f = x * cx / nx, i = f | 0, t = f - i; xi0[x] = i % cx; xi1[x] = (i + 1) % cx; xw[x] = t * t * (3 - 2 * t); }
    for (let y = 0; y < ny; y++) {
      const f = y * cy / ny, j = f | 0, t = f - j, wy = t * t * (3 - 2 * t), r0 = (j % cy) * cx, r1 = ((j + 1) % cy) * cx, row = y * nx;
      for (let x = 0; x < nx; x++) {
        const w = xw[x], a = lat[r0 + xi0[x]], b = lat[r0 + xi1[x]], c = lat[r1 + xi0[x]], d = lat[r1 + xi1[x]];
        const t0 = a + (b - a) * w; out[row + x] += (t0 + (c + (d - c) * w - t0) * wy) * amp;
      }
    }
  }
  let mn = 1e9, mx = -1e9; for (let i = 0; i < out.length; i++) { const v = out[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
  const k = 1 / (mx - mn || 1); for (let i = 0; i < out.length; i++) out[i] = (out[i] - mn) * k;
  return out;
}

// ---------------------------------------------------------------- geometry
function ring(f) { // drop the duplicated closing vertex
  const n = f.length; if (n >= 6 && Math.abs(f[0] - f[n - 2]) < .01 && Math.abs(f[1] - f[n - 1]) < .01) return f.subarray(0, n - 2);
  return f;
}
function area(p) { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return a / 2; }
function hull(p) { // monotone chain, flat in/out
  const n = p.length / 2, idx = []; for (let i = 0; i < n; i++) idx.push(i);
  idx.sort((a, b) => p[2 * a] - p[2 * b] || p[2 * a + 1] - p[2 * b + 1]);
  const cr = (o, a, b) => (p[2 * a] - p[2 * o]) * (p[2 * b + 1] - p[2 * o + 1]) - (p[2 * a + 1] - p[2 * o + 1]) * (p[2 * b] - p[2 * o]);
  const lo = [], up = [];
  for (const i of idx) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], i) <= 0) lo.pop(); lo.push(i); }
  for (let k = idx.length - 1; k >= 0; k--) { const i = idx[k]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], i) <= 0) up.pop(); up.push(i); }
  lo.pop(); up.pop(); const h = lo.concat(up), o = new Float32Array(h.length * 2);
  h.forEach((i, k) => { o[2 * k] = p[2 * i]; o[2 * k + 1] = p[2 * i + 1]; });
  return o;
}
function minRect(h) { // minimum-area bounding rectangle of a convex hull; a = long half-length along u
  let best = null;
  for (let i = 0, n = h.length; i < n; i += 2) {
    const j = (i + 2) % n; let ux = h[j] - h[i], uy = h[j + 1] - h[i + 1]; const l = Math.hypot(ux, uy); if (l < 1e-6) continue; ux /= l; uy /= l;
    let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9;
    for (let k = 0; k < n; k += 2) { const s = h[k] * ux + h[k + 1] * uy, t = -h[k] * uy + h[k + 1] * ux; if (s < s0) s0 = s; if (s > s1) s1 = s; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    const A = (s1 - s0) * (t1 - t0);
    if (!best || A < best.A) best = { A, ux, uy, s0, s1, t0, t1 };
  }
  if (!best) return null;
  let { ux, uy } = best, vx = -uy, vy = ux, a = (best.s1 - best.s0) / 2, b = (best.t1 - best.t0) / 2;
  const sc = (best.s0 + best.s1) / 2, tc = (best.t0 + best.t1) / 2, cx = sc * ux + tc * vx, cy = sc * uy + tc * vy;
  if (b > a) { [a, b] = [b, a]; [ux, uy, vx, vy] = [vx, vy, -ux, -uy]; }
  return { cx, cy, ux, uy, vx, vy, a, b };
}
function clipHP(p, a, b, c) { // keep a*x + b*y + c >= 0
  const o = [], n = p.length; if (n < 6) return o;
  let px = p[n - 2], py = p[n - 1], pd = a * px + b * py + c;
  for (let i = 0; i < n; i += 2) {
    const x = p[i], y = p[i + 1], d = a * x + b * y + c;
    if (d >= 0) { if (pd < 0) { const t = pd / (pd - d); o.push(px + (x - px) * t, py + (y - py) * t); } o.push(x, y); }
    else if (pd >= 0) { const t = pd / (pd - d); o.push(px + (x - px) * t, py + (y - py) * t); }
    px = x; py = y; pd = d;
  }
  return o;
}
function clipConvex(p, q) { // polygon p clipped by convex polygon q (Sutherland–Hodgman)
  const sg = area(q) > 0 ? 1 : -1;
  for (let i = 0, n = q.length; i < n && p.length >= 6; i += 2) {
    const x0 = q[i], y0 = q[i + 1], x1 = q[(i + 2) % n], y1 = q[(i + 3) % n], ex = x1 - x0, ey = y1 - y0;
    p = clipHP(p, -sg * ey, sg * ex, sg * (ey * x0 - ex * y0));
  }
  return p;
}
function addPath(path, p, closed) { path.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]); if (closed) path.closePath(); }
function bbox(p) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < p.length; i += 2) { const x = p[i], y = p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; }

// ---------------------------------------------------------------- spatial cells for precomputed geometry
// Two grids hold the same geometry: coarse cells (few draw calls for big views) and fine cells (little wasted path
// work when rendering small high-zoom tiles).
const GRIDS = [500, 200].map(size => ({ size, nx: Math.ceil(W / size), ny: Math.ceil(H / size), cells: null }));
function cellsAt(x, y) {
  return GRIDS.map(g => {
    const i = Math.max(0, Math.min(g.ny - 1, Math.floor(y / g.size))) * g.nx + Math.max(0, Math.min(g.nx - 1, Math.floor(x / g.size)));
    return g.cells[i] || (g.cells[i] = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, P: {} });
  });
}
function grow(c, x0, y0, x1, y1) { if (x0 < c.x0) c.x0 = x0; if (y0 < c.y0) c.y0 = y0; if (x1 > c.x1) c.x1 = x1; if (y1 > c.y1) c.y1 = y1; }
const pathOf = (c, key) => c.P[key] || (c.P[key] = new Path2D());
function put(key, p, closed, cx, cy, bb) {
  for (const c of cellsAt(cx, cy)) { grow(c, bb[0], bb[1], bb[2], bb[3]); addPath(pathOf(c, key), p, closed); }
}
function putCircle(key, x, y, r) {
  for (const c of cellsAt(x, y)) { grow(c, x - r, y - r, x + r, y + r); const p = pathOf(c, key); p.moveTo(x + r, y); p.arc(x, y, r, 0, 6.2832); }
}
function putSeg(key, ax, ay, bx, by) {
  for (const c of cellsAt((ax + bx) / 2, (ay + by) / 2)) { grow(c, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)); const p = pathOf(c, key); p.moveTo(ax, ay); p.lineTo(bx, by); }
}
// dash a polyline into separate segments once (live setLineDash on long paths is very slow)
function dashes(p, closed, pat, key, phase) {
  const n = p.length / 2; let pi = 0, rem = pat[0] * (phase || 1);
  for (let i = 0, segs = closed ? n : n - 1; i < segs; i++) {
    const j = (i + 1) % n, x0 = p[2 * i], y0 = p[2 * i + 1], dx = p[2 * j] - x0, dy = p[2 * j + 1] - y0, l = Math.hypot(dx, dy);
    let t = 0;
    while (t < l) {
      const st = Math.min(rem, l - t);
      if (!(pi & 1) && st > .01) putSeg(key, x0 + dx * t / l, y0 + dy * t / l, x0 + dx * (t + st) / l, y0 + dy * (t + st) / l);
      t += st; rem -= st;
      if (rem <= 1e-6) { pi = (pi + 1) % pat.length; rem = pat[pi]; }
    }
  }
}
function cellsIn(V, m) {
  const o = [], g = GRIDS[V.x1 - V.x0 < 700 && V.y1 - V.y0 < 700 ? 1 : 0];
  for (const c of g.cells) if (c.x1 + m >= V.x0 && c.x0 - m <= V.x1 && c.y1 + m >= V.y0 && c.y0 - m <= V.y1) o.push(c);
  return o;
}
function each(layer, V, fn) {
  if (!V) return fn(layer.all);
  for (const c of layer.chunks) if (c.x1 >= V.x0 && c.x0 <= V.x1 && c.y1 >= V.y0 && c.y0 <= V.y1) fn(c.p);
}

// ---------------------------------------------------------------- procedural textures
// Every texture is generated at 0.5 m per texel and box-filtered into 4 LODs (0.5, 1, 2, 4 m per texel).
const TX = .5, NLOD = 4, TEX = {};
let NZ = null, pctx = null;
function noise() {
  const N = 512, wn = new Float32Array(N * N), R = rng(99);
  for (let i = 0; i < wn.length; i++) wn[i] = R();
  NZ = { lo: fbm(N, N, 4, 4, 3, 101), mid: fbm(N, N, 16, 16, 3, 102), hi: fbm(N, N, 112, 112, 2, 103), st: fbm(N, N, 3, 56, 3, 104), wn };
}
// paint a tile pixel by pixel: f(o, x, y, lo, mid, hi, streak, white) writes o = [r,g,b,a]
function paint(n, ox, oy, f) {
  return d => {
    const st = 512 / n, o = [0, 0, 0, 255], { lo, mid, hi, st: sk, wn } = NZ;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = ((((y * st) + oy) & 511) << 9) | (((x * st) + ox) & 511);
      o[3] = 255; f(o, x, y, lo[i], mid[i], hi[i], sk[i], wn[i]);
      const j = (y * n + x) << 2; d[j] = o[0]; d[j + 1] = o[1]; d[j + 2] = o[2]; d[j + 3] = o[3];
    }
  };
}
function mkTex(name, n, painter, post) {
  const [c, x] = canvas(n, n, true), im = x.createImageData(n, n);
  painter(im.data); x.putImageData(im, 0, 0);
  if (post) post(x, n);
  let d = x.getImageData(0, 0, n, n).data, cur = n;
  const lods = [c];
  for (let k = 1; k < NLOD; k++) { // 2x2 box filter (tiles stay seamless)
    const m = cur >> 1, o = new Uint8ClampedArray(m * m * 4);
    for (let y = 0; y < m; y++) for (let xx = 0; xx < m; xx++) {
      const a = ((2 * y) * cur + 2 * xx) * 4, b = a + cur * 4, t = (y * m + xx) * 4;
      for (let ch = 0; ch < 4; ch++) o[t + ch] = (d[a + ch] + d[a + 4 + ch] + d[b + ch] + d[b + 4 + ch] + 2) >> 2;
    }
    const [lc, lx] = canvas(m, m); lx.putImageData(new ImageData(o, m, m), 0, 0); lods.push(lc);
    d = o; cur = m;
  }
  const pats = lods.map((lc, k) => { const p = pctx.createPattern(lc, 'repeat'); const t = TX * (1 << k); p.setTransform(new DOMMatrix([t, 0, 0, t, 0, 0])); return p; });
  TEX[name] = { pats, n };
}
const pat = (name, lod) => TEX[name].pats[lod];
function patRot(name, lod, ang, ox, oy) {
  const p = TEX[name].pats[lod], t = TX * (1 << lod), c = Math.cos(ang) * t, s = Math.sin(ang) * t;
  p.setTransform(new DOMMatrix([c, s, -s, c, ox, oy])); return p;
}
const set = (o, c, m) => { o[0] = c[0] * m; o[1] = c[1] * m; o[2] = c[2] * m; };
const mix = (o, a, b, t, m) => { o[0] = (a[0] + (b[0] - a[0]) * t) * m; o[1] = (a[1] + (b[1] - a[1]) * t) * m; o[2] = (a[2] + (b[2] - a[2]) * t) * m; };

// tree crown sprites (lumpy, lit from the upper left) + soft shadow sprite
let SPR = null;
function sprites() {
  const R = rng(5), mk = (r, col, dec) => {
    const S = Math.ceil(r * 2.6) + 2, [c, x] = canvas(S, S), cx = S / 2, cy = S / 2;
    const lumps = dec ? 11 : 8;
    for (let i = 0; i < lumps; i++) {
      const a = R() * 6.283, d = R() * r * .42, lr = r * (dec ? .4 + R() * .26 : .42 + R() * .28);
      const px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d;
      const g = x.createRadialGradient(px - lr * .38, py - lr * .42, lr * .08, px, py, lr);
      const k = .88 + R() * .24, cc = col.map(v => v * k);
      const rgba = (m, al) => `rgba(${cc[0] * m | 0},${cc[1] * m | 0},${cc[2] * m | 0},${al})`;
      if (dec) { g.addColorStop(0, rgba(1.16, .86)); g.addColorStop(.6, rgba(1, .7)); g.addColorStop(1, rgba(.78, 0)); }
      else { g.addColorStop(0, rgba(1.24, 1)); g.addColorStop(.55, rgba(1, 1)); g.addColorStop(.9, rgba(.7, .9)); g.addColorStop(1, rgba(.62, 0)); }
      x.fillStyle = g; x.beginPath(); x.arc(px, py, lr, 0, 6.283); x.fill();
    }
    if (dec) { // twiggy specks
      for (let i = 0; i < r * r * 1.4; i++) {
        const a = R() * 6.283, d = Math.sqrt(R()) * r * .85;
        x.fillStyle = R() < .6 ? 'rgba(40,34,28,.3)' : 'rgba(140,132,114,.18)';
        x.fillRect(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1, 1);
      }
    }
    return c;
  };
  const sh = (() => { const S = 64, [c, x] = canvas(S, S); const g = x.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(6,8,4,.58)'); g.addColorStop(.6, 'rgba(6,8,4,.38)'); g.addColorStop(1, 'rgba(6,8,4,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); return c; })();
  const EV = [[46, 58, 40], [40, 52, 37], [52, 60, 42]], DE = [[84, 76, 64], [77, 70, 60], [90, 82, 68]];
  SPR = { sh, ev: [], de: [] };
  for (const r of [3, 5, 8]) for (let v = 0; v < 3; v++) { SPR.ev.push({ r, c: mk(r, EV[v], false) }); SPR.de.push({ r, c: mk(r, DE[v], true) }); }
}
// scatter trees into a tile canvas (texel units), with wrap-around
function trees(x, n, list) {
  const draw = (img, px, py, w, h) => {
    for (const dx of [0, -n, n]) for (const dy of [0, -n, n]) {
      const X = px + dx, Y = py + dy; if (X + w < 0 || Y + h < 0 || X > n || Y > n) continue; x.drawImage(img, X, Y, w, h);
    }
  };
  for (const t of list) { const w = t.r * 2.3; draw(SPR.sh, t.x - w / 2 + t.r * SUN[0] * 1.1, t.y - w / 2 + t.r * SUN[1] * 1.1, w, w); }
  for (const t of list) {
    const sp = (t.ev ? SPR.ev : SPR.de)[(t.r < 4 ? 0 : t.r < 6.5 ? 1 : 2) * 3 + t.v % 3], w = sp.c.width * t.r / sp.r;
    draw(sp.c, t.x - w / 2, t.y - w / 2, w, w);
  }
}
function scatter(n, count, rmin, rmax, evFrac, seed) {
  const R = rng(seed), o = [];
  for (let i = 0; i < count; i++) o.push({ x: R() * n, y: R() * n, r: rmin + R() * (rmax - rmin), ev: R() < evFrac, v: (R() * 3) | 0 });
  return o;
}

// palette (sRGB): muted, cold, no strong blues or reds
const PAL = {
  ploughD: [76, 65, 52], ploughM: [95, 82, 65], soilW: [84, 73, 58], wheat: [86, 94, 62], rape: [64, 76, 50],
  stubble: [124, 115, 93], harrow: [100, 87, 69], fallow: [102, 99, 76],
  meadow: [99, 97, 75], meadowDry: [118, 111, 89], meadowDark: [68, 72, 52],
  park: [86, 91, 64], lawn: [88, 90, 66], lawnDry: [110, 105, 82], bed: [80, 67, 53],
  forestFloor: [42, 41, 33], concrete: [104, 102, 97], yard: [94, 89, 79], mud: [96, 82, 63], puddle: [50, 56, 53],
  water: [50, 63, 59], asph: [70, 71, 69], asphD: [57, 58, 57], kerb: [102, 99, 91], shoulder: [106, 101, 88], ballast: [134, 128, 118], dirt: [112, 100, 80]
};
const CROPS = ['ploughD', 'ploughM', 'wheat', 'rape', 'stubble', 'harrow', 'fallow'];
const CROPW = [.21, .18, .22, .07, .15, .1, .07];
const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;

function textures() {
  const [, pc] = canvas(4, 4); pctx = pc;
  noise(); sprites();
  // NB: the 'lo' field repeats every 256 m, keep its weight small on big-area textures (it reads as spots from afar);
  // the map-wide mottle provides the large-scale variation instead.
  const soil = (base, amp, rows, ox, oy) => paint(512, ox, oy, (o, x, y, lo, md, hi, st, wn) => {
    const warp = (lo - .5) * 7 + (md - .5) * 2.5, ph = (y + warp) * rows * 6.2832 / 512;
    const fur = Math.sin(ph) * .75 + Math.cos(ph) * .35;
    let m = 1 + amp * fur * (.55 + md * .9) + (lo - .5) * .1 + (md - .5) * .14 + (hi - .5) * .26 + (wn - .5) * .13 + (st - .5) * .12;
    if (hi > .8) m *= 1.07; else if (hi < .18) m *= .9;
    const wet = Math.max(0, .36 - md) * .9;
    o[0] = base[0] * m * (1 - wet * .5); o[1] = base[1] * m * (1 - wet * .44); o[2] = base[2] * m * (1 - wet * .34);
  });
  mkTex('ploughD', 512, soil(PAL.ploughD, .2, 80, 0, 0));
  mkTex('ploughM', 512, soil(PAL.ploughM, .15, 96, 131, 77));
  mkTex('harrow', 512, paint(512, 300, 41, (o, x, y, lo, md, hi, st, wn) => {
    set(o, PAL.harrow, 1 + (st - .5) * .3 + (md - .5) * .16 + (lo - .5) * .08 + (hi - .5) * .18 + (wn - .5) * .1);
  }));
  const crop = (green, cov, ox, oy) => paint(512, ox, oy, (o, x, y, lo, md, hi, st, wn) => {
    const row = .5 + .5 * Math.sin(y * 128 * 6.2832 / 512), ty = y % (512 / 11);
    const tram = (ty < 1.5 || (ty > 3.6 && ty < 5.1)) ? 1 : 0;
    let c = cov + (md - .5) * 1.1 + (lo - .5) * .25 + (st - .5) * .35 + (hi - .5) * .45 + (wn - .5) * .3;
    c = clamp01(c) * (.62 + .38 * row) * (tram ? .15 : 1);
    mix(o, PAL.soilW, green, c, 1 + (hi - .5) * .22 + (wn - .5) * .16 + (tram ? .07 : 0));
  });
  mkTex('wheat', 512, crop(PAL.wheat, .55, 211, 19));
  mkTex('rape', 512, crop(PAL.rape, .78, 57, 260));
  mkTex('stubble', 512, paint(512, 77, 333, (o, x, y, lo, md, hi, st, wn) => {
    const row = Math.sin(y * 170 * 6.2832 / 512), ty = y % (512 / 11);
    let m = 1 + (st - .5) * .3 + row * .04 + (hi - .5) * .16 + (wn - .5) * .14 - ((ty < 1.5 || (ty > 3.6 && ty < 5.1)) ? .07 : 0);
    if (wn > .955) m *= 1.1; else if (wn < .03) m *= .82;
    mix(o, PAL.stubble, PAL.ploughM, clamp01((.36 - md) * 2.2) * .7, m);
  }));
  const grass = (base, dry, dark, ox, oy, lw) => paint(512, ox, oy, (o, x, y, lo, md, hi, st, wn) => {
    const t = clamp01((md - .45) * 2.2 + (lo - .5) * lw), k = clamp01((.36 - hi) * 3) * .55;
    const m = 1 + (hi - .5) * .3 + (wn - .5) * .18 + (lo - .5) * .05 + (st - .5) * .06;
    mix(o, base, dry, t, 1); mix(o, o, dark, k, m);
  });
  mkTex('fallow', 512, grass(PAL.fallow, PAL.meadowDry, PAL.meadowDark, 401, 99, .3));
  mkTex('meadow', 512, grass(PAL.meadow, PAL.meadowDry, PAL.meadowDark, 0, 0, .3));
  mkTex('park', 512, grass(PAL.park, PAL.lawnDry, PAL.meadowDark, 250, 250, .6), (x, n) => trees(x, n, scatter(n, 140, 4, 9, .3, 11)));
  mkTex('garden', 512, paint(512, 123, 321, (o, x, y, lo, md, hi, st, wn) => {
    const bed = clamp01((md - .68) * 5), dry = clamp01((lo - .55) * 2.5);
    mix(o, PAL.lawn, PAL.lawnDry, dry, 1); mix(o, o, PAL.bed, bed * .85, 1 + (hi - .5) * .3 + (wn - .5) * .18 + (st - .5) * .06);
  }), (x, n) => trees(x, n, scatter(n, 300, 3.5, 9, .35, 12)));
  mkTex('forest', 512, paint(512, 17, 450, (o, x, y, lo, md, hi, st, wn) => set(o, PAL.forestFloor, 1 + (md - .5) * .3 + (wn - .5) * .2)), (x, n) => {
    const R = rng(13), list = [];
    for (let i = 0; i < 4200; i++) list.push({ x: R() * n, y: R() * n, r: 3.5 + R() * 5, ev: R() < .34, v: (R() * 3) | 0 });
    trees(x, n, list);
  });
  mkTex('orchard', 512, grass(PAL.fallow, PAL.meadowDry, PAL.meadowDark, 90, 180, .3), (x, n) => {
    const R = rng(14), list = [], rows = 42, per = 64;
    for (let j = 0; j < rows; j++) for (let i = 0; i < per; i++) if (R() > .08) list.push({ x: (i + .5) * n / per + (R() - .5), y: (j + .5) * n / rows + (R() - .5), r: 2.6 + R() * 1.4, ev: false, v: (R() * 3) | 0 });
    trees(x, n, list);
  });
  mkTex('pitch', 512, paint(512, 50, 50, (o, x, y, lo, md, hi, st, wn) => {
    set(o, [78, 83, 62], 1 + ((((x * 48 / 512) | 0) & 1) ? .045 : -.035) + (hi - .5) * .14 + (wn - .5) * .08 + (md - .5) * .1);
  }));
  mkTex('cemetery', 512, grass(PAL.park, PAL.lawnDry, PAL.meadowDark, 33, 300, .3), (x, n) => {
    const R = rng(15), cols = 80, rows = 60;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (R() < .25 || (i % 10) === 0 || (j % 12) === 0) continue; // gravel paths between blocks
      const px = (i + .5) * n / cols, py = (j + .5) * n / rows, l = 100 + R() * 50;
      x.fillStyle = 'rgba(10,10,8,.32)'; x.fillRect(px, py - .7, 2.2, 4);
      x.fillStyle = `rgb(${l | 0},${l - 2 | 0},${l - 6 | 0})`; x.fillRect(px - 1, py - 2, 2.2, 4);
    }
    trees(x, n, scatter(n, 40, 3, 5, .9, 16));
  });
  mkTex('indus', 512, paint(512, 200, 400, (o, x, y, lo, md, hi, st, wn) => { // yards: concrete slabs, gravel, weedy dirt
    const P = 512 / 51, slab = clamp01((md - .4) * 2.2 + (lo - .5) * .4), weed = clamp01((.34 - md) * 3) * clamp01((lo - .35) * 3);
    const jt = slab > .5 && ((x % P) < 1 || (y % P) < 1);
    let m = 1 + (hi - .5) * .22 + (wn - .5) * (.14 + (1 - slab) * .12) + (st - .5) * .08 - (jt ? .04 : 0);
    if (hi < .25 && slab > .5) m *= .9;
    mix(o, PAL.yard, PAL.concrete, slab, m); mix(o, o, PAL.meadowDark, weed * .35, 1);
  }));
  mkTex('constr', 512, paint(512, 320, 120, (o, x, y, lo, md, hi, st, wn) => {
    const p = clamp01((.2 - md) * 8);
    mix(o, PAL.mud, PAL.puddle, p, 1 + (st - .5) * .25 + (hi - .5) * .22 + (wn - .5) * .14);
  }), (x, n) => {
    const R = rng(17); x.lineCap = 'round';
    for (let i = 0; i < 26; i++) { // tyre tracks
      let px = R() * n, py = R() * n, a = R() * 6.28; x.strokeStyle = 'rgba(40,32,22,.28)'; x.lineWidth = 1.2;
      for (const off of [-2.6, 2.6]) {
        x.beginPath(); let qx = px, qy = py, qa = a; x.moveTo(qx + Math.sin(qa) * off, qy - Math.cos(qa) * off);
        for (let k = 0; k < 40; k++) { qa += (R() - .5) * .25; qx += Math.cos(qa) * 6; qy += Math.sin(qa) * 6; x.lineTo(qx + Math.sin(qa) * off, qy - Math.cos(qa) * off); }
        x.stroke();
      }
    }
  });
  mkTex('water', 512, paint(512, 60, 160, (o, x, y, lo, md, hi, st, wn) => {
    let m = 1 + (st - .5) * .16 + (lo - .5) * .14 + (hi - .5) * .05; if (wn > .997) m += .22;
    set(o, PAL.water, m);
  }));
  // small tiles (256 texels = 128 m)
  const asph = (base, ox, oy) => paint(256, ox, oy, (o, x, y, lo, md, hi, st, wn) => {
    let m = 1 + (md - .5) * .16 + (hi - .5) * .2 + (wn - .5) * .16 + (lo - .5) * .12;
    if (wn > .975) m *= 1.16; if (lo > .72) m *= .9;
    set(o, base, m);
  });
  const cracks = (x, n) => {
    const R = rng(18); x.strokeStyle = 'rgba(14,14,13,.45)'; x.lineWidth = .7;
    for (let i = 0; i < 30; i++) {
      let px = R() * n, py = R() * n, a = R() * 6.28; x.beginPath(); x.moveTo(px, py);
      for (let k = 0; k < 8; k++) { a += (R() - .5) * 1.4; px += Math.cos(a) * 3; py += Math.sin(a) * 3; x.lineTo(px, py); }
      x.stroke();
    }
  };
  mkTex('asph', 256, asph(PAL.asph, 10, 30), cracks);
  mkTex('asphD', 256, asph(PAL.asphD, 140, 70), cracks);
  mkTex('ballast', 256, paint(256, 33, 201, (o, x, y, lo, md, hi, st, wn) => set(o, PAL.ballast, 1 + (wn - .5) * .5 + (hi - .5) * .24 + (md - .5) * .12)));
  mkTex('dirt', 256, paint(256, 99, 99, (o, x, y, lo, md, hi, st, wn) => {
    mix(o, PAL.dirt, PAL.puddle, clamp01((.18 - lo) * 6) * .7, 1 + (hi - .5) * .24 + (wn - .5) * .18 + (md - .5) * .16);
  }));
  mkTex('grime', 256, paint(256, 7, 300, (o, x, y, lo, md, hi, st, wn) => { // roof weathering overlay (alpha only)
    o[0] = 20; o[1] = 18; o[2] = 14; o[3] = clamp01((.55 - md) * 1.1 + (hi - .5) * .5 + (wn - .5) * .25) * 80;
  }));
}

// large-scale colour variation over the whole map (1 px = 12 m)
let MOT = null;
function mottle() {
  const w = Math.ceil(W / 12), h = Math.ceil(H / 12), n = fbm(w, h, 11, 6, 5, 777), n2 = fbm(w, h, 40, 22, 2, 778);
  const [c, x] = canvas(w, h), im = x.createImageData(w, h), d = im.data;
  for (let i = 0; i < w * h; i++) {
    const v = (n[i] - .5) * 2.2 + (n2[i] - .5) * .6, j = i * 4;
    if (v > 0) { d[j] = 190; d[j + 1] = 178; d[j + 2] = 140; d[j + 3] = Math.min(1, v) * 40; }
    else { d[j] = 22; d[j + 1] = 24; d[j + 2] = 14; d[j + 3] = Math.min(1, -v) * 66; }
  }
  x.putImageData(im, 0, 0); MOT = c;
}

// ---------------------------------------------------------------- precomputed geometry
let PAR = null, ROT = null, RAILP = null;
function wpick(R, w) { let r = R(), i = 0; for (; i < w.length - 1; i++) { r -= w[i]; if (r < 0) break; } return i; }
function cuts(a, b, mn, mx, R) { const o = [a]; let x = a; while (b - x > mx * 1.25) { x += mn + R() * (mx - mn); o.push(x); } o.push(b); return o; }
function parcels() { // split OSM farmland into realistic crop parcels with their own furrow direction
  const R = rng(7); PAR = [];
  for (const f0 of L.land_farm.feats) {
    const f = ring(f0); if (f.length < 6) continue;
    const mr = minRect(hull(f)); if (!mr) continue;
    const { cx, cy, ux, uy, vx, vy } = mr, loc = new Array(f.length);
    for (let i = 0; i < f.length; i += 2) { const dx = f[i] - cx, dy = f[i + 1] - cy; loc[i] = dx * ux + dy * uy; loc[i + 1] = dx * vx + dy * vy; }
    const ss = cuts(-mr.a, mr.a, 380, 950, R), ts = cuts(-mr.b, mr.b, 110, 330, R);
    for (let i = 0; i + 1 < ss.length; i++) for (let j = 0; j + 1 < ts.length; j++) {
      let q = clipHP(loc, 1, 0, -ss[i]); q = clipHP(q, -1, 0, ss[i + 1]); q = clipHP(q, 0, 1, -ts[j]); q = clipHP(q, 0, -1, ts[j + 1]);
      if (q.length < 6 || Math.abs(area(q)) < .5) continue;
      const w = new Float32Array(q.length);
      for (let k = 0; k < q.length; k += 2) { w[k] = cx + q[k] * ux + q[k + 1] * vx; w[k + 1] = cy + q[k] * uy + q[k + 1] * vy; }
      let ang = Math.atan2(uy, ux); if ((ss[i + 1] - ss[i]) < (ts[j + 1] - ts[j])) ang += Math.PI / 2; if (R() < .12) ang += Math.PI / 2;
      const p = new Path2D(); addPath(p, w, true); const bb = bbox(w), t = (R() - .5) * .2;
      PAR.push({ p, x0: bb[0], y0: bb[1], x1: bb[2], y1: bb[3], crop: CROPS[wpick(R, CROPW)], ang, ox: R() * 256, oy: R() * 256,
        tint: t > 0 ? `rgba(196,184,150,${t.toFixed(3)})` : `rgba(18,18,10,${(-t * 1.3).toFixed(3)})` });
      put('pe', w, true, (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2, bb);
    }
  }
}
function rotated() { // per-feature oriented textures (orchard rows, pitch stripes, grave rows)
  ROT = [];
  for (const [layer, tex] of [['land_orchard', 'orchard'], ['land_pitch', 'pitch'], ['land_cemetery', 'cemetery']]) {
    for (const f0 of L[layer].feats) {
      const f = ring(f0); if (f.length < 6) continue; const mr = minRect(hull(f)); if (!mr) continue;
      const p = new Path2D(); addPath(p, f, true); const bb = bbox(f);
      ROT.push({ p, tex, x0: bb[0], y0: bb[1], x1: bb[2], y1: bb[3], ang: Math.atan2(mr.uy, mr.ux), ox: mr.cx, oy: mr.cy });
    }
  }
}
// roofs: muted tile browns, greys, anthracite (pitched); membranes / tar / sheet metal (flat)
const ROOF = ['#6b4c40', '#765849', '#5c463c', '#64605b', '#736e67', '#45454a', '#86837b', '#5a5955'];
const PITCH_W = [.2, .14, .1, .16, .14, .16, 0, .1], FLAT_W = [0, 0, .06, .16, .2, .12, .3, .16];
function buildings() {
  const feats = L.bld.feats, R = rng(3);
  for (let k = 0; k < feats.length; k++) {
    const f = ring(feats[k]); if (f.length < 6) continue;
    const A = Math.abs(area(f)), bb = bbox(f), cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    const h = hull(f), mr = minRect(h); if (!mr) continue;
    const rect = A / Math.max(1, 4 * mr.a * mr.b), big = A > 650 || rect < .5;
    // cast shadow = hull of footprint swept along the sun direction (+ a softer, longer penumbra)
    const len = A < 35 ? 1.8 : A < 250 ? 3.2 : A < 650 ? 3.8 : 5.2;
    for (const [key, k2] of [['sh', 1], ['sh2', 1.45]]) {
      const ox = SUN[0] * len * k2, oy = SUN[1] * len * k2, sp = new Float32Array(h.length * 2);
      for (let i = 0; i < h.length; i += 2) { sp[2 * i] = h[i]; sp[2 * i + 1] = h[i + 1]; sp[2 * i + 2] = h[i] + ox; sp[2 * i + 3] = h[i + 1] + oy; }
      put(key, hull(sp), true, cx, cy, [bb[0], bb[1], bb[2] + ox, bb[3] + oy]);
    }
    put('r' + wpick(R, big ? FLAT_W : PITCH_W), f, true, cx, cy, bb);
    put('b', f, true, cx, cy, bb);
    if (big) {
      if (mr.a > mr.b * 1.8 && rect > .85 && R() < .5) facets(f, mr, cx, cy, bb, true, true);
      else put('flat', f, true, cx, cy, bb);
      continue;
    }
    facets(f, mr, cx, cy, bb, mr.a > mr.b * 1.5 && R() < .55, false);
  }
}
function facets(f, mr, cx, cy, bb, gable, low) { // hip or gable roof planes, shaded by orientation to the sun
  const { ux, uy, vx, vy, a, b } = mr, P = (s, t) => [mr.cx + ux * s + vx * t, mr.cy + uy * s + vy * t];
  const c0 = P(-a, -b), c1 = P(a, -b), c2 = P(a, b), c3 = P(-a, b), rl = gable ? a : Math.max(0, a - b);
  const r1 = P(-rl, 0), r2 = P(rl, 0);
  const F = [[[...c0, ...c1, ...r2, ...r1], -vx, -vy], [[...c2, ...c3, ...r1, ...r2], vx, vy]];
  if (!gable) F.push([[...c1, ...c2, ...r2], ux, uy], [[...c3, ...c0, ...r1], -ux, -uy]);
  for (const [q, nx, ny] of F) {
    const d = nx * SUN[0] + ny * SUN[1];
    const key = d > .45 ? (low ? 'fm' : 'fd') : d > .08 ? 'fm' : d < -.45 && !low ? 'fl' : null;
    if (!key) continue;
    const c = clipConvex(Array.from(f), q); if (c.length >= 6) put(key, c, true, cx, cy, bb);
  }
  if (Math.abs(area(f)) / (4 * a * b) > .86) { // ridge + hip lines
    putSeg('rg', r1[0], r1[1], r2[0], r2[1]);
    if (!gable && !low) { for (const q of [c0, c3]) putSeg('rg', q[0], q[1], r1[0], r1[1]); for (const q of [c1, c2]) putSeg('rg', q[0], q[1], r2[0], r2[1]); }
  }
}
function forestEdge() { // lumpy crowns along forest borders so the canopy edge is not a ruler-straight cut
  const R = rng(21);
  for (const f0 of L.land_forest.feats) {
    const f = ring(f0);
    for (let i = 0, n = f.length; i < n; i += 2) {
      const x0 = f[i], y0 = f[i + 1], x1 = f[(i + 2) % n], y1 = f[(i + 3) % n], l = Math.hypot(x1 - x0, y1 - y0);
      for (let d = R() * 4; d < l; d += 3 + R() * 3) { const t = d / l, r = 2.2 + R() * 2.6; putCircle('fe', x0 + (x1 - x0) * t + (R() - .5) * 2.5, y0 + (y1 - y0) * t + (R() - .5) * 2.5, r); }
    }
  }
}
// mask of areas where field tree rows must not go (villages, industry, water, forest), 10 m cells
function blockMask() {
  const s = .1, w = Math.ceil(W * s), h = Math.ceil(H * s), [, x] = canvas(w, h, true);
  x.setTransform(s, 0, 0, s, 0, 0); x.fillStyle = '#fff';
  for (const k of ['land_res', 'land_ind', 'water', 'land_forest', 'land_construction', 'land_cemetery', 'land_pitch', 'bld']) x.fill(L[k].all);
  x.strokeStyle = '#fff'; x.lineWidth = 14; x.stroke(L.ww.all); x.lineWidth = 16; x.stroke(G.railPath);
  const d = x.getImageData(0, 0, w, h).data;
  return (px, py) => { const i = (Math.floor(py * s) * w + Math.floor(px * s)) * 4; return px < 0 || py < 0 || px >= W || py >= H || d[i + 3] > 40; };
}
function treeRows() { // windbreaks along field tracks / country roads / canals (very typical for Žitný ostrov)
  const R = rng(31), blocked = blockMask();
  const go = (feats, prob, off) => {
    for (const p of feats) {
      if (R() > prob) continue;
      const sides = R() < .35 ? [-1, 1] : [R() < .5 ? -1 : 1], ev = R() < .15, gapP = .06 + R() * .2;
      let gap = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3], l = Math.hypot(x1 - x0, y1 - y0); if (l < 1) continue;
        const nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
        for (let d = R() * 5; d < l; d += 4.5 + R() * 3) {
          if (gap > 0) { gap -= 5; continue; } if (R() < gapP * .2) { gap = 20 + R() * 60; continue; }
          for (const sd of sides) {
            const o = off + R() * 2, x = x0 + (x1 - x0) * d / l + nx * o * sd, y = y0 + (y1 - y0) * d / l + ny * o * sd;
            if (blocked(x, y)) continue;
            const r = 2.4 + R() * 2.2, e = ev || R() < .08;
            putCircle('ts', x + SUN[0] * r * 1.3, y + SUN[1] * r * 1.3, r * 1.05);
            putCircle(e ? 'te' : 'td', x, y, r);
            putCircle('th', x - r * .3, y - r * .34, r * .55);
          }
        }
      }
    }
  };
  go(L.road_track.feats, .42, 5.5);
  go(L.road_tertiary.feats.concat(L.road_secondary.feats), .5, 10);
  go(L.ww.feats, .7, 9);
}
function railGeom() { // two rails (standard gauge) as offset polylines + sleepers + road/boundary dash geometry
  const r = G.rail, n = r.length / 2, nrm = i => {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = r[2 * b] - r[2 * a], dy = r[2 * b + 1] - r[2 * a + 1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  };
  const mk = off => { const p = new Path2D(); for (let i = 0; i < n; i++) { const [nx, ny] = nrm(i), x = r[2 * i] + nx * off, y = r[2 * i + 1] + ny * off; if (i) p.lineTo(x, y); else p.moveTo(x, y); } return p; };
  RAILP = { a: mk(-.75), b: mk(.75) };
  for (let i = 0; i + 1 < n; i++) { // sleepers every 0.62 m
    const x0 = r[2 * i], y0 = r[2 * i + 1], dx = r[2 * i + 2] - x0, dy = r[2 * i + 3] - y0, l = Math.hypot(dx, dy); if (l < .1) continue;
    const nx = -dy / l * 1.3, ny = dx / l * 1.3;
    for (let d = .31; d < l; d += .62) { const x = x0 + dx * d / l, y = y0 + dy * d / l; putSeg('sl', x - nx, y - ny, x + nx, y + ny); }
  }
  for (const k of ['tertiary', 'secondary', 'primary', 'motorway']) for (const p of L['road_' + k].feats) dashes(p, false, [3, 6], 'cd');
  for (const k in G.bounds) for (const rr of G.bounds[k]) dashes(ring(rr), true, [24, 8, 3, 8], 'bd');
}

let ready = false;
G.terrainStats = {};
function prep() {
  if (ready) return; ready = true;
  const t0 = performance.now();
  textures(); const t1 = performance.now();
  for (const g of GRIDS) g.cells = new Array(g.nx * g.ny).fill(null);
  mottle(); parcels(); rotated(); buildings(); forestEdge(); treeRows(); railGeom();
  for (const g of GRIDS) g.cells = g.cells.filter(Boolean);
  G.terrainStats.texMs = +(t1 - t0).toFixed(1); G.terrainStats.prepMs = +(performance.now() - t0).toFixed(1);
}

// ---------------------------------------------------------------- drawing
const ROADS = [ // cls, width, casing width, major?
  ['service', 4.5, 6, 0], ['minor', 7, 8.8, 0], ['tertiary', 10, 12.6, 1], ['secondary', 11, 13.8, 1], ['primary', 13, 16, 1], ['motorway', 19, 22.6, 1]];
const COVER = ['land_farm', 'land_res', 'land_ind', 'land_forest', 'water']; // filled opaquely later
const LANDS = [['land_grass', 'meadow'], ['land_park', 'park'], ['land_res', 'garden'], ['land_ind', 'indus'], ['land_construction', 'constr']];
const hitV = (q, V) => q.x1 >= V.x0 && q.x0 <= V.x1 && q.y1 >= V.y0 && q.y0 <= V.y1;

// render the static map for world rect V; s = CSS px per metre (line minimums), D = device px per metre (texture LOD)
function render(ctx, view, s, D) {
  const V = view || { x0: 0, y0: 0, x1: W, y1: H };
  const lod = D >= 1.6 ? 0 : D >= .8 ? 1 : D >= .4 ? 2 : 3, fine = D >= 1.6;
  const lw = (w, px) => Math.max(w, px / s);
  const vis = view ? cellsIn(V, 4) : GRIDS[0].cells;
  const fillK = (k) => { for (const c of vis) { const p = c.P[k]; if (p) ctx.fill(p); } };
  const strokeK = (k) => { for (const c of vis) { const p = c.P[k]; if (p) ctx.stroke(p); } };
  const PR = G._tprof; let tp = PR && performance.now();
  const mark = PR ? (k) => { ctx.getImageData(0, 0, 1, 1); const t = performance.now(); PR[k] = (PR[k] || 0) + t - tp; tp = t; } : () => { };
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = view ? 'low' : 'high';

  // --- ground: winter meadow everywhere, then crop parcels and land use
  ctx.fillStyle = rgb(PAL.meadow); ctx.fillRect(V.x0, V.y0, V.x1 - V.x0, V.y1 - V.y0);
  const open = new Path2D(); open.rect(V.x0, V.y0, V.x1 - V.x0, V.y1 - V.y0);
  for (const k of COVER) each(L[k], view, p => open.addPath(p));
  ctx.fillStyle = pat('meadow', lod); ctx.fill(open, 'evenodd');
  for (const q of PAR) if (hitV(q, V)) { ctx.fillStyle = patRot(q.crop, lod, q.ang, q.ox, q.oy); ctx.fill(q.p); ctx.fillStyle = q.tint; ctx.fill(q.p); }
  ctx.strokeStyle = 'rgba(38,33,24,.3)'; ctx.lineWidth = lw(1.6, .8); strokeK('pe'); // parcel seams
  ctx.strokeStyle = 'rgba(96,94,72,.9)'; ctx.lineWidth = lw(4, 1); each(L.land_farm, view, p => ctx.stroke(p)); // grassy field margins
  mark('ground');
  for (const [k, t] of LANDS) { ctx.fillStyle = pat(t, lod); each(L[k], view, p => ctx.fill(p)); }
  for (const q of ROT) if (hitV(q, V)) { ctx.fillStyle = patRot(q.tex, lod, q.ang, q.ox, q.oy); ctx.fill(q.p); }
  mark('land');
  // forest: soft cast shadow, canopy, lumpy edge crowns
  ctx.fillStyle = 'rgba(8,10,6,.36)'; ctx.translate(SUN[0] * 5, SUN[1] * 5); each(L.land_forest, view, p => ctx.fill(p)); fillK('fe'); ctx.translate(-SUN[0] * 5, -SUN[1] * 5);
  ctx.fillStyle = pat('forest', lod); each(L.land_forest, view, p => ctx.fill(p)); fillK('fe');
  mark('forest');
  // large-scale tonal variation (wet hollows, soil changes)
  ctx.drawImage(MOT, 0, 0, W, H);
  mark('mottle');

  // --- water
  ctx.strokeStyle = 'rgba(58,52,38,.75)'; ctx.lineWidth = lw(7, 1.6); each(L.water, view, p => ctx.stroke(p));
  ctx.lineWidth = lw(13, 2.4); each(L.ww, view, p => ctx.stroke(p));
  ctx.fillStyle = pat('water', lod); each(L.water, view, p => ctx.fill(p));
  ctx.strokeStyle = pat('water', lod); ctx.lineWidth = lw(7, 1.2); each(L.ww, view, p => ctx.stroke(p));
  ctx.strokeStyle = 'rgba(10,16,14,.42)'; ctx.lineWidth = lw(2.6, .8); each(L.water, view, p => ctx.stroke(p));
  mark('water');

  // --- tree rows (windbreaks)
  ctx.fillStyle = 'rgba(8,10,6,.36)'; fillK('ts');
  ctx.fillStyle = '#4c463e'; fillK('td');
  ctx.fillStyle = '#2f3a2b'; fillK('te');
  if (s > .6) { ctx.fillStyle = 'rgba(150,140,118,.14)'; fillK('th'); }
  mark('treerows');

  // --- railway bed (before roads: level crossings keep the road surface)
  const rp = G.railPath;
  const rk = view ? 1 : 1.3; // overview bitmap: the railway must stay the most distinctive line when downscaled
  ctx.strokeStyle = view ? 'rgba(16,15,12,.62)' : 'rgba(14,13,10,.72)'; ctx.lineWidth = lw(10, 7 * rk); ctx.stroke(rp);
  ctx.strokeStyle = pat('ballast', lod); ctx.lineWidth = lw(6.8, 4.6 * rk); ctx.stroke(rp);
  ctx.lineWidth = lw(4, 1.6); each(L.railOther, view, p => ctx.stroke(p));
  if (s >= 2.2) { ctx.lineCap = 'butt'; ctx.strokeStyle = 'rgba(56,43,32,.92)'; ctx.lineWidth = .26; strokeK('sl'); ctx.lineCap = 'round'; }
  else { ctx.strokeStyle = 'rgba(50,40,30,.6)'; ctx.lineWidth = lw(2.6, 1.6); ctx.stroke(rp); }
  mark('railbed');

  // --- roads: dirt tracks, then gravel shoulders / kerbs, then asphalt, then faded markings
  ctx.strokeStyle = 'rgba(36,30,21,.36)'; ctx.lineWidth = lw(4.8, 1.8); each(L.road_track, view, p => ctx.stroke(p));
  ctx.strokeStyle = fine ? pat('dirt', lod) : rgb(PAL.dirt); ctx.lineWidth = lw(3.4, 1.1); each(L.road_track, view, p => ctx.stroke(p));
  if (s >= 1.1) { ctx.strokeStyle = 'rgba(90,88,64,.8)'; ctx.lineWidth = 1; each(L.road_track, view, p => ctx.stroke(p)); }
  for (const [k, , cw, maj] of ROADS) { ctx.strokeStyle = rgb(maj ? PAL.shoulder : PAL.kerb); ctx.lineWidth = lw(cw, k === 'service' ? 1 : maj ? 2.6 : 1.9); each(L['road_' + k], view, p => ctx.stroke(p)); }
  for (const [k, w, , maj] of ROADS) { ctx.strokeStyle = fine ? pat(maj ? 'asphD' : 'asph', lod) : rgb(maj ? PAL.asphD : PAL.asph); ctx.lineWidth = lw(w, k === 'service' ? .7 : maj ? 1.6 : 1.1); each(L['road_' + k], view, p => ctx.stroke(p)); }
  if (s >= 1.2) { // faded edge lines + centre dashes on major roads
    ctx.strokeStyle = 'rgba(190,186,172,.38)';
    for (const [k, w, , maj] of ROADS) if (maj) { ctx.lineWidth = w - .6; each(L['road_' + k], view, p => ctx.stroke(p)); }
    for (const [k, w, , maj] of ROADS) if (maj) { ctx.strokeStyle = fine ? pat('asphD', lod) : rgb(PAL.asphD); ctx.lineWidth = w - 1.3; each(L['road_' + k], view, p => ctx.stroke(p)); }
    ctx.strokeStyle = 'rgba(200,196,182,.48)'; ctx.lineWidth = lw(.15, .9); ctx.lineCap = 'butt'; strokeK('cd'); ctx.lineCap = 'round';
  }
  mark('roads');

  // --- rails (steel) over the road surface
  if (s >= 1.3) {
    ctx.strokeStyle = 'rgba(30,28,26,.95)'; ctx.lineWidth = lw(.24, 1.1); ctx.stroke(RAILP.a); ctx.stroke(RAILP.b);
    if (s >= 2) { ctx.strokeStyle = 'rgba(170,168,160,.7)'; ctx.lineWidth = .08; ctx.stroke(RAILP.a); ctx.stroke(RAILP.b); }
  } else { ctx.strokeStyle = 'rgba(26,24,22,.92)'; ctx.lineWidth = lw(1.7, view ? 1.6 : 1.5); ctx.stroke(rp); }
  ctx.strokeStyle = 'rgba(30,28,26,.8)'; ctx.lineWidth = lw(1.5, .8); each(L.railOther, view, p => ctx.stroke(p));
  mark('rails');

  // --- buildings: soft cast shadow, roofs, weathering, hip/gable shading, ridges, eaves
  if (s >= 1.6) { ctx.fillStyle = 'rgba(6,7,5,.16)'; fillK('sh2'); ctx.fillStyle = 'rgba(6,7,5,.32)'; fillK('sh'); }
  else { ctx.fillStyle = 'rgba(6,7,5,.38)'; fillK('sh'); }
  mark('bshadow');
  for (let i = 0; i < ROOF.length; i++) { ctx.fillStyle = ROOF[i]; fillK('r' + i); }
  mark('roofs');
  if (fine) { ctx.fillStyle = pat('grime', lod); fillK('b'); }
  ctx.fillStyle = 'rgba(0,0,0,.3)'; fillK('fd');
  ctx.fillStyle = 'rgba(0,0,0,.14)'; fillK('fm');
  ctx.fillStyle = 'rgba(255,246,226,.09)'; fillK('fl');
  if (s >= 1.2) { ctx.strokeStyle = 'rgba(24,22,19,.45)'; ctx.lineWidth = lw(.25, .7); strokeK('rg'); }
  if (s >= .7) { ctx.strokeStyle = 'rgba(16,15,13,.5)'; ctx.lineWidth = lw(.3, .7); strokeK('b'); }
  if (s >= 1) { ctx.strokeStyle = 'rgba(190,186,176,.16)'; ctx.lineWidth = lw(.6, .8); strokeK('flat'); }
  mark('bdetail');

  // --- municipal boundaries: thin, subtle survey line (faint dark trace + pale dash-dot)
  ctx.lineCap = 'butt';
  const bk = view ? 1 : 2.2; // the overview bitmap is shown downscaled ~0.4-0.6x, keep the line visible there
  ctx.strokeStyle = 'rgba(14,13,10,.24)'; ctx.lineWidth = lw(2.2, 2 * bk); ctx.stroke(L.bounds.all);
  ctx.strokeStyle = 'rgba(214,206,184,.5)'; ctx.lineWidth = lw(.9, bk); strokeK('bd');
  mark('bounds');
  ctx.restore();
}

// ---------------------------------------------------------------- live path: cached world-aligned tiles
// Tiles are TS device px square, rendered at zoom levels quantised to 4 steps per octave (always >= the real
// zoom, then drawn slightly downscaled), with TP px of padding so bilinear filtering never sees tile edges.
const TS = 512, TP = 2, BUDGET = 2, tiles = new Map(), pool = []; // BUDGET: new tiles per call when a substitute exists
let tileDpr = 0, tick = 0;
const tkey = (q, ix, iy) => q + ':' + ix + ':' + iy;
function tileFor(q, ix, iy, dpr) {
  const k = tkey(q, ix, iy); let t = tiles.get(k);
  if (!t) {
    const Dq = 2 ** q, [c, x] = pool.pop() || canvas(TS + 2 * TP, TS + 2 * TP), TW = TS / Dq, pw = TP / Dq;
    x.setTransform(Dq, 0, 0, Dq, TP - ix * TS, TP - iy * TS);
    render(x, { x0: ix * TW - pw, y0: iy * TW - pw, x1: (ix + 1) * TW + pw, y1: (iy + 1) * TW + pw }, Dq / dpr, Dq);
    t = { c, x, q, ix, iy, used: 0 }; tiles.set(k, t); G.terrainStats.tilesRendered = (G.terrainStats.tilesRendered || 0) + 1;
  }
  t.used = tick; return t;
}
// cached tiles of a neighbouring zoom level that fully cover the visible part of tile (q, ix, iy), or null
function substitutes(q, ix, iy, V) {
  const TW = TS / 2 ** q, x0 = Math.max(V.x0, ix * TW), y0 = Math.max(V.y0, iy * TW), x1 = Math.min(V.x1, (ix + 1) * TW), y1 = Math.min(V.y1, (iy + 1) * TW);
  for (const dq of [.25, -.25, .5]) { // prefer sharper (downscaled) levels; never upscale by more than one step
    const q2 = q + dq, T2 = TS / 2 ** q2, out = [];
    let ok = true;
    for (let jy = Math.floor(y0 / T2); ok && jy * T2 < y1; jy++) for (let jx = Math.floor(x0 / T2); jx * T2 < x1; jx++) {
      const t = tiles.get(tkey(q2, jx, jy)); if (!t) { ok = false; break; } out.push(t);
    }
    if (ok) return out;
  }
  return null;
}
function blit(ctx, t) {
  const TW = TS / 2 ** t.q, e = 1.5 / 2 ** t.q;
  ctx.drawImage(t.c, TP, TP, TS + 1.5, TS + 1.5, t.ix * TW, t.iy * TW, TW + e, TW + e);
}
G.drawStatic = function (ctx, view, s, detail) {
  prep();
  const m = view && ctx.getTransform();
  if (!m || G.terrainDirect || Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9) return render(ctx, view, s, m ? m.a : s);
  const D = m.a, dpr = D / s;
  if (Math.abs(dpr - tileDpr) > 1e-6) { tiles.clear(); tileDpr = dpr; }
  const q = Math.ceil(Math.log2(D) * 4 - .02) / 4, TW = TS / 2 ** q;
  tick++;
  const x0 = Math.max(0, Math.floor(view.x0 / TW)), y0 = Math.max(0, Math.floor(view.y0 / TW));
  const x1 = Math.min(Math.ceil(W / TW) - 1, Math.floor(view.x1 / TW)), y1 = Math.min(Math.ceil(H / TW) - 1, Math.floor(view.y1 / TW));
  const have = [], subs = new Set(); let n = 0, made = 0;
  for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) {
    n++; let t = tiles.get(tkey(q, ix, iy));
    // (canvas rasterises lazily, so the budget counts tiles, not milliseconds)
    if (!t && made >= BUDGET) { // over budget: show a neighbouring level for now, refine on later frames
      const sb = substitutes(q, ix, iy, view); if (sb) { for (const u of sb) { u.used = tick; subs.add(u); } continue; }
    }
    if (!t) made++;
    have.push(t ? (t.used = tick, t) : tileFor(q, ix, iy, dpr));
  }
  G.terrainStats.last = { q, n, made, subs: subs.size };
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
  for (const t of subs) blit(ctx, t);
  for (const t of have) blit(ctx, t);
  ctx.restore();
  const cap = Math.max(48, n * 3);
  if (tiles.size > cap) { // evict least recently used
    const old = [...tiles.entries()].filter(([, t]) => t.used !== tick).sort((a, b) => a[1].used - b[1].used);
    for (let i = 0; i < old.length && tiles.size > cap; i++) { tiles.delete(old[i][0]); if (pool.length < 8) pool.push([old[i][1].c, old[i][1].x]); }
  }
};
G.terrainFlush = () => { tiles.clear(); };

// prerendered bitmap for zoomed-out views (+ minimap)
G.buildBitmap = function () {
  const t0 = performance.now();
  prep();
  const [c, ctx] = canvas(Math.ceil(W * G.BS), Math.ceil(H * G.BS));
  ctx.setTransform(G.BS, 0, 0, G.BS, 0, 0);
  render(ctx, null, G.BS, G.BS);
  G.bitmap = c;
  const [m, mc] = canvas(440, Math.round(440 * H / W));
  mc.imageSmoothingEnabled = true; mc.imageSmoothingQuality = 'high'; mc.drawImage(c, 0, 0, m.width, m.height); G.miniBitmap = m;
  G.terrainStats.bitmapMs = +(performance.now() - t0).toFixed(1);
};
}
