'use strict';
// terrain.js — gritty, photo-real "winter ortho" map renderer.
// Overrides G.drawStatic / G.buildBitmap from map.js (the originals stay as G.drawStaticOSM / G.buildBitmapOSM).
// Look: cold overcast December day seen from a satellite: muddy ploughed fields with furrows, khaki winter grass,
// dark canopy with soft shadows, wet asphalt, gravel tracks, tile roofs with hip/gable shading and cast shadows.
// Close up: tile courses, chimneys, solar arrays and skylights on every roof, driveways and plot boundaries, worn and
// patched roads, reedy shores, field headlands. Each finished tile is then "developed" like an aerial photo (local
// contrast + filmic curve, on the GPU when available).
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
function pip(p, x, y) { // point in polygon (even-odd)
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c;
}
const allIn = (f, q) => { for (let i = 0; i < q.length; i += 2) if (!pip(f, q[i], q[i + 1])) return false; return true; };
function sweep(q, len) { // hull of a convex shape and its copy pushed along the sun direction (a cast shadow)
  const o = new Float32Array(q.length * 2);
  for (let i = 0; i < q.length; i += 2) { o[2 * i] = q[i]; o[2 * i + 1] = q[i + 1]; o[2 * i + 2] = q[i] + SUN[0] * len; o[2 * i + 3] = q[i + 1] + SUN[1] * len; }
  return hull(o);
}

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
  stubble: [114, 107, 88], harrow: [100, 87, 69], fallow: [102, 99, 76],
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
  // winter reed beds (lake shores, canals): pale straw, streaky, with dark wet gaps
  mkTex('reed', 256, paint(256, 180, 60, (o, x, y, lo, md, hi, st, wn) => {
    const gap = clamp01((.34 - md) * 4) * .8;
    mix(o, [116, 106, 82], [54, 54, 42], gap, 1 + (st - .5) * .5 + (wn - .5) * .34 + (hi - .5) * .2);
  }));
  // roof tile courses / sheet ribs: alpha overlays, rotated per roof plane at draw time (pattern +y = downhill)
  const ov = (w, h, f) => {
    const [c, x] = canvas(w, h, true), im = x.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) { const [v, al] = f(xx, y), j = (y * w + xx) * 4; im.data[j] = im.data[j + 1] = im.data[j + 2] = v; im.data[j + 3] = al; }
    x.putImageData(im, 0, 0); return pctx.createPattern(c, 'repeat');
  };
  TEX.courses = ov(48, 32, (x, y) => { const r = y & 7, seam = ((x + ((y >> 3) & 1) * 3) % 6) === 0; return r === 7 ? [0, 120] : r === 6 ? [0, 50] : r === 0 ? [255, 40] : seam ? [0, 46] : [0, 10]; });
  TEX.ribs = ov(8, 8, x => x === 0 ? [255, 44] : x === 1 ? [0, 80] : x === 2 ? [0, 30] : [0, 8]);
}

// large-scale colour variation over the whole map (1 px = 12 m)
let MOT = null, WREF = null;
function mottle() {
  const w = Math.ceil(W / 12), h = Math.ceil(H / 12), n = fbm(w, h, 11, 6, 5, 777), n2 = fbm(w, h, 40, 22, 2, 778);
  const [c, x] = canvas(w, h), im = x.createImageData(w, h), d = im.data;
  for (let i = 0; i < w * h; i++) {
    const v = (n[i] - .5) * 2.2 + (n2[i] - .5) * .6, j = i * 4;
    if (v > 0) { d[j] = 190; d[j + 1] = 178; d[j + 2] = 140; d[j + 3] = Math.min(1, v) * 40; }
    else { d[j] = 22; d[j + 1] = 24; d[j + 2] = 14; d[j + 3] = Math.min(1, -v) * 66; }
  }
  x.putImageData(im, 0, 0); MOT = c;
  // sky reflected on open water: soft, large brighter patches (wind-roughened areas reflect more of the grey sky)
  const r = fbm(w, h, 26, 15, 3, 779), [c2, x2] = canvas(w, h), im2 = x2.createImageData(w, h), d2 = im2.data;
  for (let i = 0; i < w * h; i++) { const j = i * 4; d2[j] = 166; d2[j + 1] = 176; d2[j + 2] = 178; d2[j + 3] = clamp01((r[i] - .42) * 2.2) * 50; }
  x2.putImageData(im2, 0, 0); WREF = c2;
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
      let ang = Math.atan2(uy, ux), ax = 0; if ((ss[i + 1] - ss[i]) < (ts[j + 1] - ts[j])) { ang += Math.PI / 2; ax = 1; } if (R() < .12) { ang += Math.PI / 2; ax ^= 1; }
      const p = new Path2D(); addPath(p, w, true); const bb = bbox(w), t = (R() - .5) * .2;
      // headlands: the strips at both ends of the furrows where the tractor turns, worked across the field
      let hp = null; const HL = 12 + R() * 9;
      { let lo = 1e9, hi = -1e9; for (let k = ax; k < q.length; k += 2) { if (q[k] < lo) lo = q[k]; if (q[k] > hi) hi = q[k]; }
        if (hi - lo > HL * 4) {
          const A = ax ? [0, -1, lo + HL, 0, 1, -(hi - HL)] : [-1, 0, lo + HL, 1, 0, -(hi - HL)];
          for (const h of [clipHP(q, A[0], A[1], A[2]), clipHP(q, A[3], A[4], A[5])]) {
            if (h.length < 6) continue; const hw = new Float32Array(h.length);
            for (let k = 0; k < h.length; k += 2) { hw[k] = cx + h[k] * ux + h[k + 1] * vx; hw[k + 1] = cy + h[k] * uy + h[k + 1] * vy; }
            addPath(hp || (hp = new Path2D()), hw, true);
          }
        } }
      PAR.push({ p, hp, x0: bb[0], y0: bb[1], x1: bb[2], y1: bb[3], crop: CROPS[wpick(R, CROPW)], ang, ox: R() * 256, oy: R() * 256,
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
// roofs: muted tile browns, terracotta, greys, anthracite (pitched); membranes / tar / sheet metal (flat).
// Every roof also gets one of four lightness variants (same tiles, different age and dirt), so no two neighbours match.
const ROOF = ['#6b4c40', '#765849', '#5c463c', '#64605b', '#736e67', '#45454a', '#86837b', '#5a5955', '#7f4a3a', '#4b3b34'];
const PITCH_W = [.17, .12, .09, .14, .12, .15, 0, .08, .08, .05], FLAT_W = [0, 0, .06, .16, .2, .12, .3, .16, 0, 0];
const RV = [.86, .95, 1.04, 1.13];
const ROOFC = ROOF.map(h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return RV.map((m, v) => rgb([c[0] * m * (v & 1 ? .98 : 1.03), c[1] * m, c[2] * m * (v & 1 ? 1.03 : .97)].map(x => Math.min(255, x) | 0))); });
const NQ = 48; // roof-course directions (7.5° buckets)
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
      const ox = SUN[0] * len * k2, oy = SUN[1] * len * k2;
      put(key, sweep(h, len * k2), true, cx, cy, [bb[0], bb[1], bb[2] + ox, bb[3] + oy]);
    }
    const bx = [bb[0], bb[1], bb[2] + 3, bb[3] + 3]; // + room for chimney / rooftop-unit shadows
    put('r' + wpick(R, big ? FLAT_W : PITCH_W) + '_' + ((R() * RV.length) | 0), f, true, cx, cy, bb);
    put('b', f, true, cx, cy, bb);
    if (big) {
      if (mr.a > mr.b * 1.8 && rect > .85 && R() < .5) facets(f, mr, cx, cy, bx, true, true, R);
      else { put('flat', f, true, cx, cy, bb); flatRoof(f, mr, cx, cy, bx, rect, R); }
      continue;
    }
    facets(f, mr, cx, cy, bx, mr.a > mr.b * 1.5 && R() < .55, false, R);
  }
}
function facets(f, mr, cx, cy, bb, gable, low, R) { // hip or gable roof planes, shaded by orientation to the sun
  const { ux, uy, vx, vy, a, b } = mr, P = (s, t) => [mr.cx + ux * s + vx * t, mr.cy + uy * s + vy * t];
  const Q = (s0, s1, t0, t1) => [...P(s0, t0), ...P(s1, t0), ...P(s1, t1), ...P(s0, t1)];
  const c0 = P(-a, -b), c1 = P(a, -b), c2 = P(a, b), c3 = P(-a, b), rl = gable ? a : Math.max(0, a - b);
  const r1 = P(-rl, 0), r2 = P(rl, 0);
  const F = [[[...c0, ...c1, ...r2, ...r1], -vx, -vy], [[...c2, ...c3, ...r1, ...r2], vx, vy]];
  if (!gable) F.push([[...c1, ...c2, ...r2], ux, uy], [[...c3, ...c0, ...r1], -ux, -uy]);
  for (const [q, nx, ny] of F) {
    const d = nx * SUN[0] + ny * SUN[1];
    const key = d > .45 ? (low ? 'fm' : 'fd') : d > .08 ? 'fm' : d < -.45 && !low ? 'fl' : null;
    const c = clipConvex(Array.from(f), q); if (c.length < 6) continue;
    if (key) put(key, c, true, cx, cy, bb);
    // tile courses (houses) or trapezoidal sheet ribs (halls), oriented by the downhill direction of the plane
    const k = Math.round((Math.atan2(-nx, ny) + Math.PI) / (2 * Math.PI) * NQ) % NQ;
    put((low ? 'rb' : 'tq') + k, c, true, cx, cy, bb);
  }
  if (Math.abs(area(f)) / (4 * a * b) > .86) { // ridge + hip lines
    putSeg('rg', r1[0], r1[1], r2[0], r2[1]);
    if (!gable && !low) { for (const q of [c0, c3]) putSeg('rg', q[0], q[1], r1[0], r1[1]); for (const q of [c1, c2]) putSeg('rg', q[0], q[1], r2[0], r2[1]); }
  }
  // the long plane that faces the most to the south carries the solar array; skylights go on the other one
  const sg = vy >= 0 ? 1 : -1, lit = (sg * vx * SUN[0] + sg * vy * SUN[1]) < -.08 ? 1 : 0;
  let pv = false;
  if (R() < (low ? .3 : .19)) {
    const tA = sg * b * (low ? .12 : .3), tB = sg * b * .86, t0 = Math.min(tA, tB), t1 = Math.max(tA, tB);
    const half = (low ? a : rl + (a - rl) * .3) - (low ? 1.5 : .4), pw = 1.04, ph = 1.68;
    const cols = Math.floor(2 * half / pw), rows = Math.floor((t1 - t0) / ph);
    if (cols >= 2 && rows >= 1) {
      const w2 = cols * pw / 2, hh = rows * ph, tm = (t0 + t1) / 2 - hh / 2, sm = (R() - .5) * Math.max(0, half - w2);
      const arr = Q(sm - w2, sm + w2, tm, tm + hh);
      if (allIn(f, arr)) {
        pv = true; put('pv' + lit, arr, true, cx, cy, bb); put('pvf', arr, true, cx, cy, bb);
        for (let i = 1; i < cols; i++) { const s = sm - w2 + i * pw, p0 = P(s, tm), p1 = P(s, tm + hh); putSeg('pvg', p0[0], p0[1], p1[0], p1[1]); }
        for (let j = 1; j < rows; j++) { const t = tm + j * ph, p0 = P(sm - w2, t), p1 = P(sm + w2, t); putSeg('pvg', p0[0], p0[1], p1[0], p1[1]); }
      }
    }
  }
  if (low) return;
  if (R() < .3) { // roof windows
    const side = pv ? -sg : (R() < .5 ? -1 : 1), n = 1 + (R() < .4 ? 1 : 0), t = side * b * (.42 + R() * .14);
    for (let i = 0; i < n; i++) {
      const s = (n === 1 ? (R() - .5) * rl : (i ? 1 : -1) * Math.min(rl * .6 + .6, a * .5)), q = Q(s - .39, s + .39, t - .59, t + .59);
      if (allIn(f, q)) { put('sky', q, true, cx, cy, bb); put('skyF', q, true, cx, cy, bb); }
    }
  }
  if (R() < .74) { // chimney near the ridge, with its own little cast shadow across the tiles
    const s0 = (R() - .5) * 1.3 * Math.max(rl, .6), t0 = (R() < .5 ? -1 : 1) * b * (.1 + R() * .22), hw = .28 + R() * .14, hh = .34 + R() * .16;
    const q = Q(s0 - hw, s0 + hw, t0 - hh, t0 + hh);
    if (!pv || Math.sign(t0) !== sg) if (allIn(f, q)) {
      put('chS', sweep(q, 1.2 + R() * .7), true, cx, cy, bb);
      put(R() < .55 ? 'chB0' : 'chB1', q, true, cx, cy, bb);
      put('chT', Q(s0 - hw * .5, s0 + hw * .5, t0 - hh * .5, t0 + hh * .5), true, cx, cy, bb);
    }
  }
}
function flatRoof(f, mr, cx, cy, bb, rect, R) { // flat roofs: solar rows or rooftop plant (AC units, vents), each with a shadow
  const { ux, uy, vx, vy, a, b } = mr, P = (s, t) => [mr.cx + ux * s + vx * t, mr.cy + uy * s + vy * t];
  const Q = (s0, s1, t0, t1) => [...P(s0, t0), ...P(s1, t0), ...P(s1, t1), ...P(s0, t1)];
  if (rect > .8 && a > 9 && b > 6 && R() < .22) {
    for (let t = -b + 1.8; t + 2.2 < b - 1.4; t += 3.6) {
      const q = Q(-a + 1.6, a - 1.6, t, t + 2.1); if (!allIn(f, q)) continue;
      put('hvS', sweep(q, .9), true, cx, cy, bb); put('pv0', q, true, cx, cy, bb); put('pvf', q, true, cx, cy, bb);
    }
    return;
  }
  const n = Math.min(7, Math.floor(a * b / 160) + (R() < .6 ? 1 : 0));
  for (let k = 0; k < n; k++) {
    const w = .9 + R() * 2.4, h = .9 + R() * 1.8, s0 = (R() * 2 - 1) * Math.max(0, a - w - 1.2), t0 = (R() * 2 - 1) * Math.max(0, b - h - 1.2);
    const q = Q(s0 - w / 2, s0 + w / 2, t0 - h / 2, t0 + h / 2); if (!allIn(f, q)) continue;
    put('hvS', sweep(q, .8 + R() * .8), true, cx, cy, bb); put(R() < .7 ? 'hv0' : 'hv1', q, true, cx, cy, bb);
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
// village plots: a driveway from the street to most houses, and a front boundary along village streets that changes
// every plot (rendered wall, dark metal / wooden fence, clipped hedge), with gate gaps; the roads and driveways painted
// later cut the openings
const DW = 4, DWC = ['#8d897f', '#837869', '#958b78', '#5e5f5c']; // driveways: concrete, brownish pavers, gravel, old asphalt
function plots() {
  const R = rng(41), sc = .1, mw = Math.ceil(W * sc), mh = Math.ceil(H * sc), [, mx] = canvas(mw, mh, true);
  mx.setTransform(sc, 0, 0, sc, 0, 0); mx.fillStyle = '#fff'; mx.fill(L.land_res.all);
  const res = mx.getImageData(0, 0, mw, mh).data;
  const inRes = (x, y) => x >= 0 && y >= 0 && x < W && y < H && res[(Math.floor(y * sc) * mw + Math.floor(x * sc)) * 4 + 3] > 128;
  // road segments in a 40 m grid
  const CS = 40, gw = Math.ceil(W / CS), gh = Math.ceil(H / CS), grid = new Array(gw * gh), seg = [];
  const KINDS = [['service', 2.3], ['minor', 3.5], ['tertiary', 5], ['secondary', 5.5], ['primary', 6.5]];
  for (const [k, hw] of KINDS) for (const p of L['road_' + k].feats) for (let i = 0; i + 3 < p.length; i += 2) {
    const x0 = p[i], y0 = p[i + 1], x1 = p[i + 2], y1 = p[i + 3]; if (Math.hypot(x1 - x0, y1 - y0) < .5) continue;
    const id = seg.length; seg.push([x0, y0, x1, y1, hw, k]);
    const a0 = Math.max(0, Math.floor(Math.min(x0, x1) / CS)), a1 = Math.min(gw - 1, Math.floor(Math.max(x0, x1) / CS));
    const b0 = Math.max(0, Math.floor(Math.min(y0, y1) / CS)), b1 = Math.min(gh - 1, Math.floor(Math.max(y0, y1) / CS));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) (grid[b * gw + a] || (grid[b * gw + a] = [])).push(id);
  }
  const nearest = (x, y) => { // closest road point within ~40 m: [x, y, dist, dirx, diry, halfwidth]
    let best = null; const a = Math.floor(x / CS), b = Math.floor(y / CS);
    for (let yy = b - 1; yy <= b + 1; yy++) for (let xx = a - 1; xx <= a + 1; xx++) {
      if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
      for (const id of grid[yy * gw + xx] || []) {
        const [x0, y0, x1, y1, hw] = seg[id], dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
        const t = clamp01(((x - x0) * dx + (y - y0) * dy) / l2), px = x0 + dx * t, py = y0 + dy * t, d = Math.hypot(x - px, y - py) - hw;
        if (!best || d < best[2]) { const l = Math.sqrt(l2); best = [px, py, d, dx / l, dy / l, hw]; }
      }
    }
    return best;
  };
  // houses: density grid (10 m) for the fences, driveways for the dwellings
  const HC = 10, hw_ = Math.ceil(W / HC), hh_ = Math.ceil(H / HC), dens = new Uint8Array(hw_ * hh_);
  for (const f0 of L.bld.feats) {
    const f = ring(f0); if (f.length < 6) continue;
    const A = Math.abs(area(f)), bb = bbox(f), cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
    if (A < 30 || A > 600) continue;
    const gi = Math.floor(cy / HC) * hw_ + Math.floor(cx / HC); if (gi >= 0 && gi < dens.length && dens[gi] < 255) dens[gi]++;
    if (A < 55 || !inRes(cx, cy) || R() > .78) continue;
    const r = nearest(cx, cy); if (!r || r[2] < 3.5 || r[2] > 30) continue;
    const off = (R() < .5 ? -1 : 1) * Math.min(Math.sqrt(A) * .3, 4.5), ox = r[3] * off, oy = r[4] * off, m = (R() * DW) | 0;
    const x0 = cx + ox, y0 = cy + oy, x1 = r[0] + ox, y1 = r[1] + oy, l = Math.hypot(x1 - x0, y1 - y0);
    putSeg('dw' + m, x0, y0, x1, y1);
    if (R() < .35 && l > 8) putSeg('dwp' + m, x0, y0, x0 + (x1 - x0) * 6 / l, y0 + (y1 - y0) * 6 / l); // parking pad by the house
  }
  const houses = (x, y) => { // dwellings within ~20 m
    const a = Math.floor(x / HC), b = Math.floor(y / HC); let n = 0;
    for (let yy = b - 2; yy <= b + 2; yy++) for (let xx = a - 2; xx <= a + 2; xx++) if (xx >= 0 && yy >= 0 && xx < hw_ && yy < hh_) n += dens[yy * hw_ + xx];
    return n;
  };
  // front boundaries: walk both kerbs of every street segment, one boundary piece per plot
  const FT = [['fw', .34], ['ff', .36], ['fh', .2], [null, .1]];
  for (const [x0, y0, x1, y1, hw, k] of seg) {
    if (k === 'service') continue;
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
    for (const sd of [-1, 1]) {
      const o = (hw + 1.4 + R() * 1.6) * sd, nx = -uy * o, ny = ux * o;
      for (let d = R() * 6; d < l - 2;) {
        const pw = 11 + R() * 13, e = Math.min(l - 1, d + pw), mxp = x0 + ux * (d + e) / 2 + nx, myp = y0 + uy * (d + e) / 2 + ny;
        const type = FT[wpick(R, FT.map(t => t[1]))][0];
        if (type && e - d > 3 && inRes(mxp, myp) && houses(mxp, myp) > 0) {
          const g = R() < .45 ? d + 1.5 + R() * Math.max(0, e - d - 6) : -1; // gate opening
          for (const [a, b] of g < 0 ? [[d + .3, e - .3]] : [[d + .3, g], [g + 3.4, e - .3]]) {
            if (b - a < .8) continue;
            const ax = x0 + ux * a + nx, ay = y0 + uy * a + ny, bx = x0 + ux * b + nx, by = y0 + uy * b + ny;
            const sl = type === 'fh' ? 1.3 : type === 'fw' ? 1 : .5;
            putSeg(type + 'S', ax + SUN[0] * sl, ay + SUN[1] * sl, bx + SUN[0] * sl, by + SUN[1] * sl);
            putSeg(type, ax, ay, bx, by);
          }
        }
        d = e;
      }
    }
  }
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
function roadDetail() { // asphalt repair patches (mostly in one lane) and manhole covers on village streets
  const R = rng(51);
  for (const [k, w] of [['minor', 7], ['tertiary', 10], ['secondary', 11], ['primary', 13]]) for (const p of L['road_' + k].feats) {
    let next = R() * 60, mh = 15 + R() * 40, dist = 0;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x0 = p[i], y0 = p[i + 1], dx = p[i + 2] - x0, dy = p[i + 3] - y0, l = Math.hypot(dx, dy); if (l < .1) continue;
      const ux = dx / l, uy = dy / l;
      for (; next < dist + l; next += 12 + R() * 100) {
        const t = next - dist, len = 1.2 + R() * 6, o = (R() < .65 ? (R() < .5 ? -1 : 1) * w * .24 : 0) + (R() - .5) * .5;
        if (t + len < l) { const ax = x0 + ux * t - uy * o, ay = y0 + uy * t + ux * o; putSeg(R() < .6 ? 'pd' : 'pg', ax, ay, ax + ux * len, ay + uy * len); }
      }
      for (; k === 'minor' && mh < dist + l; mh += 30 + R() * 45) { const t = mh - dist; putCircle('mh', x0 + ux * t, y0 + uy * t, .33); }
      dist += l;
    }
  }
}
function reeds() { // winter reed fringes along parts of every lake / pond shore
  const R = rng(61);
  for (const f0 of L.water.feats) {
    const f = ring(f0); if (f.length < 6) continue;
    dashes(f, true, [15 + R() * 70, 8 + R() * 60, 8 + R() * 40, 20 + R() * 90], 'reed', R());
  }
}

let ready = false;
G.terrainStats = {};
function prep() {
  if (ready) return; ready = true;
  const t0 = performance.now();
  textures(); const t1 = performance.now();
  for (const g of GRIDS) g.cells = new Array(g.nx * g.ny).fill(null);
  mottle(); parcels(); rotated(); buildings(); plots(); forestEdge(); treeRows(); railGeom(); roadDetail(); reeds();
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
  const lod = D >= 1.6 ? 0 : D >= .8 ? 1 : D >= .4 ? 2 : 3, fine = D >= 1.6, mid = D >= .8; // mid: road surfaces textured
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
  for (const q of PAR) if (hitV(q, V)) {
    ctx.fillStyle = patRot(q.crop, lod, q.ang, q.ox, q.oy); ctx.fill(q.p);
    if (q.hp && D >= .2) { ctx.fillStyle = patRot(q.crop, lod, q.ang + Math.PI / 2, q.ox, q.oy); ctx.fill(q.hp); ctx.fillStyle = 'rgba(30,26,18,.07)'; ctx.fill(q.hp); }
    ctx.fillStyle = q.tint; ctx.fill(q.p);
  }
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

  // --- village plots: front boundaries (shadow first; rendered wall / dark fence / thuja hedge), then driveways
  if (D >= .9) {
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(8,10,6,.28)'; ctx.lineWidth = lw(1.7, .6); strokeK('fhS');
    ctx.strokeStyle = 'rgba(8,10,6,.24)'; ctx.lineWidth = lw(.5, .5); strokeK('fwS');
    ctx.strokeStyle = 'rgba(8,10,6,.16)'; ctx.lineWidth = lw(.3, .4); strokeK('ffS');
    ctx.strokeStyle = '#353f2e'; ctx.lineWidth = lw(1.3, .8); strokeK('fh');
    if (D >= 1.8) { ctx.strokeStyle = 'rgba(120,132,96,.22)'; ctx.lineWidth = .45; ctx.translate(-.3, -.35); strokeK('fh'); ctx.translate(.3, .35); }
    ctx.strokeStyle = '#a19c90'; ctx.lineWidth = lw(.3, .55); strokeK('fw');
    ctx.strokeStyle = 'rgba(42,40,36,.8)'; ctx.lineWidth = lw(.12, .45); strokeK('ff');
    for (let m = 0; m < DW; m++) { ctx.strokeStyle = DWC[m]; ctx.lineWidth = lw(2.8, .9); strokeK('dw' + m); ctx.lineWidth = lw(5.5, 1.4); strokeK('dwp' + m); }
    if (fine) { ctx.strokeStyle = pat('grime', lod); for (let m = 0; m < DW; m++) { ctx.lineWidth = 2.8; strokeK('dw' + m); ctx.lineWidth = 5.5; strokeK('dwp' + m); } }
    ctx.lineCap = 'round';
  }
  mark('plots');

  // --- water
  ctx.strokeStyle = 'rgba(58,52,38,.75)'; ctx.lineWidth = lw(7, 1.6); each(L.water, view, p => ctx.stroke(p));
  ctx.lineWidth = lw(13, 2.4); each(L.ww, view, p => ctx.stroke(p));
  if (D >= .8) { ctx.strokeStyle = pat('reed', lod); ctx.lineWidth = 10.5; each(L.ww, view, p => ctx.stroke(p)); } // reed-lined canals
  ctx.fillStyle = pat('water', lod); each(L.water, view, p => ctx.fill(p));
  ctx.strokeStyle = pat('water', lod); ctx.lineWidth = lw(D >= .8 ? 6 : 7, 1.2); each(L.ww, view, p => ctx.stroke(p));
  { // sky reflection patches + lighter, browner shallows along the shore (stacked strokes clipped to the water)
    const wp = new Path2D(); let any = false; each(L.water, view, p => { wp.addPath(p); any = true; });
    if (any) {
      ctx.save(); ctx.clip(wp); ctx.drawImage(WREF, 0, 0, W, H);
      ctx.strokeStyle = 'rgba(104,106,82,.1)'; for (const w2 of [24, 14, 7]) { ctx.lineWidth = lw(w2, 1); ctx.stroke(wp); }
      ctx.restore();
    }
  }
  ctx.strokeStyle = 'rgba(10,16,14,.42)'; ctx.lineWidth = lw(2.6, .8); each(L.water, view, p => ctx.stroke(p));
  if (D >= .8) { // reed fringes with their shadow on the water
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(8,12,8,.26)'; ctx.lineWidth = 5; ctx.translate(SUN[0] * 1.6, SUN[1] * 1.6); strokeK('reed'); ctx.translate(-SUN[0] * 1.6, -SUN[1] * 1.6);
    ctx.lineCap = 'round'; ctx.strokeStyle = pat('reed', lod); ctx.lineWidth = 4.6; strokeK('reed');
  }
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
  ctx.strokeStyle = mid ? pat('dirt', lod) : rgb(PAL.dirt); ctx.lineWidth = lw(3.4, 1.1); each(L.road_track, view, p => ctx.stroke(p));
  if (s >= 1.1) { ctx.strokeStyle = 'rgba(90,88,64,.8)'; ctx.lineWidth = 1; each(L.road_track, view, p => ctx.stroke(p)); }
  for (const [k, , cw, maj] of ROADS) { ctx.strokeStyle = rgb(maj ? PAL.shoulder : PAL.kerb); ctx.lineWidth = lw(cw, k === 'service' ? 1 : maj ? 2.6 : 1.9); each(L['road_' + k], view, p => ctx.stroke(p)); }
  for (const [k, w, , maj] of ROADS) { ctx.strokeStyle = mid ? pat(maj ? 'asphD' : 'asph', lod) : rgb(maj ? PAL.asphD : PAL.asph); ctx.lineWidth = lw(w, k === 'service' ? .7 : maj ? 1.6 : 1.1); each(L['road_' + k], view, p => ctx.stroke(p)); }
  if (s >= 1.2) { // faded edge lines + centre dashes on major roads
    ctx.strokeStyle = 'rgba(190,186,172,.38)';
    for (const [k, w, , maj] of ROADS) if (maj) { ctx.lineWidth = w - .6; each(L['road_' + k], view, p => ctx.stroke(p)); }
    for (const [k, w, , maj] of ROADS) if (maj) { ctx.strokeStyle = mid ? pat('asphD', lod) : rgb(PAL.asphD); ctx.lineWidth = w - 1.3; each(L['road_' + k], view, p => ctx.stroke(p)); }
  }
  if (D >= 1.1) { // darker polished wheel tracks in each lane (concentric bands, re-laid with the same world-anchored asphalt)
    for (const [k, w, , maj] of ROADS) {
      if (k === 'service') continue;
      const base = pat(maj ? 'asphD' : 'asph', lod), iw = maj && s >= 1.2 ? w - 1.3 : w, st = p => ctx.stroke(p);
      ctx.strokeStyle = 'rgba(14,14,13,.14)'; ctx.lineWidth = iw * .84; each(L['road_' + k], view, st);
      ctx.strokeStyle = base; ctx.lineWidth = iw * .64; each(L['road_' + k], view, st);
      ctx.strokeStyle = 'rgba(14,14,13,.11)'; ctx.lineWidth = iw * .36; each(L['road_' + k], view, st);
      ctx.strokeStyle = base; ctx.lineWidth = iw * .14; each(L['road_' + k], view, st);
    }
    ctx.lineCap = 'butt'; ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(22,22,20,.3)'; strokeK('pd'); ctx.strokeStyle = 'rgba(150,148,138,.14)'; strokeK('pg');
    ctx.lineCap = 'round';
    if (D >= 2) { ctx.fillStyle = 'rgba(28,28,26,.75)'; fillK('mh'); }
  }
  if (s >= 1.2) { ctx.strokeStyle = 'rgba(200,196,182,.48)'; ctx.lineWidth = lw(.15, .9); ctx.lineCap = 'butt'; strokeK('cd'); ctx.lineCap = 'round'; }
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
  for (let i = 0; i < ROOF.length; i++) for (let v = 0; v < RV.length; v++) { ctx.fillStyle = ROOFC[i][v]; fillK('r' + i + '_' + v); }
  mark('roofs');
  if (D >= 2) { // tile courses and sheet ribs, aligned to each roof plane
    ctx.globalAlpha = Math.min(1, (D - 2) / 1.2) * .85;
    for (const [pt, key, m] of [[TEX.courses, 'tq', .42 / 8], [TEX.ribs, 'rb', .6 / 8]]) {
      ctx.fillStyle = pt;
      for (let k = 0; k < NQ; k++) { const a = k / NQ * 2 * Math.PI - Math.PI, c = Math.cos(a) * m, sn = Math.sin(a) * m; pt.setTransform(new DOMMatrix([c, sn, -sn, c, 0, 0])); fillK(key + k); }
    }
    ctx.globalAlpha = 1;
  }
  if (fine) { ctx.fillStyle = pat('grime', lod); fillK('b'); }
  ctx.fillStyle = 'rgba(0,0,0,.3)'; fillK('fd');
  ctx.fillStyle = 'rgba(0,0,0,.14)'; fillK('fm');
  ctx.fillStyle = 'rgba(255,246,226,.09)'; fillK('fl');
  if (s >= 1.2) { ctx.strokeStyle = 'rgba(24,22,19,.45)'; ctx.lineWidth = lw(.25, .7); strokeK('rg'); }
  if (D >= 1.1) { // roof furniture: skylights, solar arrays, rooftop plant, chimneys
    ctx.fillStyle = '#252b34'; fillK('sky');
    if (D >= 2) { ctx.strokeStyle = 'rgba(196,192,182,.5)'; ctx.lineWidth = .12; strokeK('skyF'); }
    ctx.fillStyle = 'rgba(6,7,5,.3)'; fillK('hvS');
    ctx.fillStyle = '#1b212b'; fillK('pv0'); ctx.fillStyle = '#28323f'; fillK('pv1');
    if (D >= 2.2) { ctx.strokeStyle = 'rgba(140,152,170,.3)'; ctx.lineWidth = lw(.05, .35); strokeK('pvg'); }
    ctx.strokeStyle = 'rgba(178,182,188,.45)'; ctx.lineWidth = lw(.08, .45); strokeK('pvf');
    ctx.fillStyle = '#8e8b84'; fillK('hv0'); ctx.fillStyle = '#6c6b67'; fillK('hv1');
    ctx.fillStyle = 'rgba(6,7,5,.34)'; fillK('chS');
    ctx.fillStyle = '#7a5646'; fillK('chB0'); ctx.fillStyle = '#9a958b'; fillK('chB1');
    ctx.fillStyle = '#1c1a17'; fillK('chT');
  }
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

// ---------------------------------------------------------------- photographic development
// The painted map is flat and murky (luminance 2–98 % spans only ~40–120). Each rendered tile (and the overview
// bitmap) is "developed" once like an aerial photo: local contrast on luminance (clarity, ~6 px) plus a fine unsharp
// mask, then a filmic S-curve with soft toe and shoulder, cool shadows and slightly warm highlights. Hue and
// saturation ratios are kept (the luminance change is applied as a gain). G.terrainDev = false switches it off.
const DEV = { clarity: .32, sharp: .45, lo: 26, hi: 150, olo: 10, ohi: 208, c: 4.4, sat: .84 };
let DLUT = null; const DBUF = new Map();
function devLut() {
  const sg = u => 1 / (1 + Math.exp(-DEV.c * (u - .5))), s0 = sg(-.3), s1 = sg(1.3);
  DLUT = new Float32Array(1280);
  for (let i = 0; i < 1280; i++) { const u = (i / 4 - DEV.lo) / (DEV.hi - DEV.lo); DLUT[i] = DEV.olo + (DEV.ohi - DEV.olo) * (sg(u) - s0) / (s1 - s0); }
}
function boxBlur(src, w, h, r, tmp, out) { // separable box filter, edges clamped
  const k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = src[o] * (r + 1); for (let i = 1; i <= r; i++) s += src[o + Math.min(w - 1, i)];
    for (let x = 0; x < w; x++) { tmp[o + x] = s * k; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
  }
  for (let x = 0; x < w; x++) {
    let s = tmp[x] * (r + 1); for (let i = 1; i <= r; i++) s += tmp[Math.min(h - 1, i) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = s * k; s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; }
  }
}
function develop(d, w, h) { // RGBA pixels, in place
  if (!DLUT) devLut();
  const n = w * h;
  let B = DBUF.get(n); if (!B) { if (DBUF.size > 3) DBUF.clear(); B = [0, 1, 2, 3].map(() => new Float32Array(n)); DBUF.set(n, B); }
  const [Y, T, bL, bS] = B;
  for (let i = 0, j = 0; i < n; i++, j += 4) Y[i] = .299 * d[j] + .587 * d[j + 1] + .114 * d[j + 2];
  boxBlur(Y, w, h, 6, T, bL); boxBlur(Y, w, h, 1, T, bS);
  const cl = DEV.clarity, sh = DEV.sharp;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const y = Y[i], v = y + cl * (y - bL[i]) + sh * (y - bS[i]), o = DLUT[v <= 0 ? 0 : v >= 319.75 ? 1279 : (v * 4) | 0];
    const ws = o < 110 ? (1 - o / 110) * (1 - o / 110) : 0, wh = o > 120 ? ((o - 120) / 120) * ((o - 120) / 120) : 0;
    const g = y > 6 ? o / y : 1, a = y > 6 ? 0 : o - y, st = DEV.sat, so = o * (1 - st);
    d[j] = (d[j] * g + a) * st + so + 4 * wh - 3 * ws; d[j + 1] = (d[j + 1] * g + a) * st + so; d[j + 2] = (d[j + 2] * g + a) * st + so + 4 * ws - 3 * wh;
  }
}
// The same development on the GPU: the 2D canvas is uploaded as a texture, two separable box-blur passes write
// (wide, narrow) luminance into an offscreen target, a final pass applies clarity, sharpening and the curve, and the
// result is copied back with drawImage. No pixel readback, ~1 ms per tile instead of ~35. Null without WebGL.
let GLD;
function glDev() {
  if (GLD !== undefined) return GLD;
  GLD = null;
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false, depth: false });
    if (!gl) return null;
    // a software rasteriser runs these passes slower than the CPU path does
    const dbg = gl.getExtension('WEBGL_debug_renderer_info'), ren = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(ren)) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const vs = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';
    const head = 'precision highp float; uniform sampler2D t; uniform vec2 px;\n';
    const prog = fs => {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, head + fs)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p;
    };
    const blurH = prog(`void main() { vec2 uv = gl_FragCoord.xy * px; float L = 0., S = 0.;
      for (int i = -6; i <= 6; i++) { float l = dot(texture2D(t, uv + vec2(float(i) * px.x, 0.)).rgb, vec3(.299, .587, .114)); L += l; if (i >= -1 && i <= 1) S += l; }
      gl_FragColor = vec4(L / 13., S / 3., 0., 1.); }`);
    const blurV = prog(`void main() { vec2 uv = gl_FragCoord.xy * px; float L = 0., S = 0.;
      for (int i = -6; i <= 6; i++) { vec4 c = texture2D(t, uv + vec2(0., float(i) * px.y)); L += c.r; if (i >= -1 && i <= 1) S += c.g; }
      gl_FragColor = vec4(L / 13., S / 3., 0., 1.); }`);
    const fin = prog(`uniform sampler2D b; uniform float cl, sh, lo, hi, olo, ohi, k, s0, s1, sat;
      void main() { vec2 uv = vec2(gl_FragCoord.x * px.x, 1. - gl_FragCoord.y * px.y);
        vec4 c = texture2D(t, uv); vec2 bb = texture2D(b, uv).rg * 255.; vec3 rgb = c.rgb * 255.;
        float y = dot(rgb, vec3(.299, .587, .114)), v = y + cl * (y - bb.x) + sh * (y - bb.y);
        float o = olo + (ohi - olo) * (1. / (1. + exp(-k * ((v - lo) / (hi - lo) - .5))) - s0) / (s1 - s0);
        float ws = o < 110. ? (1. - o / 110.) * (1. - o / 110.) : 0., wh = o > 120. ? ((o - 120.) / 120.) * ((o - 120.) / 120.) : 0.;
        rgb = mix(vec3(o), y > 6. ? rgb * (o / y) : rgb + (o - y), sat);
        gl_FragColor = vec4(clamp((rgb + vec3(4. * wh - 3. * ws, 0., 4. * ws - 3. * wh)) / 255., 0., 1.), c.a); }`);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, v); return t; };
    const src = tex(), tA = tex(), tB = tex(), fA = gl.createFramebuffer(), fB = gl.createFramebuffer();
    const max = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    let cw = 0, ch = 0;
    const U = (p, n) => gl.getUniformLocation(p, n);
    const sg = u => 1 / (1 + Math.exp(-DEV.c * (u - .5)));
    GLD = (x, w, h) => {
      if (w > max || h > max || gl.isContextLost()) return false;
      if (w !== cw || h !== ch) {
        c.width = cw = w; c.height = ch = h;
        for (const [t, f] of [[tA, fA], [tB, fB]]) {
          gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        }
      }
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, x.canvas);
      for (const [p, from, to] of [[blurH, src, fA], [blurV, tA, fB]]) {
        gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to); gl.bindTexture(gl.TEXTURE_2D, from);
        gl.uniform1i(U(p, 't'), 0); gl.uniform2f(U(p, 'px'), 1 / w, 1 / h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.useProgram(fin); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, src); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tB); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(U(fin, 't'), 0); gl.uniform1i(U(fin, 'b'), 1); gl.uniform2f(U(fin, 'px'), 1 / w, 1 / h);
      for (const k of ['lo', 'hi', 'olo', 'ohi']) gl.uniform1f(U(fin, k), DEV[k]);
      gl.uniform1f(U(fin, 'cl'), DEV.clarity); gl.uniform1f(U(fin, 'sh'), DEV.sharp); gl.uniform1f(U(fin, 'k'), DEV.c);
      gl.uniform1f(U(fin, 's0'), sg(-.3)); gl.uniform1f(U(fin, 's1'), sg(1.3)); gl.uniform1f(U(fin, 'sat'), DEV.sat);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'copy'; x.drawImage(c, 0, 0); x.restore();
      return true;
    };
  } catch (e) { console.warn('terrain: WebGL development unavailable, using the CPU path', e); GLD = null; }
  return GLD;
}
function developCanvas(x, w, h) { // GPU if possible; else one readback, 512 px blocks with 8 px of untouched context, one upload
  if (G.terrainDev === false) return;
  const gd = G.terrainDevCPU ? null : glDev(); if (gd && gd(x, w, h)) return;
  if (w * h <= 1 << 20) { const id = x.getImageData(0, 0, w, h); develop(id.data, w, h); x.putImageData(id, 0, 0); return; }
  const src = x.getImageData(0, 0, w, h), out = new ImageData(new Uint8ClampedArray(src.data), w, h), S = src.data, O = out.data;
  for (let by = 0; by < h; by += 512) for (let bx = 0; bx < w; bx += 512) {
    const x0 = Math.max(0, bx - 8), y0 = Math.max(0, by - 8), x1 = Math.min(w, bx + 520), y1 = Math.min(h, by + 520), bw = x1 - x0, bh = y1 - y0;
    const blk = new Uint8ClampedArray(bw * bh * 4);
    for (let y = 0; y < bh; y++) blk.set(S.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1) * 4), y * bw * 4);
    develop(blk, bw, bh);
    const ix = bx - x0, iw = Math.min(512, w - bx);
    for (let y = by - y0, ye = Math.min(bh, y + 512); y < ye; y++) O.set(blk.subarray((y * bw + ix) * 4, (y * bw + ix + iw) * 4), ((y0 + y) * w + bx) * 4);
  }
  x.putImageData(out, 0, 0);
}

// ---------------------------------------------------------------- live path: cached world-aligned tiles
// Tiles are TS device px square, rendered at zoom levels quantised to 4 steps per octave (always >= the real
// zoom, then drawn slightly downscaled), with TP px of padding so bilinear filtering never sees tile edges.
const TS = 512, TP = 8, BUDGET = 2, tiles = new Map(), pool = []; // BUDGET: new tiles per call when a substitute exists
let tileDpr = 0, tick = 0;
const tkey = (q, ix, iy) => q + ':' + ix + ':' + iy;
function tileFor(q, ix, iy, dpr) {
  const k = tkey(q, ix, iy); let t = tiles.get(k);
  if (!t) {
    const Dq = 2 ** q, [c, x] = pool.pop() || canvas(TS + 2 * TP, TS + 2 * TP), TW = TS / Dq, pw = TP / Dq;
    x.setTransform(Dq, 0, 0, Dq, TP - ix * TS, TP - iy * TS);
    render(x, { x0: ix * TW - pw, y0: iy * TW - pw, x1: (ix + 1) * TW + pw, y1: (iy + 1) * TW + pw }, Dq / dpr, Dq);
    developCanvas(x, TS + 2 * TP, TS + 2 * TP);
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
  developCanvas(ctx, c.width, c.height);
  G.bitmap = c;
  const [m, mc] = canvas(440, Math.round(440 * H / W));
  mc.imageSmoothingEnabled = true; mc.imageSmoothingQuality = 'high'; mc.drawImage(c, 0, 0, m.width, m.height); G.miniBitmap = m;
  G.terrainStats.bitmapMs = +(performance.now() - t0).toFixed(1);
};
}
