'use strict';
// post.js — lighting, atmosphere and post-processing.
//   G.Post.world(ctx, env): under buildings/units. Darkness by time of day (+ dusk/dawn warmth), fog banks,
//     cloud shadows, lens vignette, and every light source — street lamps, lit windows, headlights, emergency
//     strobes, the train, crossing lights, fires/explosions/muzzle flashes (env.lights) — as soft, irregular pools.
//   G.Post.final(ctx, env): faint photographic bloom, snow/sleet, film grain, cine letterbox.
// Cost model: the only full-screen scaled draw per frame is one composite of a reduced-resolution light buffer.
//   atmo  (~1/10 res): darkness fill + fog + cloud shadows + vignette (all low-frequency) — tiny pattern fills
//   lm    (1/2 res)  : atmo upscaled + film grain, then lights: 'destination-out' cuts holes in the darkness,
//                      'lighter' adds a warm glaze; composited once with source-over (grain stays under the counters).
//   Street lamps and lit windows (static) are baked once: a world texture for zoomed-out views and lazily baked,
//   LRU-cached 480 m tiles close up, so a frame draws ~10 tile images instead of ~1000 sprites.
// Light shapes are pre-rendered once (noise-warped radial falloff, beams, window fans): never a hard disc or ring.
{
const G = window.G = window.G || {};
const TAU = Math.PI * 2, PAD = 24;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;
const mkC = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const mkRng = sd => { let r = sd >>> 0; return () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296); };
const hsh = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const vnoise = t => { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return lerp(hsh(i, 7.3), hsh(i + 1, 7.3), u); };

// tuning / debug switches (G.Post.cfg); force: {snow, sleet, fog, cloud} overrides the weather schedule
const cfg = { lights: true, atmo: true, bloom: true, weather: true, grain: true, vignette: true, letterbox: true, force: null };
const stats = { world: 0, final: 0, lamps: 0, wins: 0, drawn: 0, flakes: 0, path: '' };

// ---------------------------------------------------------------- palette (warm sodium world, few cold sources)
const C = {
  sodium: [255, 142, 50], warmLed: [255, 200, 150], win: [255, 168, 92], tv: [168, 186, 255], hall: [255, 206, 150],
  head: [255, 236, 200], tail: [255, 36, 24], red: [255, 30, 22], blue: [40, 96, 255], fire: [255, 130, 42], work: [240, 232, 214]
};

// ---------------------------------------------------------------- sprites
// fire / flash falloff: bright core + long tail, exactly 0 at the rim (no edge)
const pFire = x => { const x2 = x * x, w = 1 - x2; return (0.5 * Math.exp(-x2 / 0.08) + 0.5 * Math.exp(-x2 / 0.3)) * w * w; };
// lamp falloff: broad gaussian, no hot centre, no plateau
const pLamp = x => { const x2 = x * x, w = 1 - x2; return Math.exp(-x2 / 0.16) * w * w; };
// soft light whose radius wobbles with angle (low harmonics + radial twist) so pools never read as circles
function lightSprite(N, irr, sd, prof) {
  const c = mkC(N, N), x = c.getContext('2d'), img = x.createImageData(N, N), d = img.data, rr = mkRng(sd);
  const H = []; let norm = 0;
  for (let k = 1; k <= 5; k++) { const amp = (rr() * .7 + .3) / k; H.push([k, rr() * TAU, amp, (rr() - .5) * 3]); norm += amp; }
  const c0 = (N - 1) / 2, hr = N / 2;
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    const dx = (px - c0) / hr, dy = (py - c0) / hr, rad = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx);
    let m = 0; for (const [k, ph, amp, tw] of H) m += Math.sin(a * k + ph + rad * tw) * amp;
    const R = 1 - irr * (.5 + .5 * m / norm), xx = rad / R;
    const i = (py * N + px) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = xx >= 1 ? 0 : Math.round(255 * prof(xx));
  }
  x.putImageData(img, 0, 0); return c;
}
// beam pointing +x from the middle of the left edge; canvas is N × N/2 → draw at (0, -L/4·wide, L, L/2·wide)
function beamSprite(N, half, fall, sd) {
  const Hh = N >> 1, c = mkC(N, Hh), x = c.getContext('2d'), img = x.createImageData(N, Hh), d = img.data, rr = mkRng(sd);
  const ph1 = rr() * TAU, ph2 = rr() * TAU;
  for (let py = 0; py < Hh; py++) for (let px = 0; px < N; px++) {
    const u = px / (N - 1), v = (py - (Hh - 1) / 2) / (N - 1), dist = Math.sqrt(u * u + v * v), th = Math.atan2(v, u + .02);
    let a = 0;
    if (dist < 1) {
      const wob = 1 + .14 * Math.sin(dist * 9 + ph1) + .1 * Math.sin(th * 7 + ph2);
      a = Math.exp(-(th * th) / (half * half * wob)) * Math.pow(1 - dist, fall) * sstep(0, .08, dist) * (1 - Math.pow(Math.abs(v) * 2, 4));
    }
    const i = (py * N + px) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(255 * clamp(a, 0, 1));
  }
  x.putImageData(img, 0, 0); return c;
}
const tintCache = new Map();
function tint(base, col, id) {
  const key = id * 1e6 + ((col[0] >> 3) << 10 | (col[1] >> 3) << 5 | (col[2] >> 3));
  let t = tintCache.get(key);
  if (!t) {
    if (tintCache.size > 240) tintCache.clear();
    t = mkC(base.width, base.height); const x = t.getContext('2d');
    x.drawImage(base, 0, 0); x.globalCompositeOperation = 'source-in';
    x.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${col[2] | 0})`; x.fillRect(0, 0, t.width, t.height);
    tintCache.set(key, t);
  }
  return t;
}
// tileable fbm value noise
function fbm(N, base, oct, gain, sd) {
  const out = new Float32Array(N * N), rr = mkRng(sd); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const g = base << o, lat = new Float32Array(g * g);
    for (let i = 0; i < lat.length; i++) lat[i] = rr();
    for (let py = 0; py < N; py++) {
      const fy = py / N * g, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = iy % g, y1 = (iy + 1) % g;
      for (let px = 0; px < N; px++) {
        const fx = px / N * g, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % g, x1 = (ix + 1) % g;
        const a = lat[y0 * g + x0], b = lat[y0 * g + x1], c = lat[y1 * g + x0], e = lat[y1 * g + x1];
        out[py * N + px] += amp * ((a + (b - a) * sx) * (1 - sy) + (c + (e - c) * sx) * sy);
      }
    }
    tot += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
// noise texture with a mip chain (256 → 16) so world-scaled pattern fills never alias when zoomed out
function noiseMips(field, N, lo, hi, col) {
  const c = mkC(N, N), x = c.getContext('2d'), img = x.createImageData(N, N), d = img.data;
  for (let i = 0; i < N * N; i++) { d[i * 4] = col[0]; d[i * 4 + 1] = col[1]; d[i * 4 + 2] = col[2]; d[i * 4 + 3] = Math.round(255 * sstep(lo, hi, field[i])); }
  x.putImageData(img, 0, 0);
  const mips = [c];
  for (let n = N >> 1; n >= 16; n >>= 1) {
    const m = mkC(n, n), mx = m.getContext('2d'); mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = 'high';
    mx.drawImage(mips[mips.length - 1], 0, 0, n, n); mips.push(m);
  }
  return mips;
}

let SP = null;
function sprites() {
  if (SP) return SP;
  const fire = [], lamp = [];
  for (let k = 0; k < 5; k++) fire.push(lightSprite(64, .34, 101 + k * 17, pFire));
  for (let k = 0; k < 4; k++) lamp.push(lightSprite(64, .3, 503 + k * 29, pLamp));
  const round = lightSprite(48, .06, 7, pFire), tiny = lightSprite(16, .1, 9, pLamp);
  const head = beamSprite(128, .30, 1.5, 33), long = beamSprite(128, .15, 1.1, 34), fan = beamSprite(64, .95, 1.9, 35);
  const N = 256, fogF = fbm(N, 3, 5, .55, 4242), cloF = fbm(N, 2, 5, .6, 9191);
  const fogD = noiseMips(fogF, N, .36, .82, [196, 200, 207]), fogN = noiseMips(fogF, N, .36, .82, [38, 46, 64]);
  const cloK = noiseMips(cloF, N, .46, .8, [0, 0, 0]);
  const grain = [];
  for (let k = 0; k < 4; k++) {
    const g = mkC(128, 128), x = g.getContext('2d'), img = x.createImageData(128, 128), d = img.data, rr = mkRng(77 + k * 1000);
    for (let i = 0; i < 128 * 128; i++) {
      const v = (rr() + rr() + rr() - 1.5) / 1.5, w = v > 0 ? 255 : 0;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = w; d[i * 4 + 3] = Math.round(Math.min(1, Math.abs(v) * 1.25) * 255);
    }
    x.putImageData(img, 0, 0); grain.push(g);
  }
  const vig = mkC(64, 64); {
    const x = vig.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 45.3);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.5, 'rgba(0,0,0,0)'); g.addColorStop(.72, 'rgba(0,0,0,.25)');
    g.addColorStop(.9, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,.85)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  SP = { fire, lamp, round, tiny, head, long, fan, fogD, fogN, cloK, grain, vig };
  return SP;
}

// ---------------------------------------------------------------- static light sources (computed once)
let PRE = null;
function prep() {
  if (PRE) return PRE;
  const t0 = performance.now(), L = G.layers || {}, W = G.W, H = G.H, rnd = mkRng(20261201);
  const CELL = 40, gw = Math.ceil(W / CELL), gh = Math.ceil(H / CELL), cnt = new Uint16Array(gw * gh);
  // lit windows: a fan of light falls from one wall of ~22 % of houses onto the yard
  const wins = [];
  for (const p of (L.bld && L.bld.feats) || []) {
    let n = p.length >> 1; if (n < 3) continue;
    if (p[0] === p[2 * n - 2] && p[1] === p[2 * n - 1]) n--;
    let cx = 0, cy = 0, A = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; A += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]; cx += p[2 * i]; cy += p[2 * i + 1]; }
    cx /= n; cy /= n; const area = Math.abs(A) / 2;
    const gx = (cx / CELL) | 0, gy = (cy / CELL) | 0; if (gx >= 0 && gy >= 0 && gx < gw && gy < gh) cnt[gy * gw + gx]++;
    if (area < 45 || rnd() > (area > 1500 ? .1 : .22)) continue;
    let bi = -1, bl = 0;
    for (let k = 0; k < 3; k++) { const i = (rnd() * n) | 0, j = (i + 1) % n, l = Math.hypot(p[2 * j] - p[2 * i], p[2 * j + 1] - p[2 * i + 1]); if (l > bl) { bl = l; bi = i; } }
    if (bl < 3) continue;
    const i = bi, j = (i + 1) % n, x0 = p[2 * i], y0 = p[2 * i + 1], x1 = p[2 * j], y1 = p[2 * j + 1];
    const t = .25 + rnd() * .5, mx = x0 + (x1 - x0) * t, my = y0 + (y1 - y0) * t;
    let nx = (y1 - y0) / bl, ny = -(x1 - x0) / bl; if ((cx - mx) * nx + (cy - my) * ny > 0) { nx = -nx; ny = -ny; }
    const big = area > 1500;
    // x, y, length m, intensity, kind (0 warm, 1 tv, 2 hall), sleep rank, on-threshold, phase, angle
    wins.push(mx - nx * .5, my - ny * .5, big ? 18 + rnd() * 8 : clamp(Math.sqrt(area) * 1.1, 10, 18), .55 + rnd() * .45,
      big ? 2 : rnd() < .1 ? 1 : 0, rnd(), .2 + rnd() * .5, rnd() * 1000, Math.atan2(ny, nx) + (rnd() - .5) * .3);
  }
  // street lamps: sparse, at the kerb of built-up streets; some dead, a few flickering
  const lamps = [], seen = new Set();
  const builtUp = (x, y) => {
    const gx = (x / CELL) | 0, gy = (y / CELL) | 0; let nb = 0;
    for (let yy = gy - 1; yy <= gy + 1; yy++) for (let xx = gx - 1; xx <= gx + 1; xx++) if (xx >= 0 && yy >= 0 && xx < gw && yy < gh) nb += cnt[yy * gw + xx];
    return nb;
  };
  for (const [k, sp, need] of [['road_primary', 58, 5], ['road_secondary', 56, 4], ['road_tertiary', 54, 4], ['road_minor', 52, 4]]) {
    const fe = L[k] && L[k].feats; if (!fe) continue;
    for (let f = 0; f < fe.length; f++) {
      const p = fe[f], side = (f & 1) ? 1 : -1; let carry = sp * rnd();
      for (let i = 0; i + 3 < p.length; i += 2) {
        const x0 = p[i], y0 = p[i + 1], dx = p[i + 2] - x0, dy = p[i + 3] - y0, l = Math.hypot(dx, dy);
        if (l < 1e-3) continue;
        const ux = dx / l, uy = dy / l; let d = carry;
        for (; d < l; d += sp) {
          const off = (k === 'road_minor' ? 4.5 : 6.5) * side, x = x0 + ux * d - uy * off, y = y0 + uy * d + ux * off;
          if (x < 0 || y < 0 || x > W || y > H || builtUp(x, y) < need) continue;
          const key = ((x / 30) | 0) * 8192 + ((y / 30) | 0); if (seen.has(key)) continue; seen.add(key);
          if (rnd() < .12) continue; // dead lamps: irregular dark gaps
          // x, y, radius m, intensity, warm-LED, flicker, on-threshold, variant, rotation
          lamps.push(x, y, 26 + rnd() * 10, .6 + rnd() * .4, rnd() < .1 ? 1 : 0, rnd() < .02 ? 1 : 0, .14 + rnd() * .16, (rnd() * 4) | 0, rnd() * TAU);
        }
        carry = d - l;
      }
    }
  }
  const xings = [];
  try { for (const [x, y] of (window.MAP && MAP.xings) || []) { const [s, d] = G.railProject(x, y); if (d < 40) xings.push([x, y, G.railAt(s)[2]]); } } catch (_) { }
  // bucket static lights into world tiles (index·2 + kind: 0 lamp, 1 window) — baked lazily, see tileTex()
  const gtw = Math.ceil(W / TL), gth = Math.ceil(H / TL), buckets = new Array(gtw * gth);
  const put = (x, y, r, v) => {
    const a0 = Math.max(0, Math.floor((x - r) / TL)), a1 = Math.min(gtw - 1, Math.floor((x + r) / TL));
    const b0 = Math.max(0, Math.floor((y - r) / TL)), b1 = Math.min(gth - 1, Math.floor((y + r) / TL));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) (buckets[b * gtw + a] || (buckets[b * gtw + a] = [])).push(v);
  };
  for (let i = 0; i < lamps.length; i += 9) if (!lamps[i + 5]) put(lamps[i], lamps[i + 1], lamps[i + 2], (i / 9) * 2);
  for (let i = 0; i < wins.length; i += 9) if (wins[i + 5] < .6) put(wins[i], wins[i + 1], wins[i + 2], (i / 9) * 2 + 1);
  PRE = { lamps: new Float32Array(lamps), wins: new Float32Array(wins), xings, city: null, gtw, gth, buckets };
  stats.lamps = lamps.length / 9; stats.wins = wins.length / 9; stats.prep = +(performance.now() - t0).toFixed(1);
  return PRE;
}
// zoomed out: lamps + windows baked once into a soft world-space light texture (8 m per texel)
const CT = 1 / 8;
function cityTex() {
  if (PRE.city) return PRE.city;
  const sp = sprites(), c = mkC(G.W * CT, G.H * CT), x = c.getContext('2d');
  x.globalCompositeOperation = 'lighter';
  const sod = tint(sp.tiny, C.sodium, 90), led = tint(sp.tiny, C.warmLed, 90), win = tint(sp.tiny, C.win, 90);
  const Lm = PRE.lamps, Wn = PRE.wins;
  for (let i = 0; i < Lm.length; i += 9) {
    const r = Lm[i + 2] * 1.1 * CT; x.globalAlpha = Lm[i + 3] * .75;
    x.drawImage(Lm[i + 4] ? led : sod, Lm[i] * CT - r, Lm[i + 1] * CT - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < Wn.length; i += 9) {
    const r = Wn[i + 2] * .8 * CT; x.globalAlpha = Wn[i + 3] * .4;
    x.drawImage(win, Wn[i] * CT - r, Wn[i + 1] * CT - r, 2 * r, 2 * r);
  }
  const mips = [c];
  for (let k = 1; k <= 3; k++) {
    const p = mips[k - 1], m = mkC(p.width / 2, p.height / 2), mx = m.getContext('2d');
    mx.imageSmoothingEnabled = true; mx.imageSmoothingQuality = 'high'; mx.drawImage(p, 0, 0, m.width, m.height); mips.push(m);
  }
  return (PRE.city = mips);
}

// close up: the same lights baked per 480 m tile at 2.5 m/texel, LRU-cached (a frame draws ~10 tile images, not 1000 sprites)
const TL = 480, TT = 1 / 2.5, TPX = Math.ceil(TL * TT), TMAX = 56;
const tiles = new Map(); let bakesLeft = 0;
function tileTex(ti) {
  let c = tiles.get(ti);
  if (c) { tiles.delete(ti); tiles.set(ti, c); return c; }
  if (bakesLeft <= 0) return null;
  bakesLeft--;
  const sp = sprites(), Lm = PRE.lamps, Wn = PRE.wins, ox = (ti % PRE.gtw) * TL, oy = Math.floor(ti / PRE.gtw) * TL;
  c = tiles.size >= TMAX ? tiles.get(tiles.keys().next().value) : null;
  if (c) tiles.delete(tiles.keys().next().value); else c = mkC(TPX, TPX);
  const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, TPX, TPX);
  x.globalCompositeOperation = 'lighter';
  const base = () => x.setTransform(TT, 0, 0, TT, -ox * TT, -oy * TT); base();
  const fw = tint(sp.fan, C.win, 30), ft = tint(sp.fan, C.tv, 31), fh = tint(sp.fan, C.hall, 32);
  for (const v of PRE.buckets[ti]) {
    const i = (v >> 1) * 9;
    if (v & 1) {
      const L = Wn[i + 2], k = Wn[i + 4], wv = 1.7 * L / 4;
      x.globalAlpha = Wn[i + 3] * (k === 1 ? .6 : .95);
      x.translate(Wn[i], Wn[i + 1]); x.rotate(Wn[i + 8]); x.drawImage(k === 1 ? ft : k === 2 ? fh : fw, 0, -wv, L, 2 * wv); base();
    } else {
      const r = Lm[i + 2], vv = Lm[i + 7];
      x.globalAlpha = Lm[i + 3];
      x.translate(Lm[i], Lm[i + 1]); x.rotate(Lm[i + 8]); x.drawImage(tint(sp.lamp[vv], Lm[i + 4] ? C.warmLed : C.sodium, 20 + vv), -r, -r, 2 * r, 2 * r); base();
    }
  }
  tiles.set(ti, c);
  return c;
}

// ---------------------------------------------------------------- time of day, weather
// darkness veil rgba: day ≈ nothing (overcast daylight), dusk warm, blue hour, deep navy-black night
const DK = { day: [70, 78, 92, .025], gold: [255, 168, 104, .09], blue: [26, 32, 60, .41], night: [7, 10, 21, .61] }; // tuned for the developed (brighter, contrastier) terrain
function veil(h, nf) {
  const g = (Math.max(0, 1 - Math.abs(h - 15.75) / .95) + Math.max(0, 1 - Math.abs(h - 7.75) / .85)) * (1 - sstep(.1, .5, nf));
  const o = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    let v = lerp(DK.day[k], DK.gold[k], g);
    v = nf < .5 ? lerp(v, DK.blue[k], sstep(0, .5, nf)) : lerp(DK.blue[k], DK.night[k], sstep(.5, 1, nf));
    o[k] = v;
  }
  o.gold = g; return o;
}
const WXS = { snow: 0, sleet: 0, fog: 0, cloud: 0 };
function weather(env) {
  const S = env.S, h = env.hour, nf = env.night, gh = ((S && S.day) || 1) * 24 + h;
  const n1 = vnoise(gh / 7 + 3.3), n2 = vnoise(gh / 11 + 17.1), n3 = vnoise(gh / 9 + 41.7), n4 = vnoise(gh / 6 + 77.7);
  const morning = Math.max(0, 1 - Math.abs(h - 7.4) / 2.6);
  WXS.snow = sstep(.28, .82, n1);
  WXS.sleet = sstep(.6, .8, n2);
  WXS.fog = clamp(.1 + Math.max(morning, nf * .75) * (.3 + .8 * n3), 0, 1);
  WXS.cloud = (1 - nf) * clamp(.15 + .85 * n4, 0, 1);
  const f = cfg.force; if (f) for (const k in f) if (k in WXS) WXS[k] = f[k];
  return WXS;
}

// ---------------------------------------------------------------- buffers
const QA = .1; // atmo buffer scale (CSS px → atmo px)
const B = { at: null, ax: null, lm: null, lx: null, w: 0, h: 0, aw: 0, ah: 0, q: .5, pat: new Map() };
function buffers(vw, vh) {
  const q = vw * vh > 2.4e6 ? .36 : .42;
  const w = Math.ceil((vw + 2 * PAD) * q), h = Math.ceil((vh + 2 * PAD) * q);
  const aw = Math.ceil((vw + 2 * PAD) * QA) + 2, ah = Math.ceil((vh + 2 * PAD) * QA) + 2;
  if (!B.lm) { B.lm = mkC(w, h); B.at = mkC(aw, ah); B.lx = B.lm.getContext('2d'); B.ax = B.at.getContext('2d'); B.w = -1; }
  if (B.w !== w || B.h !== h || B.q !== q) { B.lm.width = w; B.lm.height = h; B.w = w; B.h = h; B.q = q; B.pat.clear(); }
  if (B.aw !== aw || B.ah !== ah) { B.at.width = aw; B.at.height = ah; B.aw = aw; B.ah = ah; B.pat.clear(); }
}
function pat(ctx, img) { let p = B.pat.get(img); if (!p) { p = ctx.createPattern(img, 'repeat'); B.pat.set(img, p); } return p; }
// world-anchored, wind-drifting noise over the whole atmo buffer (tile = tw metres); picks a mip level ≈ 1 texel/px
function noiseFill(c, mips, env, tw, dx, dy, alpha) {
  if (alpha <= .004) return;
  const s = env.s, cam = env.cam, tp = tw * s, tpa = tp * QA;
  let m = 0; while (m < mips.length - 1 && mips[m].width > tpa * 1.4) m++;
  const img = mips[m], p = pat(c, img), k = tp / img.width;
  const ox = mod((mod(dx, tw) - cam.x) * s + env.vw / 2, tp), oy = mod((mod(dy, tw) - cam.y) * s + env.vh / 2, tp);
  p.setTransform(new DOMMatrix([k, 0, 0, k, ox, oy]));
  c.globalAlpha = Math.min(1, alpha); c.fillStyle = p; c.fillRect(-PAD, -PAD, env.vw + 2 * PAD, env.vh + 2 * PAD);
}

// ---------------------------------------------------------------- light queue
// each light: sprite, position (screen CSS px), size, rotation, cut (removes darkness), glaze (adds coloured light)
const QN = 3000;
const Q = { n: 0, spr: new Array(QN), x: new Float32Array(QN), y: new Float32Array(QN), r: new Float32Array(QN), rot: new Float32Array(QN),
  cut: new Float32Array(QN), gl: new Float32Array(QN), beam: new Uint8Array(QN), wide: new Float32Array(QN) };
let VW = 0, VH = 0;
const vis = (x, y, r) => x + r > -PAD && x - r < VW + PAD && y + r > -PAD && y - r < VH + PAD;
function qPool(spr, x, y, r, rot, cut, gl) {
  if (Q.n >= QN || r < .8 || (cut <= .004 && gl <= .004) || !vis(x, y, r)) return;
  const n = Q.n++; Q.spr[n] = spr; Q.x[n] = x; Q.y[n] = y; Q.r[n] = r; Q.rot[n] = rot; Q.cut[n] = cut; Q.gl[n] = gl; Q.beam[n] = 0;
}
function qBeam(spr, x, y, L, ang, cut, gl, wide) {
  if (Q.n >= QN || L < 2 || (cut <= .004 && gl <= .004) || !vis(x, y, L)) return;
  const n = Q.n++; Q.spr[n] = spr; Q.x[n] = x; Q.y[n] = y; Q.r[n] = L; Q.rot[n] = ang; Q.cut[n] = cut; Q.gl[n] = gl; Q.beam[n] = 1; Q.wide[n] = wide || 1;
}
// draw the queue into c (its current transform maps CSS px); which: 'cut' | 'gl'; k scales alpha
function drawQ(c, which, k) {
  const A = which === 'cut' ? Q.cut : Q.gl, T = c.getTransform();
  for (let n = 0; n < Q.n; n++) {
    const a = A[n] * k; if (a <= .004) continue;
    c.globalAlpha = a > 1 ? 1 : a;
    const x = Q.x[n], y = Q.y[n], r = Q.r[n], rot = Q.rot[n];
    if (Q.beam[n]) { c.translate(x, y); c.rotate(rot); const wv = Q.wide[n] * r / 4; c.drawImage(Q.spr[n], 0, -wv, r, 2 * wv); c.setTransform(T); }
    else if (rot) { c.translate(x, y); c.rotate(rot); c.drawImage(Q.spr[n], -r, -r, 2 * r, 2 * r); c.setTransform(T); }
    else c.drawImage(Q.spr[n], x - r, y - r, 2 * r, 2 * r);
  }
  stats.drawn += Q.n;
}
// irregular, flickering fire light; shape keyed to the world position so it stays put while the camera moves
function qFire(sp, x, y, r, i, col, wx, wy, now, red, cutK, glK) {
  const hv = hsh(Math.floor(wx / 6), Math.floor(wy / 6)), v = (hv * 5) | 0, t = red ? 0 : now / 1000;
  const rot = hv * TAU + (red ? 0 : Math.sin(t * 1.3 + hv * 20) * .35);
  const s1 = tint(sp.fire[v], col, 10 + v), v2 = (v + 2) % 5, s2 = tint(sp.fire[v2], col, 10 + v2);
  const jx = red ? 0 : Math.sin(t * 6.1 + hv * 40) * r * .08, jy = red ? 0 : Math.cos(t * 4.7 + hv * 30) * r * .08;
  qPool(s1, x, y, r, rot, i * cutK, i * glK);
  qPool(s2, x + jx + r * .1, y + jy - r * .07, r * .6, -rot * 1.7 + 1, i * cutK * .5, i * glK * .7);
}

const VEH = { trac: 1, bager: 1, kotlik: 1, fire: 2, police: 2 };
const own = []; let ownN = 0; // our own bright sources this frame (fallback car fires, train lamp) → also bloomed in final()
const pushOwn = (x, y, r, i, c) => { const o = own[ownN] || (own[ownN] = {}); o.x = x; o.y = y; o.r = r; o.i = i; o.c = c; ownN++; };

// ---------------------------------------------------------------- world pass
function world(ctx, env) {
  const S = env.S; if (!S) return;
  const T0 = performance.now(); stats.drawn = 0;
  const sp = sprites(), P = prep();
  const vw = env.vw, vh = env.vh, s = env.s, now = env.now, nf = env.night, h = env.hour, red = !!env.reduced;
  const X = env.X, Y = env.Y;
  buffers(vw, vh); VW = vw; VH = vh; Q.n = 0; ownN = 0;
  const wx = weather(env), dk = veil(h, nf), wind = G.WIND || { x: 7, y: -2.5 }, tsec = now / 1000 * (red ? .3 : 1);

  // ---- atmosphere buffer: darkness veil, fog banks, cloud shadows, vignette
  const ax = B.ax;
  ax.setTransform(1, 0, 0, 1, 0, 0); ax.globalCompositeOperation = 'source-over'; ax.globalAlpha = 1; ax.clearRect(0, 0, B.aw, B.ah);
  ax.setTransform(QA, 0, 0, QA, QA * PAD, QA * PAD);
  if (cfg.atmo) {
    ax.fillStyle = `rgba(${dk[0] | 0},${dk[1] | 0},${dk[2] | 0},${dk[3].toFixed(3)})`; ax.fillRect(-PAD, -PAD, vw + 2 * PAD, vh + 2 * PAD);
    if (cfg.weather) {
      if (wx.cloud > .02) noiseFill(ax, sp.cloK, env, 4200, wind.x * tsec * 5 + 900, wind.y * tsec * 5 + 2100, wx.cloud * .11);
      if (wx.fog > .02) {
        const f1x = wind.x * tsec * .9, f1y = wind.y * tsec * .9, f2x = wind.x * tsec * 1.5 + 333, f2y = wind.y * tsec * 1.5 + 777;
        const dA = wx.fog * (1 - nf), nA = wx.fog * nf;
        noiseFill(ax, sp.fogD, env, 1500, f1x, f1y, dA * .13); noiseFill(ax, sp.fogD, env, 640, f2x, f2y, dA * .08);
        noiseFill(ax, sp.fogN, env, 1500, f1x, f1y, nA * .3); noiseFill(ax, sp.fogN, env, 640, f2x, f2y, nA * .18);
      }
    }
    if (cfg.vignette) { ax.globalAlpha = (.14 + .26 * nf) + (env.cine ? .2 : 0); ax.drawImage(sp.vig, -PAD, -PAD, vw + 2 * PAD, vh + 2 * PAD); }
    if (dk.gold > .02) { // low sun: faint warm wash from the SW at dusk / SE at dawn
      const dusk = h > 12, g = ax.createLinearGradient(dusk ? -PAD : vw + PAD, vh + PAD, dusk ? vw * .8 : vw * .2, -PAD);
      g.addColorStop(0, `rgba(255,156,86,${(.1 * dk.gold).toFixed(3)})`); g.addColorStop(1, 'rgba(255,156,86,0)');
      ax.globalAlpha = 1; ax.fillStyle = g; ax.fillRect(-PAD, -PAD, vw + 2 * PAD, vh + 2 * PAD);
    }
  }

  const T1 = performance.now();
  // ---- gather lights
  if (cfg.lights) gather(env, sp, P, s, now, nf, h, red, X, Y, wx);

  const T2 = performance.now();
  // ---- light buffer: atmosphere, film grain, then lights cut holes into the darkness and add their colour
  const lx = B.lx, q = B.q;
  lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'copy'; lx.globalAlpha = 1; lx.imageSmoothingEnabled = true;
  lx.drawImage(B.at, 0, 0, B.aw * q / QA, B.ah * q / QA);
  lx.globalCompositeOperation = 'source-over';
  if (cfg.grain) { // grain lives in the map layer (under the counters); cycles ~24 fps, static with reduced motion
    if (!red && now - grainT > 42) { grainT = now; grainI = (grainI + 1) & 3; grainOx = (Math.random() * 128) | 0; grainOy = (Math.random() * 128) | 0; }
    if (red) { grainI = 0; grainOx = grainOy = 0; }
    const p = pat(lx, sp.grain[grainI]); p.setTransform(new DOMMatrix([1, 0, 0, 1, grainOx, grainOy]));
    lx.globalAlpha = (.045 + .03 * nf) * (env.cine ? 1.2 : 1); lx.fillStyle = p; lx.fillRect(0, 0, B.w, B.h);
  }
  lx.setTransform(q, 0, 0, q, q * PAD, q * PAD);
  const statics = cfg.lights && lampA > .01;
  let city = null, tl = null;
  if (statics && cityA > .01) {
    const x0 = clamp(env.WX(-PAD), 0, G.W), y0 = clamp(env.WY(-PAD), 0, G.H), x1 = clamp(env.WX(vw + PAD), 0, G.W), y1 = clamp(env.WY(vh + PAD), 0, G.H);
    if (x1 > x0 && y1 > y0) { // mip level ≈ one texel per light-buffer pixel
      const mips = cityTex(); let l = 0; while (l < mips.length - 1 && (1 << l) / CT * s * q < .7) l++;
      const k = CT / (1 << l);
      city = [mips[l], x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, X(x0), Y(y0), (x1 - x0) * s, (y1 - y0) * s];
    }
  }
  if (statics && cityA < .99) { // visible baked tiles (bake at most a few per frame; pre-bakes during dusk)
    tl = [];
    const a0 = Math.max(0, Math.floor(env.WX(-PAD) / TL)), a1 = Math.min(P.gtw - 1, Math.floor(env.WX(vw + PAD) / TL));
    const b0 = Math.max(0, Math.floor(env.WY(-PAD) / TL)), b1 = Math.min(P.gth - 1, Math.floor(env.WY(vh + PAD) / TL));
    bakesLeft = 3;
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const ti = b * P.gtw + a; if (!P.buckets[ti]) continue;
      const c = tileTex(ti); if (c) tl.push(c, X(a * TL), Y(b * TL));
    }
  }
  const tsz = TL * s;
  lx.globalCompositeOperation = 'destination-out';
  if (city) { lx.globalAlpha = Math.min(1, cityA * lampA * .95); lx.drawImage(...city); }
  if (tl) { lx.globalAlpha = (1 - cityA) * lampA * .62; for (let i = 0; i < tl.length; i += 3) lx.drawImage(tl[i], tl[i + 1], tl[i + 2], tsz, tsz); }
  drawQ(lx, 'cut', 1);
  lx.globalCompositeOperation = 'lighter';
  if (city) { lx.globalAlpha = Math.min(1, cityA * lampA * .6); lx.drawImage(...city); }
  if (tl) { lx.globalAlpha = (1 - cityA) * lampA * (.13 + wx.fog * .06); for (let i = 0; i < tl.length; i += 3) lx.drawImage(tl[i], tl[i + 1], tl[i + 2], tsz, tsz); }
  drawQ(lx, 'gl', 1);
  const T3 = performance.now();
  // ---- one composite onto the screen
  ctx.save(); ctx.imageSmoothingEnabled = true; ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  ctx.drawImage(B.lm, -PAD, -PAD, B.w / q, B.h / q);
  ctx.restore();
  const T4 = performance.now();
  stats.world = T4 - T0; stats.split = [T1 - T0, T2 - T1, T3 - T2, T4 - T3].map(v => +v.toFixed(2));
}

let cityA = 0, lampA = 0, grainI = 0, grainT = 0, grainOx = 0, grainOy = 0;
function gather(env, sp, P, s, now, nf, h, red, X, Y, wx) {
  const S = env.S, vw = env.vw, vh = env.vh;
  const v0x = env.WX(-PAD - 80), v0y = env.WY(-PAD - 80), v1x = env.WX(vw + PAD + 80), v1y = env.WY(vh + PAD + 80);
  const lampOn = sstep(.15, .35, nf);
  // ---- street lamps + lit windows: baked (city texture far out, tiles close up); here only the flickering ones
  lampA = lampOn; cityA = 1 - sstep(.4, .52, s);
  if (lampOn > .01 && s > .4) {
    const Lm = P.lamps;
    for (let i = 0; i < Lm.length; i += 9) {
      if (!Lm[i + 5]) continue;
      const x = Lm[i], y = Lm[i + 1]; if (x < v0x || x > v1x || y < v0y || y > v1y) continue;
      const t = now / 1000 + x, a = Lm[i + 3] * lampOn * (red ? .6 : Math.sin(t * 11) > .55 || Math.sin(t * 2.3) > .8 ? .15 : 1);
      const v = Lm[i + 7]; qPool(tint(sp.lamp[v], C.sodium, 20 + v), X(x), Y(y), Lm[i + 2] * s, 0, a * .45, a * .08);
    }
  }
  // ---- landmarks at sector centres (town halls, farm yards, shops): modest flood lighting
  if (lampOn > 0 && S.sectors) {
    for (const z of S.sectors) {
      const v = (hsh(z.x, z.y) * 4) | 0, spr = tint(sp.lamp[v], C.hall, 40 + v), r = Math.max(14, (z.hq ? 44 : 30) * s);
      qPool(spr, X(z.x), Y(z.y), r, hsh(z.y, z.x) * TAU, lampOn * (z.hq ? .45 : .3), lampOn * .07);
    }
  }
  // ---- player-built structures with a light of their own
  if (lampOn > 0 && S.buildings) {
    for (const b of S.buildings) {
      if (!b._v || !(b.hp > 0) || b.done === false) continue;
      const col = b.type === 'chatka' ? C.win : b.type === 'vajco' || b.type === 'delo' ? C.work : b.type === 'kamera' ? C.warmLed : null;
      if (!col) continue;
      const v = (b.id || 0) & 3, r = Math.max(10, (b.type === 'chatka' ? 20 : b.type === 'kamera' ? 12 : 24) * s);
      qPool(tint(sp.lamp[v], col, 50 + v), X(b.x), Y(b.y) + 2, r, (b.id || 0) * 1.3, lampOn * .4, lampOn * .08);
    }
  }
  // ---- vehicles: headlights + tail lights at night, emergency strobes always
  const hl = sstep(.12, .45, nf);
  const headS = tint(sp.head, C.head, 60), tailS = tint(sp.round, C.tail, 61), redS = tint(sp.lamp[2], C.red, 62), bluS = tint(sp.lamp[3], C.blue, 63);
  for (const u of S.units) {
    const vk = VEH[u.type]; if (!vk || !u._v || !(u.hp > 0) || u.dead) continue;
    const sx = X(u.x), sy = Y(u.y); if (!vis(sx, sy, 220)) continue;
    const m = G.motion ? G.motion(u) : null, a = (m && m.a) || 0, ca = Math.cos(a), sa = Math.sin(a);
    if (hl > .01) {
      const mv = .35 + .65 * clamp(((m && m.v) || 0) / 3, 0, 1), L = clamp(44 * s, 22, 210), ox = sx + ca * 2.4 * s, oy = sy + sa * 2.4 * s;
      const k = hl * mv;
      qBeam(headS, ox, oy, L, a, k * .85, k * .1, 1.3);
      if (s > .45) qPool(tailS, sx - ca * 2.6 * s, sy - sa * 2.6 * s, clamp(5 * s, 4, 22), 0, hl * .2, hl * .3);
    }
    if (vk === 2) {
      const r = clamp(24 * s, 14, 110), kc = .25 + .6 * nf, kg = .14 + .3 * nf;
      if (red) { // reduced motion: steady red/blue side by side, no flashing
        const px = -sa * r * .3, py = ca * r * .3;
        qPool(redS, sx + px, sy + py, r, 0, kc * .5, kg * .5); qPool(bluS, sx - px, sy - py, r, 0, kc * .5, kg * .5);
      } else {
        const ph = ((now / 130 + u.id * .37) | 0) % 2; // same phase as the unit sprites: 0 red, 1 blue
        qPool(ph ? bluS : redS, sx, sy, r, (u.id || 0) * 2.1 + ph, kc, kg);
      }
    }
  }
  // ---- train: headlight beam, lit carriages, red tail lamp
  if (S.train && G.trainBody) {
    const b = G.trainBody();
    if (b.length >= 2) {
      const fx = X(b[0][0]), fy = Y(b[0][1]), a = Math.atan2(b[0][1] - b[1][1], b[0][0] - b[1][0]);
      const L = clamp(130 * s, 50, 520), k = .25 + .75 * hl, longS = tint(sp.long, C.head, 64);
      qBeam(longS, fx, fy, L, a, k * .8, .06 + .16 * hl);
      qBeam(headS, fx, fy, L * .45, a, k * .45, .05 + .08 * hl);
      pushOwn(fx, fy, clamp(9 * s, 7, 30), .4 + .4 * hl, C.head);
      if (hl > .01) {
        const ws = tint(sp.lamp[0], C.hall, 65), r = clamp(10 * s, 5, 44);
        for (let i = 1; i < b.length; i++) qPool(ws, X(b[i][0]), Y(b[i][1]), r, i, hl * .35, hl * .08);
        const e = b[b.length - 1]; qPool(tailS, X(e[0]), Y(e[1]), clamp(6 * s, 4, 24), 0, hl * .3, hl * .35);
      }
    }
  }
  // ---- level-crossing warning lights (alternating like ui.js drawRail)
  if (S.train && P.xings.length && G.crossingWarn) {
    const blink = ((now / 280) | 0) % 2, rs = tint(sp.round, C.red, 66), r = clamp(16 * s, 12, 60);
    for (const [x0, y0, ang] of P.xings) {
      const x = X(x0), y = Y(y0); if (!vis(x, y, r + 10) || !G.crossingWarn(x0, y0)) continue;
      const px = Math.cos(ang + Math.PI / 2) * 9, py = Math.sin(ang + Math.PI / 2) * 9, sg = red ? 0 : blink ? 1 : -1;
      qPool(rs, sg ? x + px * sg : x, sg ? y + py * sg : y, r, 0, (.3 + .5 * nf) * (red ? .6 : 1), .2 + .25 * nf);
    }
  }
  // ---- fires, explosions, muzzle flashes (fx.js) + our fallback for burning cars it doesn't cover
  const Ls = env.lights || [], cutK = 1, glK = .18 + .27 * nf;
  for (let n = 0; n < Ls.length; n++) {
    const l = Ls[n]; if (!l || !(l.r > 0) || !(l.i > 0) || !vis(l.x, l.y, l.r)) continue;
    const c = l.c || C.fire, i = Math.min(1.2, l.i);
    if (l.r > 24) qFire(sp, l.x, l.y, l.r * (1.15 + .45 * nf), i, c, env.WX(l.x), env.WY(l.y), now, red, Math.min(2.2, .55 / Math.max(.25, i) + .9), glK * 1.6);
    else qPool(tint(sp.round, c, 11), l.x, l.y, l.r, 0, i * .8, i * glK * 1.2);
  }
  if (S.cars) {
    for (const c of S.cars) {
      if (c.st !== 1) continue;
      const x = X(c.x), y = Y(c.y), r = Math.max(34, 44 * s); if (!vis(x, y, r)) continue;
      let have = false; const tol = Math.max(24, r * .5);
      for (let n = 0; n < Ls.length && !have; n++) { const l = Ls[n]; if (l && l.r > 12 && Math.abs(l.x - x) < tol && Math.abs(l.y - y) < tol) have = true; }
      if (have) continue;
      const t = now / 1000, f = red ? .85 : .74 + .12 * Math.sin(t * 9.1 + c.x) + .09 * Math.sin(t * 23.7 + c.y) + .05 * Math.sin(t * 3.3);
      const i = f * clamp((c.t || 0) / 5, .35, 1);
      qFire(sp, x, y - 2, r, i, C.fire, c.x, c.y, now, red, cutK, glK);
      pushOwn(x, y - 2, r * .7, i * .8, C.fire);
    }
  }
}

// ---------------------------------------------------------------- snow / sleet: world-anchored, level-of-detail tiles
const NF = 10, FU = new Float32Array(64), FV = new Float32Array(64), FR = new Float32Array(NF), FD = new Float32Array(NF), FK = new Float32Array(NF);
{ const rr = mkRng(31337); for (let i = 0; i < 64; i++) { FU[i] = rr(); FV[i] = rr(); } for (let i = 0; i < NF; i++) { FR[i] = rr(); FD[i] = rr(); FK[i] = rr(); } }
function weatherFx(ctx, env, wx) {
  const amt = wx.snow; if (amt < .02) { stats.flakes = 0; return; }
  const s = env.s, red = !!env.reduced, t = env.now / 1000 * (red ? .25 : 1), wind = G.WIND || { x: 7, y: -2.5 };
  const vw = env.vw, vh = env.vh, nf = env.night, cam = env.cam;
  const PMIN = 240, lv = Math.log2(PMIN / s), k = Math.ceil(lv), f = k - lv; // tile px ∈ [PMIN, 2·PMIN)
  const wl = Math.hypot(wind.x, wind.y) || 1, wdx = wind.x / wl, wdy = wind.y / wl;
  const paths = [new Path2D(), new Path2D(), new Path2D()], streak = new Path2D(); let nStreak = 0, nFlake = 0;
  for (let lvl = k; lvl >= k - 1; lvl--) {
    const fine = lvl < k, Tw = Math.pow(2, lvl), spd = Tw / 60;
    const Dx = wind.x * t * spd + Tw * .37 * lvl, Dy = wind.y * t * spd + Tw * .61 * lvl;
    const tx0 = Math.floor((cam.x - (vw / 2 + PAD) / s - Dx) / Tw), ty0 = Math.floor((cam.y - (vh / 2 + PAD) / s - Dy) / Tw);
    const tx1 = Math.floor((cam.x + (vw / 2 + PAD) / s - Dx) / Tw), ty1 = Math.floor((cam.y + (vh / 2 + PAD) / s - Dy) / Tw);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const h1 = hsh(tx + lvl * 31.7, ty), h2 = hsh(ty - lvl * 17.3, tx), o = (h1 * 64) | 0;
      for (let i = 0; i < NF; i++) {
        if (fine ? FR[i] >= f : FR[i] < f) continue; // cross-fade levels by flake count, not alpha
        if (FD[i] > amt) continue;
        const u = (FU[(i + o) & 63] + h2) % 1, v = (FV[(i * 7 + o) & 63] + h1) % 1;
        let x = ((tx + u) * Tw + Dx - cam.x) * s + vw / 2, y = ((ty + v) * Tw + Dy - cam.y) * s + vh / 2;
        if (!red) { x += Math.sin(t * (1.1 + FK[i]) + i * 2.3 + h1 * 9) * 3; y += Math.cos(t * (.9 + FK[i] * .7) + i * 1.7) * 2.2; }
        if (x < -10 || y < -10 || x > vw + 10 || y > vh + 10) continue;
        if (FK[i] < wx.sleet * .85) { const L = 4 + FK[i] * 6; streak.moveTo(x, y); streak.lineTo(x + wdx * L, y + wdy * L + 1.5); nStreak++; }
        else { const sz = (1 + FK[i] * 1.3) * (fine ? .8 : 1); paths[FK[i] < .45 ? 0 : FK[i] < .8 ? 1 : 2].rect(x, y, sz, sz); nFlake++; }
      }
    }
  }
  const day = 1 - nf, cr = lerp(120, 232, day) | 0, cg = lerp(130, 236, day) | 0, cb = lerp(150, 242, day) | 0;
  ctx.globalCompositeOperation = 'source-over';
  if (nFlake) {
    ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
    const al = [.42, .55, .36];
    for (let b = 0; b < 3; b++) { ctx.globalAlpha = al[b] * (.55 + .45 * amt); ctx.fill(paths[b]); }
  }
  if (nStreak) { ctx.globalAlpha = .24 * (.6 + .4 * amt); ctx.strokeStyle = `rgb(${cr - 10},${cg - 6},${cb})`; ctx.lineWidth = .8; ctx.stroke(streak); }
  stats.flakes = nFlake + nStreak;
}

// ---------------------------------------------------------------- final pass
function final(ctx, env) {
  const S = env.S; if (!S || !B.lm) return;
  const T0 = performance.now(), sp = sprites();
  const vw = env.vw, vh = env.vh, nf = env.night, red = !!env.reduced, now = env.now;
  ctx.save(); ctx.imageSmoothingEnabled = true;
  // ---- bloom: faint, wide spread of the brightest sources only (direct sprites, total area capped)
  if (cfg.bloom) {
    const Ls = env.lights || [], kb = .05 + .14 * nf; let area = 0;
    ctx.globalCompositeOperation = 'lighter';
    const add = l => {
      if (!l || !(l.i > .2) || !(l.r > 0) || area > 1.4e6) return;
      const r = l.r * 1.5; if (l.x + r < -PAD || l.x - r > vw + PAD || l.y + r < -PAD || l.y - r > vh + PAD) return;
      const i = Math.min(1.2, l.i), hv = hsh(Math.floor(env.WX(l.x) / 6), Math.floor(env.WY(l.y) / 6)), v = (hv * 5) | 0;
      const spr = tint(sp.fire[v], l.c || C.fire, 10 + v);
      ctx.globalAlpha = Math.min(1, Math.pow(i, 1.6) * kb); ctx.drawImage(spr, l.x - r, l.y - r, 2 * r, 2 * r);
      area += 4 * r * r;
    };
    for (let n = 0; n < Ls.length; n++) add(Ls[n]);
    for (let n = 0; n < ownN; n++) add(own[n]);
  }
  // ---- snow / sleet
  if (cfg.weather) weatherFx(ctx, env, WXS);
  ctx.restore();
  // ---- cine: thin letterbox (vignette is already stronger in the world pass)
  if (env.cine && cfg.letterbox) {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const W = ctx.canvas.width, H = ctx.canvas.height, bh = Math.round(H * .04);
    ctx.globalAlpha = .9; ctx.fillStyle = '#050608'; ctx.fillRect(0, 0, W, bh); ctx.fillRect(0, H - bh, W, bh);
    ctx.restore();
  }
  stats.final = performance.now() - T0;
}

G.Post = { world, final, cfg, stats, weather: () => WXS, prep };
}
