'use strict';
{
const M = window.MAP;
const G = window.G = window.G || {};
const W = G.W = M.W, H = G.H = M.H;
const P = M.proj;
G.ll = (lat, lon) => [(lon - P.lon0) * P.kx, (P.lat1 - lat) * P.ky];

function dec(a) {
  const o = new Float32Array(a.length); let x = 0, y = 0;
  for (let i = 0; i < a.length; i += 2) { x += a[i]; y += a[i + 1]; o[i] = x; o[i + 1] = y; }
  return o;
}
G.dec = dec;

// ---------- chunked layers ----------
const CH = 1500, CX = Math.ceil(W / CH), CY = Math.ceil(H / CH);
function addPath(path, p, closed) {
  path.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]);
  if (closed) path.closePath();
}
function mkLayer(list, closed) {
  const chunks = [];
  for (let i = 0; i < CX * CY; i++) chunks.push({ p: new Path2D(), x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, n: 0 });
  const all = new Path2D(), feats = [];
  for (const a of list || []) {
    const p = dec(a); if (p.length < 4) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { const x = p[i], y = p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const cx = Math.max(0, Math.min(CX - 1, Math.floor((x0 + x1) / 2 / CH)));
    const cy = Math.max(0, Math.min(CY - 1, Math.floor((y0 + y1) / 2 / CH)));
    const c = chunks[cy * CX + cx];
    addPath(c.p, p, closed); addPath(all, p, closed);
    c.x0 = Math.min(c.x0, x0); c.y0 = Math.min(c.y0, y0); c.x1 = Math.max(c.x1, x1); c.y1 = Math.max(c.y1, y1); c.n++;
    feats.push(p);
  }
  return { chunks: chunks.filter(c => c.n), all, feats };
}

const LAND = [['farm', '#e6dfb6'], ['grass', '#d3dea4'], ['park', '#c3da98'], ['orchard', '#cbd99a'], ['forest', '#98b878'],
  ['cemetery', '#c6d0aa'], ['res', '#e4dccb'], ['ind', '#dad0d4'], ['construction', '#ecd79c'], ['pitch', '#b5d389']];
const ROADS = [ // cls, width, casing, fill, casing colour
  ['track', 3, 0, '#a58f64', null],
  ['service', 4.5, 6.5, '#fbfaf3', '#bdb6a0'],
  ['minor', 7, 10, '#ffffff', '#b0a991'],
  ['tertiary', 10, 13.5, '#ffffff', '#9f987f'],
  ['secondary', 11, 15, '#fbe6a2', '#a5925f'],
  ['primary', 13, 17.5, '#f6d473', '#9d8434'],
  ['motorway', 19, 25, '#ef9d58', '#8f5326']];
const L = G.layers = {};
for (const [k] of LAND) L['land_' + k] = mkLayer(M.land[k], true);
for (const [k] of ROADS) L['road_' + k] = mkLayer(M.roads[k], false);
L.water = mkLayer(M.water, true);
L.ww = mkLayer(M.waterways, false);
L.bld = mkLayer(M.bld, true);
L.railOther = mkLayer(M.railOther, false);
G.rail = dec(M.rail);
G.bounds = {};
for (const k in M.bounds) G.bounds[k] = M.bounds[k].map(dec);
L.bounds = { all: new Path2D() };
for (const k in G.bounds) for (const r of G.bounds[k]) addPath(L.bounds.all, r, true);

function each(layer, view, fn) {
  if (!view) return fn(layer.all);
  for (const c of layer.chunks) if (c.x1 >= view.x0 && c.x0 <= view.x1 && c.y1 >= view.y0 && c.y0 <= view.y1) fn(c.p);
}

// draw static map; ctx already has world->screen transform; s = px per metre
G.drawStatic = function (ctx, view, s, detail) {
  const lw = (w, minPx) => Math.max(w, minPx / s);
  ctx.fillStyle = '#e8e1bd';
  ctx.fillRect(view ? view.x0 : 0, view ? view.y0 : 0, view ? view.x1 - view.x0 : W, view ? view.y1 - view.y0 : H);
  for (const [k, col] of LAND) { ctx.fillStyle = col; each(L['land_' + k], view, p => ctx.fill(p)); }
  // construction hatch hint
  ctx.strokeStyle = '#c9ad62'; ctx.lineWidth = lw(1.5, .6); ctx.setLineDash([6, 6]);
  each(L.land_construction, view, p => ctx.stroke(p)); ctx.setLineDash([]);
  ctx.fillStyle = '#90c1de'; each(L.water, view, p => ctx.fill(p));
  ctx.strokeStyle = '#6ea6c9'; ctx.lineWidth = lw(1.5, .5); each(L.water, view, p => ctx.stroke(p));
  ctx.strokeStyle = '#86b9d8'; ctx.lineWidth = lw(7, 1); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  each(L.ww, view, p => ctx.stroke(p));
  // buildings
  if (detail) {
    ctx.fillStyle = '#c8b9a1'; each(L.bld, view, p => ctx.fill(p));
    if (s > .5) { ctx.strokeStyle = '#9a8a71'; ctx.lineWidth = 1 / s; each(L.bld, view, p => ctx.stroke(p)); }
  } else {
    ctx.fillStyle = '#cdbfa8'; each(L.bld, view, p => ctx.fill(p));
  }
  // roads: casings then fills
  for (const [k, w, cw, , cc] of ROADS) {
    if (!cc) continue; ctx.strokeStyle = cc; ctx.lineWidth = lw(cw, k === 'service' ? 0 : 1.6); each(L['road_' + k], view, p => ctx.stroke(p));
  }
  for (const [k, w, , fc] of ROADS) {
    ctx.strokeStyle = fc; ctx.lineWidth = lw(w, k === 'track' ? .7 : k === 'service' ? .6 : 1);
    if (k === 'track') ctx.setLineDash([8, 6]);
    each(L['road_' + k], view, p => ctx.stroke(p));
    ctx.setLineDash([]);
  }
  // railway
  ctx.strokeStyle = '#6d6a63'; ctx.lineWidth = lw(3, .8); each(L.railOther, view, p => ctx.stroke(p));
  const rp = G.railPath;
  ctx.strokeStyle = '#34322e'; ctx.lineWidth = lw(7, 2.4); ctx.stroke(rp);
  ctx.strokeStyle = '#f4f1e6'; ctx.lineWidth = lw(3, 1); ctx.setLineDash([14, 14]); ctx.stroke(rp); ctx.setLineDash([]);
  // municipal boundaries
  ctx.strokeStyle = 'rgba(92,64,110,.55)'; ctx.lineWidth = lw(9, 2); ctx.setLineDash([40, 22, 8, 22]);
  ctx.stroke(L.bounds.all); ctx.setLineDash([]);
};
G.railPath = new Path2D(); addPath(G.railPath, G.rail, false);

// prerendered bitmap for zoomed-out views
G.BS = 0.3;
G.buildBitmap = function () {
  const c = document.createElement('canvas');
  c.width = Math.ceil(W * G.BS); c.height = Math.ceil(H * G.BS);
  const ctx = c.getContext('2d');
  ctx.setTransform(G.BS, 0, 0, G.BS, 0, 0);
  G.drawStatic(ctx, null, G.BS, false);
  G.bitmap = c;
  // small one for minimap
  const m = document.createElement('canvas'); m.width = 440; m.height = Math.round(440 * H / W);
  m.getContext('2d').drawImage(c, 0, 0, m.width, m.height); G.miniBitmap = m;
};

// ---------- point in polygon / village ----------
function pip(p, x, y) {
  let ins = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}
G.village = function (x, y) {
  for (const k in G.bounds) for (const r of G.bounds[k]) if (pip(r, x, y)) return k === 'rov' ? 'R' : 'M';
  return null;
};

// ---------- terrain grid ----------
const CELL = G.CELL = 25, GW = G.GW = Math.ceil(W / CELL), GH = G.GH = Math.ceil(H / CELL), N = GW * GH;
// terrain classes: 0 field, 1 slow (forest/buildings), 2 track, 3 minor road, 4 major road, 5 water, 6 map border, 7 barricade
const tc = G.tc = new Uint8Array(N);
// index 6 = map border (impassable for everyone, incl. amphibious units)
G.PROF = {
  foot: [0.85, 0.6, 1.0, 1.15, 1.15, 0, 0, 0],
  scoot: [0.45, 0.35, 0.8, 1.35, 1.45, 0, 0, 0],
  horse: [1.0, 0.55, 1.05, 1.0, 0.95, 0, 0, 0],
  wheel: [0.8, 0.4, 1.0, 1.25, 1.35, 0, 0, 0],
  truck: [0.45, 0.3, 0.9, 1.4, 1.6, 0, 0, 0],
  crawl: [0.85, 0.6, 0.9, 1.0, 1.0, 0, 0, 0],
  amph: [0.85, 0.6, 1.0, 1.1, 1.1, 0.8, 0, 0]
};
// index 7 = barricade (dynamic, see G.block / G.rebuildBlocks)
function mask(draw) {
  const c = document.createElement('canvas'); c.width = GW; c.height = GH;
  const x = c.getContext('2d'); x.setTransform(1 / CELL, 0, 0, 1 / CELL, 0, 0);
  x.fillStyle = '#fff'; x.strokeStyle = '#fff'; x.lineCap = 'round'; x.lineJoin = 'round';
  draw(x);
  const d = x.getImageData(0, 0, GW, GH).data, o = new Uint8Array(N);
  for (let i = 0; i < N; i++) o[i] = d[i * 4 + 3];
  return o;
}
G.buildGrid = function () {
  const fillL = (x, l) => { for (const c of l.chunks) x.fill(c.p); };
  const strokeL = (x, l, w) => { x.lineWidth = w; for (const c of l.chunks) x.stroke(c.p); };
  const forest = mask(x => fillL(x, L.land_forest));
  const bld = mask(x => fillL(x, L.bld));
  const water = mask(x => { fillL(x, L.water); strokeL(x, L.ww, 12); });
  const track = mask(x => strokeL(x, L.road_track, CELL));
  const minor = mask(x => { strokeL(x, L.road_minor, CELL); strokeL(x, L.road_service, CELL * .8); });
  const major = mask(x => { for (const k of ['tertiary', 'secondary', 'primary', 'motorway']) strokeL(x, L['road_' + k], CELL * 1.1); });
  for (let i = 0; i < N; i++) {
    let t = 0;
    if (forest[i] > 128 || bld[i] > 110) t = 1;
    if (water[i] > 110) t = 5;
    if (track[i] > 70) t = 2;
    if (minor[i] > 70) t = 3;
    if (major[i] > 70) t = 4;
    tc[i] = t;
  }
  // map border is impassable
  for (let x = 0; x < GW; x++) { tc[x] = 6; tc[(GH - 1) * GW + x] = 6; }
  for (let y = 0; y < GH; y++) { tc[y * GW] = 6; tc[y * GW + GW - 1] = 6; }
  G.tc0 = tc.slice(); // pristine terrain; barricades are layered on top
};
// mark every cell overlapping the circle (x, y, r) as barricade (class 7)
G.block = function (x, y, r) {
  const x0 = Math.max(0, Math.floor((x - r) / CELL)), x1 = Math.min(GW - 1, Math.floor((x + r) / CELL));
  const y0 = Math.max(0, Math.floor((y - r) / CELL)), y1 = Math.min(GH - 1, Math.floor((y + r) / CELL));
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
    const nx = Math.max(cx * CELL, Math.min(x, (cx + 1) * CELL)), ny = Math.max(cy * CELL, Math.min(y, (cy + 1) * CELL));
    const i = cy * GW + cx;
    if ((nx - x) ** 2 + (ny - y) ** 2 < r * r && tc[i] !== 6) tc[i] = 7;
  }
};
// restore pristine terrain and re-apply all completed barricades of the current game
G.rebuildBlocks = function () {
  if (!G.tc0) return;
  tc.set(G.tc0);
  const S = G.S; if (!S || !S.buildings) return;
  for (const b of S.buildings) { const B = G.BT && G.BT[b.type]; if (b.done && B && B.block) G.block(b.x, b.y, B.block); }
};
const cellOf = (x, y) => Math.max(0, Math.min(GH - 1, Math.floor(y / CELL))) * GW + Math.max(0, Math.min(GW - 1, Math.floor(x / CELL)));
G.cellOf = cellOf;
G.terrain = (x, y) => tc[cellOf(x, y)];
G.speedAt = (x, y, prof) => G.PROF[prof][tc[cellOf(x, y)]];

function nearestPassable(c, T) {
  if (T[tc[c]] > 0) return c;
  const cx = c % GW, cy = (c / GW) | 0;
  for (let r = 1; r < 40; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy; if (x < 1 || y < 1 || x >= GW - 1 || y >= GH - 1) continue;
      const i = y * GW + x; if (T[tc[i]] > 0) return i;
    }
  }
  return c;
}
G.nearestPassablePt = function (x, y, prof) {
  const c = nearestPassable(cellOf(x, y), G.PROF[prof]);
  if (c === cellOf(x, y)) return [x, y];
  return [(c % GW + .5) * CELL, (((c / GW) | 0) + .5) * CELL];
};

// Dijkstra from goal; extracts paths for all starts
const dist = new Float32Array(N), nxt = new Int32Array(N), seen = new Uint32Array(N), closed = new Uint32Array(N);
let gen = 1, hk = new Float32Array(1 << 16), hv = new Int32Array(1 << 16), hn = 0;
function hpush(k, v) {
  if (hn >= hk.length) { const k2 = new Float32Array(hk.length * 2); k2.set(hk); hk = k2; const v2 = new Int32Array(hv.length * 2); v2.set(hv); hv = v2; }
  let i = hn++;
  while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; }
  hk[i] = k; hv[i] = v;
}
function hpop() {
  const v = hv[0], k = hk[--hn], vv = hv[hn]; let i = 0;
  while (true) {
    let l = 2 * i + 1; if (l >= hn) break; const r = l + 1; if (r < hn && hk[r] < hk[l]) l = r;
    if (hk[l] >= k) break; hk[i] = hk[l]; hv[i] = hv[l]; i = l;
  }
  hk[i] = k; hv[i] = vv; return v;
}
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
G.paths = function (starts, gx, gy, prof) {
  const T = G.PROF[prof];
  gen++; hn = 0;
  const g = nearestPassable(cellOf(gx, gy), T);
  const goalOk = g === cellOf(gx, gy);
  const sc = starts.map(([x, y]) => nearestPassable(cellOf(x, y), T));
  const want = new Set(sc); want.delete(g);
  dist[g] = 0; seen[g] = gen; nxt[g] = -1; hpush(0, g);
  while (hn && want.size) {
    const c = hpop();
    if (closed[c] === gen) continue; closed[c] = gen; want.delete(c);
    const cx = c % GW, cy = (c / GW) | 0, cc = 1 / T[tc[c]], d0 = dist[c];
    for (let k = 0; k < 8; k++) {
      const x = cx + DX[k], y = cy + DY[k];
      if (x < 0 || y < 0 || x >= GW || y >= GH) continue;
      const n = y * GW + x, tn = T[tc[n]]; if (!(tn > 0)) continue;
      if (k >= 4 && (!(T[tc[cy * GW + x]] > 0) || !(T[tc[y * GW + cx]] > 0))) continue;
      const nd = d0 + (k >= 4 ? 1.4142 : 1) * (cc + 1 / tn) * .5;
      if (seen[n] !== gen || nd < dist[n]) { seen[n] = gen; dist[n] = nd; nxt[n] = c; hpush(nd, n); }
    }
  }
  return starts.map(([x, y], i) => {
    let c = sc[i];
    if (seen[c] !== gen) return null;
    const cells = [c]; let guard = 0;
    while (c !== g && guard++ < N) { c = nxt[c]; if (c < 0) break; cells.push(c); }
    const pts = smooth(cells, T);
    const out = [x, y];
    for (let k = 1; k < pts.length; k++) out.push((pts[k] % GW + .5) * CELL, (((pts[k] / GW) | 0) + .5) * CELL);
    if (goalOk) { out.length -= 2; out.push(gx, gy); }
    if (out.length === 2) out.push(goalOk ? gx : out[0], goalOk ? gy : out[1]);
    return out;
  });
};
function los(a, b, minT, T) {
  const ax = a % GW, ay = (a / GW) | 0, bx = b % GW, by = (b / GW) | 0;
  const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2;
  for (let i = 1; i < n; i++) {
    const x = Math.round(ax + (bx - ax) * i / n), y = Math.round(ay + (by - ay) * i / n);
    const t = T[tc[y * GW + x]]; if (!(t > 0) || t < minT * .93) return false;
  }
  return true;
}
function smooth(cells, T) {
  if (cells.length < 3) return cells;
  const out = [cells[0]]; let i = 0; const last = cells.length - 1;
  while (i < last) {
    const jmax = Math.min(last, i + 40);
    let minT = T[tc[cells[i]]]; const mins = [];
    for (let j = i + 1; j <= jmax; j++) { minT = Math.min(minT, T[tc[cells[j]]]); mins[j] = minT; }
    let j = jmax;
    while (j > i + 1 && !los(cells[i], cells[j], mins[j], T)) j--;
    out.push(cells[j]); i = j;
  }
  return out;
}

// railway geometry helpers
{
  const r = G.rail, n = r.length / 2, cum = new Float32Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(r[2 * i] - r[2 * i - 2], r[2 * i + 1] - r[2 * i - 1]);
  G.railLen = cum[n - 1];
  G.railAt = function (s) {
    s = Math.max(0, Math.min(G.railLen, s));
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const t = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    const x0 = r[2 * lo], y0 = r[2 * lo + 1], x1 = r[2 * hi], y1 = r[2 * hi + 1];
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, Math.atan2(y1 - y0, x1 - x0)];
  };
  G.railProject = function (x, y) {
    let best = 1e18, bs = 0;
    for (let i = 0; i < n - 1; i++) {
      const ax = r[2 * i], ay = r[2 * i + 1], bx = r[2 * i + 2], by = r[2 * i + 3];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
      let t = ((x - ax) * dx + (y - ay) * dy) / L2; t = Math.max(0, Math.min(1, t));
      const px = ax + dx * t, py = ay + dy * t, d = (x - px) ** 2 + (y - py) ** 2;
      if (d < best) { best = d; bs = cum[i] + t * Math.sqrt(L2); }
    }
    return [bs, Math.sqrt(best)];
  };
}
}
