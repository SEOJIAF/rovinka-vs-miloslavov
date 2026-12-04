'use strict';
{
const G = window.G;
const ll = G.ll;
const rnd = Math.random;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const other = s => s === 'R' ? 'M' : 'R';
G.other = other;
G.NAME = { R: 'Rovinka', M: 'Miloslavov' };
G.GEN = { R: 'Rovinky', M: 'Miloslavova' };
// Slovak past tense: Rovinka is feminine, Miloslavov masculine
G.vb = (side, stem) => stem + (side === 'R' ? 'a' : '');
const GEND = { dom: 'f', scoot: 'm', ars: 'm', trac: 'm', horse: 'p', fence: 'p', fire: 'p', bager: 'm', drone: 'm', sokol: 'm', divers: 'p', kotlik: 'm', realdron: 'm', police: 'f', cmel: 'm' };
G.vbu = (type, forms) => forms[GEND[type] || 'm'];

// ---------- unit types ----------
// spd in m/s of game time; rate = seconds between attacks
G.UT = {
  dom: { n: 'Občianska hliadka', d: 'Susedia s vidlami a hrabľami. Lacní, vydržia.', side: '*', cost: 40, t: 4, hp: 100, atk: 9, rng: 30, rate: 1, spd: 30, arm: 0, vis: 260, prof: 'foot', pic: 'dom' },
  scoot: { n: 'Gang na kolobežkách', d: 'Tínedžeri na lacných čínskych kolobežkách. Hádžu vajcia a delobuchy, v noci ich takmer nevidno.', side: 'R', cost: 55, t: 4, hp: 80, atk: 6, rng: 95, rate: 1, spd: 72, arm: 0, vis: 300, prof: 'scoot', pic: 'scoot', night: true, aa: .6 },
  ars: { n: 'Nočný podpaľač', d: 'Kapucňa, zapaľovač, žiadne svedomie. Neviditeľný, kým nie je blízko. Podpaľuje autá v Miloslavove.', side: 'R', cost: 90, t: 6, hp: 45, atk: 0, rng: 0, rate: 1, spd: 36, arm: 0, vis: 220, prof: 'foot', pic: 'ars', stealth: 90, max: 3 },
  trac: { n: 'Traktor', d: 'Žitný ostrov je poľnohospodársky. Ťažký, pomalý, ale prerazí.', side: '*', cost: 120, t: 9, hp: 320, atk: 15, rng: 35, rate: 1.2, spd: 26, arm: .35, vis: 240, prof: 'wheel', pic: 'trac' },
  horse: { n: 'Jazdci z Anna majer', d: 'Z jazdeckého areálu. Rýchli a silní proti kolobežkám.', side: 'M', cost: 120, t: 8, hp: 120, atk: 11, rng: 32, rate: 1, spd: 56, arm: .1, vis: 300, prof: 'horse', pic: 'horse', req: 'anna', bonus: { scoot: 1.3, ars: 1.6 } },
  fence: { n: 'Šermiari', d: 'Zo šermiarskej haly v Anna majer. Silní na blízko proti pechote.', side: 'M', cost: 80, t: 6, hp: 115, atk: 17, rng: 26, rate: .9, spd: 31, arm: .1, vis: 240, prof: 'foot', pic: 'fence', req: 'anna', bonus: { dom: 1.35, scoot: 1.2 } },
  fire: { n: 'Hasiči', d: 'Zo Šamorína a Senca. Hasia horiace autá, vodným delom zostrelia aj drony.', side: 'M', cost: 70, t: 5, hp: 130, atk: 4, rng: 30, rate: 1, spd: 50, arm: .2, vis: 260, prof: 'truck', pic: 'fire', fireman: true, aa: 1.5 },
  bager: { n: 'Developerský bager', d: 'Z nových štvrtí Alžbetinho Dvora. Pancier ako betón.', side: 'M', cost: 160, t: 11, hp: 440, atk: 19, rng: 38, rate: 1.3, spd: 19, arm: .45, vis: 240, prof: 'crawl', pic: 'bager', req: 'dev' },
  // fields: air (flies straight, no trains, can't capture), aa (multiplier vs air targets; 0 = can't hit air),
  // splash (m, ground area damage), detect (m, reveals hidden foes), heal (hp/s aura 170 m)
  drone: { n: 'Dron z AliExpressu', d: 'Lacný dron z e-shopu. Rýchly, vidí ďaleko, zhadzuje vajcia. Zostreliť ho vedia len jednotky s protivzdušnou obranou.', side: 'R', cost: 50, t: 3, hp: 38, atk: 4.5, rng: 75, rate: 1, spd: 105, arm: 0, vis: 380, prof: 'foot', air: true, aa: 1, pic: 'drone' },
  sokol: { n: 'Sokoliar', d: 'Dravce z miloslavovského chotára utiekli pred developermi a pridali sa k Rovinke. Trhajú drony a lietadlá.', side: 'R', cost: 70, t: 5, hp: 80, atk: 6, rng: 130, rate: 1, spd: 32, arm: 0, vis: 330, prof: 'foot', aa: 3.2, pic: 'sokol' },
  divers: { n: 'Potápači zo Štrčky', d: 'Vylovili gauč aj pneumatiky z traktora. Plávajú cez jazerá a kanály.', side: 'R', cost: 60, t: 4, hp: 95, atk: 10, rng: 28, rate: 1, spd: 30, arm: .05, vis: 250, prof: 'amph', pic: 'diver' },
  kotlik: { n: 'Gulášový kotlík', d: 'Pojazdná kuchyňa z Rovinčanského gulášu. Lieči jednotky okolo seba.', side: 'R', cost: 85, t: 6, hp: 140, atk: 0, rng: 0, rate: 1, spd: 30, arm: .2, vis: 240, prof: 'wheel', heal: 4, pic: 'pot' },
  realdron: { n: 'Realitný dron', d: 'Natáča reklamy na nové pozemky v Alžbetinom Dvore. Odhalí podpaľačov aj skrytých kolobežkárov.', side: 'M', cost: 55, t: 4, hp: 55, atk: 5, rng: 70, rate: 1, spd: 95, arm: 0, vis: 420, prof: 'foot', air: true, aa: 1.6, detect: 280, pic: 'rdrone' },
  police: { n: 'Policajná hliadka', d: 'Z obvodného oddelenia v Miloslavove. Rýchla, odhalí skrytých a podpaľačom nedá šancu.', side: 'M', req: 'pol', cost: 85, t: 5, hp: 110, atk: 11, rng: 60, rate: 1, spd: 58, arm: .2, vis: 300, prof: 'truck', detect: 200, aa: 1.2, bonus: { ars: 3, scoot: 1.3 }, pic: 'police' },
  cmel: { n: 'Čmeliak', d: 'Poľnohospodárske lietadlo z družstva. Postrekom zasiahne všetko pod sebou.', side: '*', req: 'druz', cost: 170, t: 10, hp: 170, atk: 9, rng: 45, rate: 1, splash: 75, spd: 125, arm: .15, vis: 400, prof: 'foot', air: true, aa: 0, pic: 'plane' }
};
G.ROSTER = { R: ['dom', 'scoot', 'drone', 'divers', 'sokol', 'kotlik', 'ars', 'trac', 'cmel'], M: ['dom', 'fence', 'horse', 'police', 'realdron', 'fire', 'trac', 'bager', 'cmel'] };
// pacing knobs
G.PACE = 1.5;   // movement speed multiplier (all units)
G.ECON = 1.7;   // income multiplier
G.BUILD = 0.6;  // build time multiplier
G.LINES = 2;    // parallel production lines
G.CAPRATE = 1.8; // sector capture speed multiplier

// ---------- buildings ----------
// block: radius (m) made impassable for ground units; base: forward spawn; trap: hidden one-shot
G.BT = {
  barik: { n: 'Barikáda z vozíkov', d: 'Nákupné vozíky z Lidla zviazané špagátom. Blokuje prechod pozemným jednotkám.', side: '*', cost: 20, t: 3, hp: 260, arm: .3, block: 22, vis: 120 },
  posed: { n: 'Poľovnícky posed', d: 'Drevená pozorovateľňa na kraji poľa. Vidí ďaleko a odhalí skrytých.', side: '*', cost: 45, t: 5, hp: 150, arm: .1, vis: 520, detect: 220 },
  chatka: { n: 'Záhradná chatka', d: 'Predsunutá základňa. Nové jednotky môžu vyrážať odtiaľto, okolo nej sa liečia.', side: '*', cost: 140, t: 12, hp: 380, arm: .2, base: true, heal: 2.5, vis: 280, max: 3 },
  vajco: { n: 'Vajíčkomet', d: 'Strážna veža s katapultom na vajcia. Strieľa aj na drony.', side: 'R', cost: 90, t: 8, hp: 220, arm: .2, atk: 9, rng: 150, rate: 1.1, aa: .5, vis: 300 },
  delo: { n: 'Vodné delo', d: 'Hasičské vodné delo na podstavci. Zmýva kolobežkárov aj drony.', side: 'M', cost: 90, t: 8, hp: 260, arm: .25, atk: 8, rng: 130, rate: 1, aa: 1.2, vis: 300 },
  pasca: { n: 'Delobuchová pasca', d: 'Skrytá. Keď na ňu stúpi nepriateľ, delobuchy spôsobia paniku a zásah.', side: 'R', cost: 30, t: 2, hp: 30, arm: 0, trap: true, max: 6, vis: 0 },
  kamera: { n: 'Kamerový stĺp', d: 'Kamera z Alžbetinho Dvora. Odhalí podpaľačov široko-ďaleko.', side: 'M', cost: 35, t: 3, hp: 80, arm: .1, vis: 380, detect: 340 }
};
G.BROSTER = { R: ['barik', 'posed', 'chatka', 'vajco', 'pasca'], M: ['barik', 'posed', 'chatka', 'delo', 'kamera'] };
G.bRad = b => { const B = G.BT[b.type]; return B.block ? B.block + 10 : 12; };
const BMUL = { bager: 2, trac: 1.5, cmel: .6 }; // demolition multipliers vs buildings
G.canPlace = function (side, type, x, y) {
  const S = G.S, B = G.BT[type];
  if (!S || !B) return 'Neznáma stavba';
  if (B.side !== '*' && B.side !== side) return 'Iba ' + G.NAME[B.side];
  if (!(x > 30 && y > 30 && x < G.W - 30 && y < G.H - 30)) return 'Mimo mapy';
  if (G.terrain(x, y) >= 5) return 'Tu sa stavať nedá';
  if (S.buildings.some(b => Math.hypot(b.x - x, b.y - y) < 30)) return 'Príliš blízko inej stavby';
  const near = S.units.some(u => u.side === side && Math.hypot(u.x - x, u.y - y) < 350)
    || S.sectors.some(s => s.owner === side && Math.hypot(s.x - x, s.y - y) < s.r + 250)
    || S.buildings.some(b => b.side === side && b.done && G.BT[b.type].base && Math.hypot(b.x - x, b.y - y) < 400);
  if (!near) return 'Príliš ďaleko od vlastných jednotiek a sektorov';
  if (B.max && S.buildings.filter(b => b.side === side && b.type === type).length >= B.max) return 'Max. ' + B.max + ' naraz';
  if (S.side[side].money < B.cost) return 'Chýbajú peniaze';
  return null;
};
G.build = function (side, type, x, y) {
  const S = G.S; if (G.canPlace(side, type, x, y)) return false;
  const B = G.BT[type];
  S.side[side].money -= B.cost;
  S.buildings.push({ id: S.uid++, side, type, x, y, hp: B.hp * .3, prog: 0, done: false, cd: rnd(), reveal: 0 });
  const st = S.bstats.built[side]; st[type] = (st[type] || 0) + 1;
  return true;
};
G.demolish = function (b) {
  const S = G.S, i = S.buildings.indexOf(b); if (i < 0) return false;
  S.side[b.side].money += G.BT[b.type].cost * (b.done ? .5 : 1);
  S.buildings.splice(i, 1);
  if (b.done && G.BT[b.type].block) G.rebuildBlocks();
  return true;
};
G.orderAttackB = function (units, b) {
  units = units.filter(u => u.hp > 0 && G.UT[u.type].atk > 0); if (!units.length) return;
  G.order(units, b.x, b.y, 'amove'); for (const u of units) u.tgtB = b;
};
// can `side` see building b?
G.visibleB = function (side, b) {
  if (b.side === side) return true;
  const S = G.S, B = G.BT[b.type];
  if (B.trap) {
    for (const u of S.units) { const D = G.UT[u.type].detect; if (D && u.side === side && Math.hypot(u.x - b.x, u.y - b.y) < D) return true; }
    for (const o of S.buildings) { const D = G.BT[o.type].detect; if (D && o.done && o.side === side && Math.hypot(o.x - b.x, o.y - b.y) < D) return true; }
    return false;
  }
  if (b.reveal > 0) return true;
  const nf = G.night();
  for (const s of S.sectors) if (s.owner === side && Math.hypot(b.x - s.x, b.y - s.y) < s.r + 150) return true;
  let seen = false;
  near(b.x, b.y, 430, o => { if (!seen && o.side === side && Math.hypot(o.x - b.x, o.y - b.y) < G.UT[o.type].vis * (1 - .3 * nf)) seen = true; });
  if (seen) return true;
  for (const o of S.buildings) { const V = G.BT[o.type].vis; if (V && o.done && o.side === side && Math.hypot(o.x - b.x, o.y - b.y) < V * (1 - .3 * nf)) return true; }
  return false;
};

// ---------- sectors ----------
const SEC = [
  ['hqR', 'Obecný úrad Rovinka', 48.09821, 17.23581, 'R', 420, 1.6, 'Platan (180 rokov)', 'Pýcha obce v parku za úradom. Vlastné jednotky do 500 m sa liečia. Tu sa verbuje.', true],
  ['trh', 'Trhové polia', 48.1060, 17.2385, 'R', 330, .7, 'Lacné čínske kolobežky', 'Dovoz z e-shopu: kolobežky o 30 % lacnejšie.'],
  ['stR', 'Zastávka Rovinka', 48.10778, 17.25587, 'R', 300, .6, 'Mimoriadny vlak', 'Prednosta vypraví vlak na povel. Kto stojí na trati, smola.'],
  ['pred', 'Prédium pri I/63', 48.0911, 17.2508, 'R', 330, .7, 'Zápcha na I/63', 'Kolóna do Bratislavy na povel: nepriateľ v zóne sa takmer nehýbe.'],
  ['zas', 'Zásihlie', 48.1028, 17.2245, 'R', 320, .6, 'Vajcia a delobuchy', 'Delobuchová noc: nepriateľ v zóne spanikári a uteká.'],
  ['hqM', 'Obecný úrad Miloslavov', 48.08637, 17.31502, 'M', 420, 1.6, 'Kamerový záznam', 'Záznam z kamier v Alžbetinom Dvore odhalí všetko v okruhu, aj podpaľačov. Tu sa verbuje.', true],
  ['anna', 'Jazdecký areál Anna majer', 48.10895, 17.30438, 'M', 360, .8, 'Jazdci a šermiari', 'Umožňuje verbovať jazdcov a šermiarov. Rozhodnutie: jazdecký nájazd.'],
  ['pol', 'Miloslava a polícia', 48.0995, 17.3010, 'M', 330, .7, 'Obvodné oddelenie PZ', 'Hliadky odhalia skrytých nepriateľov do 550 m a podpaľačom to tu nevonia.'],
  ['stM', 'Zastávka Miloslavov', 48.08544, 17.30178, 'M', 300, .6, 'Priecestie na červenú', 'Mimoriadny vlak na povel. Zastávka Miloslavov – Alžbetin Dvor je známa zrážkami.'],
  ['dev', 'Nové štvrte Alžbetin Dvor', 48.0912, 17.3222, 'M', 360, 1.3, 'Developerský boom', 'Vysoký príjem, bagre a rozhodnutie: noví susedia z Bratislavy.'],
  ['nk', 'Nové Košariská', 48.0985, 17.2772, null, 340, .9, 'Zastávka a štrkovisko', 'Mimoriadny vlak a letné kúpanie: vlastné jednotky do 400 m sa liečia.'],
  ['dlc', 'Centrum Dunajskej Lužnej', 48.0826, 17.2620, null, 380, 1, 'Guláš a trvalý pobyt', 'Rozhodnutie: guláš pre celú armádu. Trvalý pobyt, prosím: kto Lužnú nedrží, ide jej ulicami a okolo Lidla o 15 % pomalšie (v roku 2014 tu miestni blokovali tranzit vlastnými telami).'],
  ['lidl', 'Lidl Dunajská Lužná', 48.0772, 17.2700, null, 300, 1.4, 'Akciový leták', 'Vysoký príjem. Rozhodnutie: akcia, výroba o 40 % lacnejšia.'],
  ['strk', 'Štrkovisko pri lome', 48.1104, 17.2800, null, 330, .8, 'Benzínka a skratky', 'Vlastné jednotky sú o 12 % rýchlejšie.'],
  ['druz', 'Pusta Alžbeta (družstvo)', 48.0935, 17.2960, null, 320, .9, 'Agroletectvo', 'Hangár so starým Čmeliakom: kto drží družstvo, môže stavať poľnohospodárske lietadlá.']
];
G.mkSectors = () => SEC.map(([id, name, lat, lon, side, r, inc, pw, pd, hq]) => {
  const [x, y] = ll(lat, lon);
  return { id, name, x, y, r, inc, pw, pd, hq: !!hq, home: side, owner: side, prog: side === 'R' ? 100 : side === 'M' ? -100 : 0, contest: 0 };
});
G.sec = id => G.S.sectors.find(s => s.id === id);
G.owns = (side, id) => { const s = G.sec(id); return !!s && s.owner === side; };
G.hq = side => G.sec(side === 'R' ? 'hqR' : 'hqM');

// ---------- decisions (active superpowers) ----------
G.DEC = [
  { id: 'train', side: '*', n: 'Mimoriadny vlak', d: 'Vypraviť vlak hneď teraz. Kto je na trati, toho zrazí.', req: ['stR', 'stM', 'nk'], cost: 50, cd: 50 },
  { id: 'jam', side: 'R', n: 'Zápcha na I/63', d: 'Kolóna áut zablokuje zónu 350 m na 25 s. Cieľ na mape.', req: ['pred'], cost: 45, cd: 45, target: 350 },
  { id: 'crack', side: 'R', n: 'Delobuchová noc', d: 'Delobuchy a vajcia: nepriateľ v okruhu 260 m spanikári a dostane zásah.', req: ['zas'], cost: 45, cd: 40, target: 260 },
  { id: 'cctv', side: 'M', n: 'Kamerový záznam', d: 'Odhalí všetko v okruhu 650 m na 30 s. Odhalený podpaľač prichádza o zdravie.', req: ['hqM'], cost: 35, cd: 45, target: 650 },
  { id: 'charge', side: 'M', n: 'Jazdecký nájazd', d: 'Jazdci a šermiari +60 % rýchlosť a +50 % útok na 15 s.', req: ['anna'], cost: 50, cd: 60 },
  { id: 'boom', side: 'M', n: 'Noví susedia z Bratislavy', d: 'Do novostavieb sa nasťahujú 3 hliadky zadarmo.', req: ['dev'], cost: 0, cd: 75 },
  { id: 'lidl', side: '*', n: 'Akcia v Lidli', d: 'Na 30 s je všetka výroba o 40 % lacnejšia.', req: ['lidl'], cost: 0, cd: 90 },
  { id: 'gulas', side: '*', n: 'Guláš z čárdy', d: 'Všetky vlastné jednotky sa vyliečia o 60 %.', req: ['dlc'], cost: 40, cd: 80 },
  { id: 'hluk', side: '*', n: 'Sťažnosť na hluk', d: 'Iba počas nočného kľudu: nepriateľské hlučné jednotky v okruhu 400 m stoja 12 s (spisuje sa zápisnica) a nepriateľ platí 30 € pokutu.', req: ['hqR', 'hqM'], cost: 15, cd: 40, target: 400, quiet: true }
];
G.decAvail = (side, d) => (d.side === '*' || d.side === side) && d.req.some(r => G.owns(side, r));

// ---------- state ----------
G.newState = function (player, diff, watch) {
  const S = G.S = {
    player, diff, watch, t: 0, hour: 15.5, day: 1, speed: 2, paused: false, over: null,
    side: { R: { money: 450, mor: 60, q: [], cd: {}, buff: {}, vzn: null }, M: { money: 450, mor: 60, q: [], cd: {}, buff: {}, vzn: null } },
    sectors: G.mkSectors(), units: [], cars: [], fx: [], texts: [], zones: [], uid: 1,
    train: null, nextTrain: 25, flags: {}, aiT: { R: 0, M: 0 }, stats: { R: { kills: 0, cars: 0 }, M: { kills: 0, cars: 0 } }, qstats: { R: { fines: 0, morale: 0, hluk: 0 }, M: { fines: 0, morale: 0, hluk: 0 } },
    buildings: [], bstats: { built: { R: {}, M: {} }, destroyed: { R: {}, M: {} }, traps: 0 }, aiB: { R: 6 + rnd() * 4, M: 6 + rnd() * 4 }
  };
  G.rebuildBlocks && G.rebuildBlocks();
  placeCars();
  const hqR = G.hq('R'), hqM = G.hq('M');
  const spawnN = (side, type, n, at) => { for (let i = 0; i < n; i++) G.spawn(side, type, at.x + (rnd() - .5) * 160, at.y + (rnd() - .5) * 160); };
  spawnN('R', 'dom', 6, hqR); spawnN('R', 'scoot', 6, hqR); spawnN('R', 'ars', 1, hqR); spawnN('R', 'drone', 2, hqR);
  spawnN('M', 'dom', 5, hqM); spawnN('M', 'fence', 3, hqM); spawnN('M', 'horse', 2, G.sec('anna')); spawnN('M', 'fire', 1, hqM); spawnN('M', 'realdron', 2, hqM);
  return S;
};

G.spawn = function (side, type, x, y) {
  const T = G.UT[type];
  [x, y] = G.nearestPassablePt(x, y, T.prof);
  const u = { id: G.S.uid++, side, type, x, y, hp: T.hp, path: null, pi: 0, bestD: 1e9, stallT: 0, order: 'idle', tgt: null, cd: rnd(), eng: 0, slow: 0, panic: 0, reveal: 0, burnT: 0, carT: null, home: null, ai: null, hitTrain: 0, face: side === 'R' ? 1 : -1 };
  G.S.units.push(u); return u;
};

// ---------- cars ----------
function placeCars() {
  const S = G.S, minor = G.layers.road_minor.feats;
  let seed = 1234567;
  const rr = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const cnt = { R: 0, M: 0 }, max = 70;
  const ok = [];
  for (let tries = 0; tries < 20000 && (cnt.R < max || cnt.M < max); tries++) {
    const f = minor[(rr() * minor.length) | 0]; if (f.length < 4) continue;
    const i = ((rr() * (f.length / 2 - 1)) | 0) * 2;
    const t = rr(), x0 = f[i], y0 = f[i + 1], x1 = f[i + 2], y1 = f[i + 3];
    const a = Math.atan2(y1 - y0, x1 - x0), side = rr() < .5 ? 1 : -1;
    const x = x0 + (x1 - x0) * t - Math.sin(a) * 6 * side, y = y0 + (y1 - y0) * t + Math.cos(a) * 6 * side;
    const v = G.village(x, y); if (!v || cnt[v] >= max) continue;
    if (ok.some(c => Math.abs(c.x - x) < 30 && Math.abs(c.y - y) < 30)) continue;
    const c = { x, y, a, side: v, st: 0, t: 0, ev: rr() < .3, col: ['#d9d4c8', '#33363b', '#8a1f1f', '#2d4e7a', '#b7b9bb', '#e8e3d0', '#4a6b3a'][(rr() * 7) | 0] };
    ok.push(c); cnt[v]++;
  }
  S.cars = ok;
}

// ---------- helpers ----------
G.night = function (h) { // 0 day .. 1 night  (December: dark ~16:30–07:15)
  h = h ?? G.S.hour;
  const dusk = Math.min(1, Math.max(0, (h - 15.8) / 1.2)), dawn = Math.min(1, Math.max(0, (7.6 - h) / 1.2));
  return Math.max(dusk, dawn);
};
G.rush = h => (h >= 7 && h < 9) || (h >= 15.5 && h < 17.5);
// ---------- nočný kľud (quiet hours 22:00–06:00) ----------
G.quiet = h => { h = h ?? G.S.hour; return h >= 22 || h < 6; };
G.NOISY = new Set(['trac', 'bager', 'cmel', 'fire']);
G.QUIET_WHY = 'Iba počas nočného kľudu (22:00–6:00)';
function qFine(side, amt) {
  const S = G.S, sd = S.side[side];
  if (sd.vzn === 'strict' || !(amt > 0)) return;
  const a = Math.min(sd.money, amt * (sd.vzn === 'ignore' ? 2 : 1));
  sd.money -= a; S.qstats[side].fines += a;
}
function qSleep(side, amt) { if (!(amt > 0)) return; G.mor(side, -amt); G.S.qstats[side].morale += amt; }
// a noisy action by `side` at (x,y): fine for the noisemaker, lost sleep for the enemy village
G.noise = function (side, x, y, fine, enemyMor) {
  if (!G.quiet()) return;
  qFine(side, fine);
  const v = G.village(x, y);
  if (v && v !== side) qSleep(v, enemyMor);
};
G.cost = function (side, type) {
  let c = G.UT[type].cost;
  if (type === 'scoot' && G.owns(side, 'trh')) c *= .7;
  if (G.S.side[side].buff.lidl > 0) c *= .6;
  return Math.round(c);
};
G.canBuild = function (side, type) {
  const T = G.UT[type];
  if (T.side !== '*' && T.side !== side) return 'Iba ' + G.NAME[T.side];
  if (!G.owns(side, side === 'R' ? 'hqR' : 'hqM')) return 'Stratili ste obecný úrad';
  if (T.req && !G.owns(side, T.req)) return 'Vyžaduje: ' + G.sec(T.req).name;
  if (T.max && G.S.units.filter(u => u.side === side && u.type === type).length + G.S.side[side].q.filter(q => q.type === type).length >= T.max) return 'Max. ' + T.max + ' naraz';
  return null;
};
G.CAP = 70;
G.unitCount = side => G.S.units.filter(u => u.side === side).length + G.S.side[side].q.length;
G.queue = function (side, type) {
  const S = G.S, sd = S.side[side];
  if (G.canBuild(side, type) || G.unitCount(side) >= G.CAP) return false;
  const c = G.cost(side, type); if (sd.money < c) return false;
  const bt = G.UT[type].t * G.BUILD;
  sd.money -= c; sd.q.push({ type, t: bt, t0: bt }); return true;
};
G.news = function (text, side, title) { G.S.texts.push({ news: true, text, side, title }); };
G.float = function (x, y, text, col) { G.S.fx.push({ k: 'txt', x, y, text, col: col || '#fff', life: 2.2, t: 0 }); };
G.mor = function (side, d) { const s = G.S.side[side]; s.mor = Math.max(0, Math.min(100, s.mor + d)); };

// ---------- orders ----------
G.order = function (units, x, y, mode) {
  units = units.filter(u => u.hp > 0); if (!units.length) return;
  for (const u of units) u.tgtB = null; // a new order drops a building target (orderAttackB sets it again)
  const byProf = {};
  for (const u of units) (byProf[G.UT[u.type].prof] ||= []).push(u);
  const n = units.length, cols = Math.ceil(Math.sqrt(n)), gap = 34;
  // formation slots around target
  const slots = []; for (let i = 0; i < n; i++) slots.push([x + ((i % cols) - (cols - 1) / 2) * gap, y + (((i / cols) | 0) - (Math.ceil(n / cols) - 1) / 2) * gap]);
  // sort units by angle-ish so slots map nicely
  units.sort((a, b) => (a.x + a.y) - (b.x + b.y));
  const slotOf = new Map(units.map((u, i) => [u, slots[i]]));
  for (const u of units) {
    if (!G.UT[u.type].air) continue;
    const [sx, sy] = n > 1 ? slotOf.get(u) : [x, y];
    u.path = [u.x, u.y, Math.max(20, Math.min(G.W - 20, sx)), Math.max(20, Math.min(G.H - 20, sy))];
    u.pi = 2; u.bestD = 1e9; u.stallT = 0; u.order = mode || 'amove'; u.tgt = null; u.eng = 0; u.carT = null;
  }
  for (const prof in byProf) {
    const us = byProf[prof].filter(u => !G.UT[u.type].air); if (!us.length) continue;
    const ps = G.paths(us.map(u => [u.x, u.y]), x, y, prof);
    us.forEach((u, i) => {
      const p = ps[i]; if (!p) return;
      const [sx, sy] = slotOf.get(u);
      // groups: end at an own formation slot instead of the shared goal point (separation would keep them from ever reaching it)
      if (n > 1) { const [px, py] = G.nearestPassablePt(sx, sy, prof); p[p.length - 2] = px; p[p.length - 1] = py; }
      u.path = p; u.pi = 2; u.bestD = 1e9; u.stallT = 0; u.order = mode || 'amove'; u.tgt = null; u.eng = 0; u.carT = null;
    });
  }
};
G.orderBurn = function (u, car) {
  G.order([u], car.x, car.y, 'move'); u.carT = car;
};
G.stop = function (units) { for (const u of units) { u.path = null; u.order = 'idle'; u.tgt = null; u.carT = null; } };

// ---------- train ----------
function startTrain(special, side) {
  const S = G.S; if (S.train) return false;
  const dir = rnd() < .5 ? 1 : -1;
  const kinds = ['Os 4023 Bratislava – Komárno', 'Os 4024 Komárno – Bratislava', 'R 1834 Žitný ostrov', 'Nákladný vlak Pn 54120'];
  const nm = special ? 'Mimoriadny rýchlik' : kinds[(rnd() * kinds.length) | 0];
  S.train = { s: dir > 0 ? -300 : G.railLen + 300, dir, v: special ? 230 : 170 + rnd() * 40, len: nm.startsWith('Ná') ? 230 : 95, name: nm, hit: new Set(), side };
  G.news((special ? 'Mimoriadny vlak vypravený! ' : '') + nm + ' sa blíži. Na priecestiach bliká červená.', 'T', 'Vlak');
  G.sfx && G.sfx('horn');
  return true;
}
G.startTrain = startTrain;
G.trainBody = function () {
  const tr = G.S.train; if (!tr) return [];
  const pts = [];
  for (let d = 0; d <= tr.len; d += 12) { const s = tr.s - tr.dir * d; if (s >= 0 && s <= G.railLen) pts.push(G.railAt(s)); }
  return pts;
};
function trainStep(dt) {
  const S = G.S;
  if (!S.train) { S.nextTrain -= dt; if (S.nextTrain <= 0) { startTrain(false); S.nextTrain = 30 + rnd() * 30; } return; }
  const tr = S.train; tr.s += tr.dir * tr.v * dt;
  if ((tr.dir > 0 && tr.s - tr.len > G.railLen + 50) || (tr.dir < 0 && tr.s + tr.len < -50)) { S.train = null; return; }
  const body = G.trainBody(); if (!body.length) return;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of body) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  for (const u of S.units) {
    if (u.hp <= 0 || tr.hit.has(u.id) || G.UT[u.type].air || u.x < x0 - 20 || u.x > x1 + 20 || u.y < y0 - 20 || u.y > y1 + 20) continue;
    for (const [x, y] of body) {
      if ((u.x - x) ** 2 + (u.y - y) ** 2 < 15 * 15) {
        tr.hit.add(u.id);
        const T = G.UT[u.type];
        if (rnd() < .27) {
          u.hp *= .6; G.float(u.x, u.y, 'Vyskočil tesne pred zrážkou!', '#ffd23f');
          const a = G.railAt(G.railProject(u.x, u.y)[0])[2] + Math.PI / 2; u.x += Math.cos(a) * 30; u.y += Math.sin(a) * 30;
        } else {
          u.hp = 0; u.killedBy = 'train';
          G.float(u.x, u.y, 'ZRAZIL HO VLAK!', '#ff6b5b');
          for (let k = 0; k < 14; k++) S.fx.push({ k: 'deb', x: u.x, y: u.y, vx: (rnd() - .5) * 140, vy: (rnd() - .5) * 140, life: 1.2, t: 0, col: u.side === 'R' ? '#2f6fd0' : '#c8372d' });
          G.mor(u.side, -1.5);
          if (!S.flags['train_' + u.side]) {
            S.flags['train_' + u.side] = 1;
            G.news(T.n + ' (' + G.NAME[u.side] + ') ' + G.vbu(u.type, { m: 'vošiel', f: 'vošla', p: 'vošli' }) + ' na priecestie na červenú. Vlak nestihol zabrzdiť. Polícia: alkohol vylúčený, rozum tiež.', u.side, 'Zrážka na trati');
          } else G.news('Vlak zrazil jednotku ' + T.n + ' (' + G.NAME[u.side] + ').', u.side);
        }
        break;
      }
    }
  }
}
G.crossingWarn = function (x, y) {
  const tr = G.S.train; if (!tr) return false;
  const [s] = G.railProject(x, y);
  const d = (s - tr.s) * tr.dir;
  return d > -tr.len - 30 && d < 1100;
};

// ---------- decisions ----------
G.useDec = function (side, id, x, y) {
  const S = G.S, sd = S.side[side], d = G.DEC.find(k => k.id === id);
  if (!d || !G.decAvail(side, d) || (sd.cd[id] || 0) > 0 || sd.money < d.cost) return false;
  if (id === 'train' && S.train) return false;
  if (d.quiet && !G.quiet()) { G.lastDecErr = G.QUIET_WHY; return false; }
  sd.money -= d.cost; sd.cd[id] = d.cd;
  const foes = S.units.filter(u => u.side !== side && u.hp > 0);
  const mine = S.units.filter(u => u.side === side && u.hp > 0);
  switch (id) {
    case 'train': startTrain(true, side); break;
    case 'jam':
      S.zones.push({ k: 'jam', side, x, y, r: d.target, t: 25, t0: 25, cars: Array.from({ length: 40 }, () => ({ a: rnd() * 6.28, r: Math.sqrt(rnd()) * d.target * .9, c: ['#d9d4c8', '#33363b', '#8a1f1f', '#2d4e7a', '#b7b9bb'][(rnd() * 5) | 0] })) });
      G.news('Kolóna na I/63 až po Bratislavu. Navigácia ukazuje „+45 min“.', side, 'Zápcha');
      break;
    case 'crack':
      for (const u of foes) if (!G.UT[u.type].air && Math.hypot(u.x - x, u.y - y) < d.target) { u.panic = 4; u.hp -= 18; u.path = null; u.order = 'idle'; u.reveal = Math.max(u.reveal, 3); }
      for (let k = 0; k < 40; k++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * d.target; S.fx.push({ k: 'bang', x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, life: .4 + rnd() * .9, t: -rnd() * 1.2 }); }
      G.sfx && G.sfx('bang');
      G.noise(side, x, y, 40, 1.5);
      G.news('Pred domami lietajú vajcia a delobuchy. Susedia volajú políciu.' + (G.quiet() ? ' A je nočný kľud!' : ''), side, 'Delobuchová noc');
      break;
    case 'cctv':
      S.zones.push({ k: 'cctv', side, x, y, r: d.target, t: 30, t0: 30 });
      let caught = 0;
      for (const u of foes) if (Math.hypot(u.x - x, u.y - y) < d.target) { u.reveal = 30; if (u.type === 'ars') { u.hp -= 30; caught++; } }
      G.news(caught ? 'TV má k dispozícii videozáznam: muž v kapucni krúžil rukou pri čelnom skle a ušiel. Polícia začala trestné stíhanie.' : 'Kamerový záznam: na uliciach len mačka a kuriér.', side, 'Kamerový záznam');
      break;
    case 'charge': sd.buff.charge = 15; G.news('Jazdci z Anna majer vyrážajú. Kopytá dunia po poľných cestách.', side, 'Nájazd'); break;
    case 'boom': {
      const hq = G.hq(side); for (let i = 0; i < 3; i++) G.spawn(side, 'dom', hq.x + (rnd() - .5) * 200, hq.y + (rnd() - .5) * 200);
      sd.money += 40;
      G.news('Kolaudácia ďalšej ulice. Noví susedia z Bratislavy sa hneď prihlásili do hliadky (a poplatok za odpad zaplatili vopred).', side, 'Developerský boom');
      break;
    }
    case 'lidl': sd.buff.lidl = 30; G.news('Akcia v Lidli! Všetko o 40 % lacnejšie, rad až na parkovisko.', side, 'Leták'); break;
    case 'hluk': {
      let n = 0;
      for (const u of foes) if (G.NOISY.has(u.type) && Math.hypot(u.x - x, u.y - y) < d.target) { u.held = 12; u.reveal = Math.max(u.reveal, 12); n++; }
      const foe = other(side);
      if (n) { const a = Math.min(S.side[foe].money, 30); S.side[foe].money -= a; S.qstats[foe].fines += a; }
      S.qstats[side].hluk++;
      S.zones.push({ k: 'hluk', side, x, y, r: d.target, t: 4, t0: 4 });
      G.news(n ? 'Sťažnosť na hluk: hliadka spisuje zápisnicu s ' + n + ' hlučnými jednotkami ' + G.GEN[foe] + '. Pokuta 30 €.' : 'Sťažnosť na hluk: hliadka prišla, nič nepočula a odišla.', side, 'Nočný kľud');
      break;
    }
    case 'gulas': for (const u of mine) u.hp = Math.min(G.UT[u.type].hp, u.hp + G.UT[u.type].hp * .6); G.news('Kotlíkový guláš pre celú armádu. Morálka rastie, kolobežky ťažkú.', side, 'Guláš'); G.mor(side, 2); break;
  }
  return true;
};

// ---------- simulation step ----------
const HC = 120; let hash = new Map();
function rehash() {
  hash = new Map();
  for (const u of G.S.units) { if (u.hp <= 0) continue; const k = ((u.x / HC) | 0) * 1000 + ((u.y / HC) | 0); let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(u); }
}
function near(x, y, r, fn) {
  const x0 = ((x - r) / HC) | 0, x1 = ((x + r) / HC) | 0, y0 = ((y - r) / HC) | 0, y1 = ((y + r) / HC) | 0;
  for (let gx = x0; gx <= x1; gx++) for (let gy = y0; gy <= y1; gy++) { const a = hash.get(gx * 1000 + gy); if (a) for (const u of a) fn(u); }
}
G.near = near;

// can `side` see unit u?
G.visibleTo = function (side, u) {
  if (u.side === side || u.reveal > 0) return true;
  const S = G.S, T = G.UT[u.type], nf = G.night();
  let range = 1e9;
  if (T.stealth) range = T.stealth * (1 - .35 * nf);
  if (T.night && nf > .5) range = 160;
  if (u.type === 'ars' && G.owns(side, 'pol') && Math.hypot(u.x - G.sec('pol').x, u.y - G.sec('pol').y) < 550) return true;
  for (const s of S.sectors) if (s.owner === side && Math.hypot(u.x - s.x, u.y - s.y) < Math.min(range, s.r + 150)) return true;
  for (const b of S.buildings) { const V = G.BT[b.type].vis; if (V && b.done && b.side === side && Math.hypot(u.x - b.x, u.y - b.y) < Math.min(range, V * (1 - .3 * nf))) return true; }
  let seen = false;
  near(u.x, u.y, 430, o => { if (!seen && o.side === side && Math.hypot(o.x - u.x, o.y - u.y) < Math.min(range, G.UT[o.type].vis * (1 - .3 * nf))) seen = true; });
  return seen;
};

function damage(a, b, mult) {
  const A = G.UT[a.type], B = G.UT[b.type], sd = G.S.side[a.side];
  let d = (B.air ? A.atk * (A.aa || 0) : A.atk) * (A.bonus?.[b.type] || 1) * (1 - B.arm) * (mult || 1);
  if (sd.mor < 30) d *= .8;
  if (sd.buff.charge > 0 && (a.type === 'horse' || a.type === 'fence')) d *= 1.5;
  if (sd.buff.soup > 0) d *= 1.2;
  if (a.type === 'scoot' && G.owns(a.side, 'zas')) d *= 1.2;
  b.hp -= d; b.lastHit = a.side;
  if (a.type === 'scoot' && rnd() < .25) { b.slow = 1.5; }
}

function hitB(a, b, mult) {
  const A = G.UT[a.type], B = G.BT[b.type];
  let d = A.atk * (BMUL[a.type] || 1) * (1 - B.arm) * (mult || 1);
  if (G.S.side[a.side].mor < 30) d *= .8;
  b.hp -= d; b.lastHit = a.side;
}
function turretHit(b, o) {
  const B = G.BT[b.type], O = G.UT[o.type];
  o.hp -= (O.air ? B.atk * (B.aa || 0) : B.atk) * (1 - O.arm); o.lastHit = b.side;
  if (o.hp <= 0 && !o.killer) o.killer = 'b:' + b.type;
}
function attackFx(u, x2, y2, tAir) {
  const S = G.S, T = G.UT[u.type];
  if (u.type === 'sokol') S.fx.push({ k: 'bird', x: u.x, y: u.y, x2, y2, life: .5, t: 0 });
  else if (u.type === 'fire' && tAir) S.fx.push({ k: 'water', x: u.x, y: u.y, x2, y2, life: .45, t: 0 });
  else if (u.type === 'drone') S.fx.push({ k: 'egg', x: u.x, y: u.y, x2, y2, life: .45, t: 0 });
  else if (T.rng > 50) S.fx.push({ k: u.type === 'scoot' ? (rnd() < .5 ? 'egg' : 'crk') : 'shot', x: u.x, y: u.y, x2, y2, life: .45, t: 0 });
  else S.fx.push({ k: 'clash', x: (u.x + x2) / 2, y: (u.y + y2) / 2, life: .3, t: 0 });
}
// cmel spray: ground units and buildings around (x, y)
function splashAt(u, x, y, skipU, skipB) {
  const S = G.S, T = G.UT[u.type];
  near(x, y, T.splash, o => {
    if (o === skipU || o.side === u.side || o.hp <= 0 || G.UT[o.type].air || Math.hypot(o.x - x, o.y - y) > T.splash) return;
    damage(u, o, .7); o.slow = Math.max(o.slow, 1.5); S.splashHits = (S.splashHits || 0) + 1;
    if (o.hp <= 0 && !o.killer) o.killer = u.type;
  });
  for (const b of S.buildings) if (b !== skipB && b.side !== u.side && Math.hypot(b.x - x, b.y - y) < T.splash + G.bRad(b)) hitB(u, b, .7);
  S.fx.push({ k: 'spray', x, y, r: T.splash, life: .9, t: 0 });
}
// a ground unit ran into a barricade: re-path (at most once a second)
function blockedRepath(u) {
  const S = G.S;
  if (S.t - (u.repT ?? -9) < 1) return;
  u.repT = S.t;
  const fx = u.path[u.path.length - 2], fy = u.path[u.path.length - 1], old = u.path, tb = u.tgtB;
  G.order([u], fx, fy, u.order === 'idle' ? 'amove' : u.order);
  u.tgtB = tb;
  if (u.path === old) { u.path = null; u.order = 'idle'; }
}
function buildingsStep(dt) {
  const S = G.S; let reblock = false;
  for (const b of S.buildings) {
    const B = G.BT[b.type];
    b.reveal = Math.max(0, (b.reveal || 0) - dt);
    if (!b.done) {
      b.prog = Math.min(1, b.prog + dt / B.t); b.hp = Math.min(B.hp, b.hp + B.hp * .7 * dt / B.t);
      if (b.prog >= 1) {
        b.done = true;
        if (B.block) {
          G.block(b.x, b.y, B.block);
          for (const u of S.units) if (!G.UT[u.type].air && G.terrain(u.x, u.y) === 7) { const p = G.nearestPassablePt(u.x, u.y, G.UT[u.type].prof); u.x = p[0]; u.y = p[1]; }
        }
      }
      continue;
    }
    if (B.detect) near(b.x, b.y, B.detect, o => { if (o.side !== b.side && Math.hypot(o.x - b.x, o.y - b.y) < B.detect) o.reveal = Math.max(o.reveal, .5); });
    if (B.heal) near(b.x, b.y, 200, o => { if (o.side === b.side && !G.UT[o.type].air && Math.hypot(o.x - b.x, o.y - b.y) < 200) o.hp = Math.min(G.UT[o.type].hp, o.hp + B.heal * dt); });
    if (B.trap) {
      let fire = false;
      near(b.x, b.y, 35, o => { if (!fire && o.side !== b.side && o.hp > 0 && !G.UT[o.type].air && Math.hypot(o.x - b.x, o.y - b.y) < 35) fire = true; });
      if (fire) {
        near(b.x, b.y, 90, o => {
          if (o.side === b.side || o.hp <= 0 || G.UT[o.type].air || Math.hypot(o.x - b.x, o.y - b.y) > 90) return;
          o.hp -= 35; o.lastHit = b.side; if (o.hp <= 0 && !o.killer) o.killer = 'b:pasca';
          o.panic = 3; o.path = null; o.order = 'idle'; o.reveal = Math.max(o.reveal, 3);
        });
        for (let k = 0; k < 14; k++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 90; S.fx.push({ k: 'bang', x: b.x + Math.cos(a) * r, y: b.y + Math.sin(a) * r, life: .4 + rnd() * .7, t: -rnd() * .5 }); }
        G.sfx && G.sfx('bang');
        G.noise(b.side, b.x, b.y, 10, .5);
        G.float(b.x, b.y, 'Delobuchová pasca!', '#ffd23f');
        b.gone = true; S.bstats.traps++;
      }
      continue;
    }
    if (B.atk) {
      b.cd -= dt;
      if (b.cd <= 0) {
        let tgt = null, bd = B.rng;
        near(b.x, b.y, B.rng, o => {
          if (o.side === b.side || o.hp <= 0) return;
          if (G.UT[o.type].air && !(B.aa > 0)) return;
          const d = Math.hypot(o.x - b.x, o.y - b.y); if (d < bd && G.visibleTo(b.side, o)) { bd = d; tgt = o; }
        });
        if (tgt) {
          b.cd = B.rate; b.reveal = 2; turretHit(b, tgt);
          if (b.type === 'vajco') G.noise(b.side, b.x, b.y, 1, 0);
          S.fx.push({ k: b.type === 'delo' ? 'water' : 'egg', x: b.x, y: b.y, x2: tgt.x, y2: tgt.y, life: .45, t: 0 });
        }
      }
    }
  }
  // destroyed buildings
  for (const b of S.buildings) {
    if (b.gone || b.hp > 0) continue;
    b.gone = true;
    S.fx.push({ k: 'puff', x: b.x, y: b.y, life: 1, t: 0, bt: b.type, side: b.side });
    for (let k = 0; k < 12; k++) S.fx.push({ k: 'deb', x: b.x, y: b.y, vx: (rnd() - .5) * 110, vy: (rnd() - .5) * 110, life: 1, t: 0, col: '#6b5a44' });
    G.mor(b.side, -.3);
    const st = S.bstats.destroyed[b.side]; st[b.type] = (st[b.type] || 0) + 1;
    G.float(b.x, b.y, G.BT[b.type].n + ' zničená', '#ffb0a0');
    if (b.done && G.BT[b.type].block) reblock = true;
  }
  if (S.buildings.some(b => b.gone)) S.buildings = S.buildings.filter(b => !b.gone);
  if (reblock) G.rebuildBlocks();
}

G.step = function (dt) {
  const S = G.S; if (S.over) return;
  S.t += dt;
  S.hour += dt / 8; // 1 h = 8 s
  if (S.hour >= 24) { S.hour -= 24; S.day++; }
  const nf = G.night();
  rehash();
  // per side economy
  for (const side of ['R', 'M']) {
    const sd = S.side[side];
    let inc = side === 'M' ? 2.7 : 1.6;
    for (const s of S.sectors) if (s.owner === side) inc += s.inc;
    inc += S.cars.filter(c => c.side === side && c.st === 0).length * .02;
    inc *= G.ECON;
    if (S.diff !== undefined && side !== S.player && !S.watch) inc *= [0.8, 1, 1.3][S.diff];
    sd.inc = inc; sd.money += inc * dt;
    for (const k in sd.cd) sd.cd[k] = Math.max(0, sd.cd[k] - dt);
    for (const k in sd.buff) sd.buff[k] = Math.max(0, sd.buff[k] - dt);
    // production
    for (let i = 0; i < Math.min(G.LINES, sd.q.length); i++) sd.q[i].t -= dt;
    for (let i = 0; i < Math.min(G.LINES, sd.q.length);) {
      const q = sd.q[i];
      if (q.t > 0) { i++; continue; }
      sd.q.splice(i, 1);
      const hq = G.hq(side);
      if (hq.owner === side) {
        let at = hq;
        if (sd.rally) {
          const ch = S.buildings.filter(b => b.side === side && b.done && G.BT[b.type].base).sort((a, b) => dist(a, sd.rally) - dist(b, sd.rally))[0];
          if (ch && dist(ch, sd.rally) < dist(hq, sd.rally)) at = ch;
        }
        const u = G.spawn(side, q.type, at.x + (rnd() - .5) * (at === hq ? 120 : 70), at.y + (rnd() - .5) * (at === hq ? 120 : 70));
        if (sd.rally) G.order([u], sd.rally.x + (rnd() - .5) * 60, sd.rally.y + (rnd() - .5) * 60);
      } else sd.money += G.UT[q.type].cost * .5;
    }
    // morale drift
    const hqOwn = G.hq(side).owner === side;
    if (!hqOwn) G.mor(side, -1.2 * dt);
    else G.mor(side, .04 * dt);
    for (const s of S.sectors) if (s.home === side && s.owner && s.owner !== side) G.mor(side, -.12 * dt);
  }
  // zones
  for (const z of S.zones) z.t -= dt;
  S.zones = S.zones.filter(z => z.t > 0);
  buildingsStep(dt);
  // units
  for (const u of S.units) { u.held = Math.max(0, (u.held || 0) - dt); if (u.held > 0) { u._hx = u.x; u._hy = u.y; } }
  const speedFast = { R: G.owns('R', 'strk') ? 1.12 : 1, M: G.owns('M', 'strk') ? 1.12 : 1 };
  const dlc = G.sec('dlc'), lidl = G.sec('lidl');
  for (const u of S.units) {
    const T = G.UT[u.type]; if (u.hp <= 0) continue;
    if (T.detect) near(u.x, u.y, T.detect, o => { if (o.side !== u.side && Math.hypot(o.x - u.x, o.y - u.y) < T.detect) o.reveal = Math.max(o.reveal, .5); });
    if (T.heal) {
      near(u.x, u.y, 170, o => { if (o.side === u.side && !G.UT[o.type].air && Math.hypot(o.x - u.x, o.y - u.y) < 170) o.hp = Math.min(G.UT[o.type].hp, o.hp + T.heal * dt); });
      u.steamT = (u.steamT || 0) - dt;
      if (u.steamT <= 0) { u.steamT = 1.5; S.fx.push({ k: 'steam', x: u.x, y: u.y, vx: 0, vy: -12, life: 1.6, t: 0 }); }
    }
  }
  for (const u of S.units) {
    if (u.hp <= 0) continue;
    const T = G.UT[u.type];
    u.cd -= dt; u.slow = Math.max(0, u.slow - dt); u.panic = Math.max(0, u.panic - dt); u.reveal = Math.max(0, u.reveal - dt);
    // healing auras
    const hqR = G.sec('hqR'), nk = G.sec('nk');
    if (u.side === 'R' && hqR.owner === 'R' && Math.hypot(u.x - hqR.x, u.y - hqR.y) < 500) u.hp = Math.min(T.hp, u.hp + 3 * dt);
    if (nk.owner === u.side && Math.hypot(u.x - nk.x, u.y - nk.y) < 400) u.hp = Math.min(T.hp, u.hp + 2 * dt);
    if (u.type === 'ars' && G.owns('M', 'pol') && Math.hypot(u.x - G.sec('pol').x, u.y - G.sec('pol').y) < 550) u.hp -= 2 * dt;
    // targeting
    let tgt = null, best = 1e9, bestSc = 1e9;
    if (T.atk > 0 && u.panic <= 0) {
      const R = Math.max(T.rng, u.order === 'idle' ? 230 : u.order === 'amove' ? 150 : T.rng);
      near(u.x, u.y, R, o => {
        if (o.side === u.side || o.hp <= 0) return;
        const oAir = G.UT[o.type].air;
        if (oAir && !(T.aa > 0)) return;
        if (!G.visibleTo(u.side, o)) return;
        const d = Math.hypot(o.x - u.x, o.y - u.y);
        const sc = d - (oAir && T.aa > 1.5 ? 400 : 0);
        if (d < R && sc < bestSc) { bestSc = sc; best = d; tgt = o; }
      });
    }
    // building targets: an explicit target first, otherwise the nearest visible enemy building when no unit is in range
    let tb = null, bd = 1e9;
    if (T.atk > 0 && u.panic <= 0) {
      if (u.tgtB && (u.tgtB.gone || u.tgtB.hp <= 0)) u.tgtB = null;
      if (u.tgtB) { tb = u.tgtB; bd = Math.hypot(tb.x - u.x, tb.y - u.y) - G.bRad(tb); }
      else if (S.buildings.length && (!tgt || best > T.rng)) {
        const RB = u.order === 'idle' && !u.path ? Math.max(T.rng, 230) : T.rng + 20;
        for (const b of S.buildings) {
          if (b.side === u.side || b.gone) continue;
          const d = Math.hypot(b.x - u.x, b.y - u.y) - G.bRad(b);
          if (d < RB && d < bd && G.visibleB(u.side, b)) { bd = d; tb = b; }
        }
      }
    }
    // fire fighting
    if (T.fireman) {
      for (const c of S.cars) if (c.st === 1 && Math.hypot(c.x - u.x, c.y - u.y) < 45) { c.t -= dt * 3.5; c.ext = (c.ext || 0) + dt; if (c.ext > 2.5) { c.st = 0; c.t = 0; c.ext = 0; G.float(c.x, c.y, 'Uhasené', '#9fe0ff'); } }
    }
    // arson
    if (u.type === 'ars') {
      if (!u.carT) {
        // auto: nearest enemy car within 60 m when idle
        if (u.order === 'idle') for (const c of S.cars) if (c.side !== u.side && c.st === 0 && Math.hypot(c.x - u.x, c.y - u.y) < 60) { u.carT = c; break; }
      }
      if (u.carT) {
        const c = u.carT;
        if (c.st !== 0) u.carT = null;
        else if (Math.hypot(c.x - u.x, c.y - u.y) < 14) {
          u.path = null; u.burnT += dt;
          if (u.burnT > 2.2) { u.burnT = 0; u.carT = null; u.order = 'idle'; ignite(c, u.side); if (nf < .5 && rnd() < .5) { u.reveal = 20; G.float(u.x, u.y, 'Videli ho susedia!', '#ffd23f'); } }
        } else if (!u.path) G.order([u], c.x, c.y, 'move'), u.carT = c;
      } else u.burnT = 0;
    }
    // engagement / movement
    let moving = !!u.path;
    const useB = tb && (u.tgtB || !tgt || best > T.rng) && (bd <= T.rng || !tgt || u.tgtB);
    if (useB) {
      if (bd <= T.rng) {
        if (u.order !== 'move') moving = false;
        if (u.cd <= 0) {
          u.cd = T.rate; hitB(u, tb);
          if (T.splash) splashAt(u, tb.x, tb.y, null, tb); else attackFx(u, tb.x, tb.y, false);
        }
        u.face = tb.x >= u.x ? 1 : -1;
      } else if (u.order !== 'move' && !u.path) {
        // walk up to the building (straight; never into water or barricades)
        const sp = T.spd * G.PACE * (T.air ? 1 : G.speedAt(u.x, u.y, T.prof)) * (u.slow > 0 ? .5 : 1);
        const k = Math.min(1, sp * dt / Math.max(1, bd)), nx = u.x + (tb.x - u.x) * k * .9, ny = u.y + (tb.y - u.y) * k * .9;
        if (T.air || G.speedAt(nx, ny, T.prof) > 0) { u.x = nx; u.y = ny; }
        else if (u.tgtB && S.t - (u.repT ?? -9) > 1) { u.repT = S.t; G.order([u], tb.x, tb.y, 'amove'); u.tgtB = u.path ? tb : null; }
        u.face = tb.x >= u.x ? 1 : -1;
      }
    } else if (tgt) {
      const d = best;
      if (d <= T.rng) {
        if (u.order !== 'move') moving = false;
        if (u.cd <= 0) {
          u.cd = T.rate; damage(u, tgt);
          const tAir = G.UT[tgt.type].air;
          if (T.splash) { tgt.slow = Math.max(tgt.slow, 1.5); splashAt(u, tgt.x, tgt.y, tgt, null); }
          else attackFx(u, tgt.x, tgt.y, tAir);
          if (tgt.hp <= 0 && !tgt.killer) tgt.killer = u.type;
        }
        u.face = tgt.x >= u.x ? 1 : -1;
      } else if ((u.order === 'idle' && !u.path) || u.order === 'amove') {
        // chase (attack-move leaves its path for a moment, then resumes it); never step into water
        moving = false;
        const sp = T.spd * G.PACE * (T.air ? 1 : G.speedAt(u.x, u.y, T.prof)) * (u.slow > 0 ? .5 : 1);
        const k = Math.min(1, sp * dt / d), nx = u.x + (tgt.x - u.x) * k * .9, ny = u.y + (tgt.y - u.y) * k * .9;
        if (T.air || G.speedAt(nx, ny, T.prof) > 0) { u.x = nx; u.y = ny; if (u.path) u.chased = true; } else moving = !!u.path;
        u.face = tgt.x >= u.x ? 1 : -1;
      }
    }
    if (u.panic > 0) {
      // flee away from nearest foe / random
      const a = (u.id * 2.4 + S.t) % 6.28; const sp = T.spd * .7 * G.PACE;
      const nx = u.x + Math.cos(a) * sp * dt, ny = u.y + Math.sin(a) * sp * dt;
      if (G.speedAt(nx, ny, T.prof) > 0) { u.x = nx; u.y = ny; }
      continue;
    }
    if (moving && u.path && u.chased && u.order !== 'idle') {
      // left the path to chase someone: re-path to the destination so we don't walk straight through water
      u.chased = false;
      const fx = u.path[u.path.length - 2], fy = u.path[u.path.length - 1], tb0 = u.tgtB;
      G.order([u], fx, fy, u.order); u.tgtB = tb0;
    }
    if (moving && u.path) {
      let sp;
      if (T.air) sp = T.spd * G.PACE * speedFast[u.side] * (u.slow > 0 ? .5 : 1) * (G.NOISY.has(u.type) && S.side[u.side].vzn === 'strict' && G.quiet() ? .6 : 1);
      else {
        sp = T.spd * G.PACE * G.speedAt(u.x, u.y, T.prof) * speedFast[u.side];
        if (G.rush(S.hour) && G.terrain(u.x, u.y) === 4) sp *= .55;
        if (u.slow > 0) sp *= .5;
        if (S.side[u.side].buff.charge > 0 && (u.type === 'horse' || u.type === 'fence')) sp *= 1.6;
        if (T.night) sp *= 1 + .25 * nf;
        if (G.NOISY.has(u.type) && S.side[u.side].vzn === 'strict' && G.quiet()) sp *= .6;
        // Trvalý pobyt, prosím: Dunajská Lužná slows everyone who doesn't hold it
        if (dlc.owner !== u.side && (Math.hypot(u.x - dlc.x, u.y - dlc.y) < dlc.r || Math.hypot(u.x - lidl.x, u.y - lidl.y) < lidl.r)) sp *= .85;
        for (const z of S.zones) if (z.k === 'jam' && z.side !== u.side && Math.hypot(u.x - z.x, u.y - z.y) < z.r) sp *= .25;
      }
      if (!(sp > 0)) sp = 5;
      let step = sp * dt;
      while (step > 0 && u.path) {
        const tx = u.path[u.pi], ty = u.path[u.pi + 1];
        const dx = tx - u.x, dy = ty - u.y, d = Math.hypot(dx, dy);
        if (Math.abs(dx) > .5) u.face = dx > 0 ? 1 : -1;
        // barricade ahead (only class 7 is dynamic; static terrain is already respected by the path)
        if (!T.air) {
          const k = Math.min(1, step / (d || 1));
          if (G.terrain(u.x + dx * k, u.y + dy * k) === 7 && G.terrain(u.x, u.y) !== 7) {
            // slide along the barricade edge (paths hug cell corners); re-path when both axes are blocked
            const mv = Math.min(step, d), ok = (x, y) => G.speedAt(x, y, T.prof) > 0;
            const ax = [[Math.sign(dx) * mv, 0, Math.abs(dx)], [0, Math.sign(dy) * mv, Math.abs(dy)]].sort((a, b) => b[2] - a[2]);
            const sl = ax.find(([sx, sy, m]) => m > 1 && ok(u.x + sx, u.y + sy));
            if (sl && (u.slideT = (u.slideT || 0) + dt) < 4) { u.x += sl[0]; u.y += sl[1]; }
            else { u.slideT = 0; blockedRepath(u); }
            break;
          }
          u.slideT = 0;
        }
        // stall guard: crowding/separation can keep a unit from touching its waypoint; accept it after 2.5 s without progress
        if (d < u.bestD - .5) { u.bestD = d; u.stallT = 0; } else u.stallT += dt;
        if (d <= step || (u.stallT > 2.5 && d < 45)) {
          if (d <= step) { u.x = tx; u.y = ty; step -= d; } else step = 0;
          u.pi += 2; u.bestD = 1e9; u.stallT = 0;
          if (u.pi >= u.path.length) { u.path = null; u.order = 'idle'; }
        } else { u.x += dx / d * step; u.y += dy / d * step; step = 0; }
      }
    }
  }
  // held units (zápisnica) stay put; noisy units during quiet hours pay fines / wake the neighbours
  const quiet = G.quiet();
  for (const u of S.units) {
    if (u.held > 0 && u._hx !== undefined) { u.x = u._hx; u.y = u._hy; }
    if (!G.NOISY.has(u.type) || u.hp <= 0) { u._px = undefined; continue; }
    const moved = u._px !== undefined && Math.hypot(u.x - u._px, u.y - u._py) > .2;
    u._px = u.x; u._py = u.y; u.noisy = quiet && moved && S.side[u.side].vzn !== 'strict';
    if (!u.noisy) continue;
    qFine(u.side, .5 * dt);
    if ((u.vilT = (u.vilT || 0) - dt) <= 0) { u.vilT = .5; u.vil = G.village(u.x, u.y); }
    if (u.vil === u.side) qSleep(u.side, .03 * dt);
    else if (u.vil) qSleep(u.vil, .05 * dt);
  }
  // air units hover gently when idle and stay on the map
  for (const u of S.units) {
    if (u.hp <= 0 || !G.UT[u.type].air) continue;
    if (!u.path) { u.x += Math.cos(S.t * .9 + u.id) * 6 * dt; u.y += Math.sin(S.t * 1.1 + u.id * 1.7) * 6 * dt; }
    u.x = Math.max(20, Math.min(G.W - 20, u.x)); u.y = Math.max(20, Math.min(G.H - 20, u.y));
  }
  // separation (ground with ground, air with air)
  for (const u of S.units) {
    if (u.hp <= 0) continue;
    const ua = !!G.UT[u.type].air;
    near(u.x, u.y, 18, o => {
      if (o === u || o.side !== u.side || !!G.UT[o.type].air !== ua) return;
      const dx = u.x - o.x, dy = u.y - o.y, d = Math.hypot(dx, dy) || .01;
      if (d < 18) { const p = (18 - d) * .25; const nx = u.x + dx / d * p, ny = u.y + dy / d * p; if (ua || G.speedAt(nx, ny, G.UT[u.type].prof) > 0) { u.x = nx; u.y = ny; } }
    });
  }
  // deaths
  for (const u of S.units) if (u.hp <= 0 && !u.dead) {
    u.dead = true;
    if (u.killedBy !== 'train') { G.mor(u.side, -.4); if (u.lastHit) S.stats[u.lastHit].kills++; S.fx.push({ k: 'puff', x: u.x, y: u.y, life: .8, t: 0, ut: u.type, side: u.side }); }
  }
  S.units = S.units.filter(u => !u.dead);
  // cars burning
  for (const c of S.cars) {
    if (c.st !== 1) continue;
    c.t -= dt;
    if (rnd() < dt * 6) S.fx.push({ k: 'smoke', x: c.x + (rnd() - .5) * 4, y: c.y, vx: 6 + rnd() * 6, vy: -10 - rnd() * 8, life: 3 + rnd() * 2, t: 0 });
    if (rnd() < dt * .06) for (const o of S.cars) if (o.st === 0 && Math.hypot(o.x - c.x, o.y - c.y) < 16) { ignite(o, null); break; }
    if (c.t <= 0) { c.st = 2; G.float(c.x, c.y, 'Vyhorené', '#ccc'); }
  }
  trainStep(dt);
  // sectors capture
  for (const s of S.sectors) {
    let r = 0, m = 0;
    near(s.x, s.y, s.r, u => { if (u.type === 'ars' || G.UT[u.type].air || Math.hypot(u.x - s.x, u.y - s.y) > s.r) return; if (u.side === 'R') r++; else m++; });
    s.contest = r && m ? 1 : 0;
    const old = s.owner;
    if (r && !m) s.prog = Math.min(100, s.prog + (6 + 3 * Math.min(r, 6)) * G.CAPRATE * dt);
    else if (m && !r) s.prog = Math.max(-100, s.prog - (6 + 3 * Math.min(m, 6)) * G.CAPRATE * dt);
    else if (!r && !m && s.owner) s.prog += (s.owner === 'R' ? 1 : -1) * 2 * dt, s.prog = Math.max(-100, Math.min(100, s.prog));
    if (s.prog >= 100) s.owner = 'R'; else if (s.prog <= -100) s.owner = 'M';
    else if ((s.owner === 'R' && s.prog <= 0) || (s.owner === 'M' && s.prog >= 0)) s.owner = null;
    if (old !== s.owner) {
      S.terrDirty = true;
      if (s.owner) {
        G.mor(s.owner, s.hq ? 8 : 3);
        if (old) G.mor(old, s.hq ? -12 : -4);
        G.news(G.NAME[s.owner] + ' ' + G.vb(s.owner, 'obsadil') + ' sektor ' + s.name + '. Superschopnosť: ' + s.pw + '.', s.owner, 'Sektor');
      } else if (old) G.news(G.NAME[old] + ' ' + G.vb(old, 'stratil') + ' kontrolu nad sektorom ' + s.name + '.', old);
    }
  }
  // effects
  for (const f of S.fx) { f.t += dt; if (f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; } }
  S.fx = S.fx.filter(f => f.t < f.life);
  // rush hour news
  const rh = G.rush(S.hour);
  if (rh && !S.rushOn) G.news(S.hour < 12 ? 'Ranná špička: kolóna na I/63 do Bratislavy. Hlavné cesty sú pomalé.' : 'Poobedná špička: všetci idú z Bratislavy domov naraz.', 'T', 'Doprava');
  S.rushOn = rh;
  // victory
  for (const side of ['R', 'M']) if (S.side[side].mor < 0.5 && !S.over) {
    S.over = other(side);
  }
  G.events && G.events(dt);
  G.ai(dt);
};

function ignite(c, by) {
  const S = G.S;
  c.st = 1; c.t = 28; c.ext = 0;
  S.stats[by || other(c.side)].cars++;
  G.mor(c.side, -1.6);
  S.side[c.side].money = Math.max(0, S.side[c.side].money - 12);
  for (let k = 0; k < 10; k++) S.fx.push({ k: 'spark', x: c.x, y: c.y, vx: (rnd() - .5) * 50, vy: -rnd() * 50, life: .7, t: 0 });
  if (by) G.flagEvent && G.flagEvent('carBurn', c);
}
G.ignite = ignite;

// ---------- AI ----------
const AIW = {
  R: [['scoot', 30], ['dom', 18], ['drone', 14], ['sokol', 8], ['divers', 8], ['kotlik', 5], ['trac', 10], ['ars', 7], ['cmel', 8]],
  M: [['dom', 18], ['fence', 16], ['horse', 10], ['police', 12], ['realdron', 10], ['trac', 9], ['bager', 10], ['fire', 5], ['cmel', 10]]
};
function pickW(list) { const tot = list.reduce((a, b) => a + b[1], 0); let r = rnd() * tot; for (const [k, w] of list) { if ((r -= w) <= 0) return k; } return list[0][0]; }
G.ai = function (dt) {
  const S = G.S;
  for (const side of ['R', 'M']) {
    if (side === S.player && !S.watch) continue;
    S.aiB[side] -= dt;
    if (S.aiB[side] <= 0) S.aiB[side] = aiBuild(side);
    S.aiT[side] -= dt; if (S.aiT[side] > 0) continue;
    S.aiT[side] = 1.6 + rnd() * .6;
    aiThink(side);
  }
};
// AI construction: every 8–12 s pick a building + spot, then hold that much money back from unit production until it's placed
function aiBuild(side) {
  const S = G.S, sd = S.side[side], foe = other(side), next = () => 8 + rnd() * 4;
  const tryAt = (type, x, y, jit) => { for (let i = 0; i < 10; i++) { const px = x + (rnd() - .5) * jit, py = y + (rnd() - .5) * jit; if (!G.canPlace(side, type, px, py)) return G.build(side, type, px, py); } return false; };
  if (sd.bplan) {
    const p = sd.bplan;
    if (S.t - p.t0 > 20) { sd.bplan = null; return next(); }
    if (sd.money < G.BT[p.type].cost) return 1.5;
    tryAt(p.type, p.x, p.y, p.jit); sd.bplan = null; return next();
  }
  if (S.buildings.filter(b => b.side === side).length >= Math.min(14, 4 + S.t / 60)) return next();
  const ehq = G.hq(foe), hq = G.hq(side);
  const owned = S.sectors.filter(s => s.owner === side); if (!owned.length) return next();
  const byFront = owned.slice().sort((a, b) => dist(a, ehq) - dist(b, ehq)), front = byFront[0];
  const dir = s => { const dx = ehq.x - s.x, dy = ehq.y - s.y, L = Math.hypot(dx, dy) || 1; return [dx / L, dy / L]; };
  const r = rnd(), [fx, fy] = dir(front);
  let plan = null;
  if (r < .40) plan = { type: side === 'R' ? 'vajco' : 'delo', x: front.x + fx * 90, y: front.y + fy * 90, jit: 120 };
  else if (r < .65) plan = { type: 'barik', x: front.x + fx * 150, y: front.y + fy * 150, jit: 80 };
  else if (r < .80) {
    const fwd = owned.filter(s => s.home !== side).sort((a, b) => dist(a, ehq) - dist(b, ehq))[0];
    if (fwd && S.buildings.filter(b => b.side === side && b.type === 'chatka').length < 3) plan = { type: 'chatka', x: fwd.x, y: fwd.y, jit: 150 };
  } else if (r < .90) plan = { type: 'posed', x: front.x + fx * 120, y: front.y + fy * 120, jit: 150 };
  else if (side === 'R') {
    const s = byFront[(rnd() * Math.min(3, byFront.length)) | 0], [dx, dy] = dir(s);
    plan = { type: 'pasca', x: s.x + dx * 120, y: s.y + dy * 120, jit: 60 };
    // walk the enemy's likely route (enemy HQ -> sector) back from the sector centre and pick a road point 60–220 m out
    const p = G.paths([[ehq.x, ehq.y]], s.x, s.y, 'foot')[0];
    if (p) { const pts = [];
      for (let i = 2; i < p.length; i += 2) { const L = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); for (let k = 0; k < L; k += 20) { const x = p[i - 2] + (p[i] - p[i - 2]) * k / L, y = p[i - 1] + (p[i + 1] - p[i - 1]) * k / L, d = Math.hypot(x - s.x, y - s.y); if (d > 60 && d < 220) pts.push([x, y]); } }
      if (pts.length) { const q = pts[(rnd() * pts.length) | 0]; plan = { type: 'pasca', x: q[0], y: q[1], jit: 20 }; } }
  } else {
    const dev = G.sec('dev'), at = rnd() < .5 || dev.owner !== 'M' ? hq : dev;
    plan = { type: 'kamera', x: at.x, y: at.y, jit: 300 };
  }
  if (!plan) return next();
  plan.t0 = S.t; sd.bplan = plan;
  return .5;
}
function aiThink(side) {
  const S = G.S, sd = S.side[side], foe = other(side);
  // forward spawning: rally at the most forward finished chatka
  { const ehq = G.hq(foe); const ch = S.buildings.filter(b => b.side === side && b.done && G.BT[b.type].base).sort((a, b) => dist(a, ehq) - dist(b, ehq))[0]; sd.rally = ch ? { x: ch.x, y: ch.y } : null; }
  const mine = S.units.filter(u => u.side === side);
  const foes = S.units.filter(u => u.side === foe);
  // production
  if (sd.q.length < G.LINES + 1 && G.unitCount(side) < G.CAP) {
    const foeAir = foes.filter(u => G.UT[u.type].air).length;
    let list = AIW[side].map(([k, w]) => [k, w + (foeAir >= 3 ? ({ sokol: 22, realdron: 12, police: 12, fire: 4 })[k] || 0 : 0)]).filter(([k]) => !G.canBuild(side, k));
    if (side === 'M' && S.cars.some(c => c.side === 'M' && c.st === 1) && !mine.some(u => u.type === 'fire')) list = [['fire', 1]];
    // pick a unit and save up for it (re-rolling every tick would bias towards the cheapest units)
    if (sd.want && (G.canBuild(side, sd.want) || !list.some(([k]) => k === sd.want) || (sd.wantT = (sd.wantT || 0) + 1) > 15)) sd.want = null;
    if (list.length === 1 && list[0][0] === 'fire') sd.want = 'fire';
    if (!sd.want && list.length) { sd.want = pickW(list); sd.wantT = 0; }
    const hold = sd.bplan ? G.BT[sd.bplan.type].cost : 0;
    if (sd.want && sd.money >= G.cost(side, sd.want) + (sd.q.length ? 40 : 0) + hold && G.queue(side, sd.want)) sd.want = null;
  }
  // decisions
  const can = id => { const d = G.DEC.find(x => x.id === id); return G.decAvail(side, d) && !(sd.cd[id] > 0) && sd.money >= d.cost; };
  const vis = foes.filter(u => G.visibleTo(side, u));
  const cluster = (r, min) => { let best = null, bn = 0; for (const u of vis) { let n = 0; for (const o of vis) if (Math.hypot(o.x - u.x, o.y - u.y) < r) n++; if (n > bn) { bn = n; best = u; } } return bn >= min ? best : null; };
  if (can('train') && !S.train && foes.filter(u => G.railProject(u.x, u.y)[1] < 120).length >= 2) G.useDec(side, 'train');
  if (G.quiet()) {
    // nočný kľud: pick a VZN policy once, complain about enemy noise in own territory, wake up the enemy village (R)
    if (!sd.vzn) sd.vzn = mine.filter(u => G.NOISY.has(u.type)).length <= 2 ? 'strict' : 'ignore';
    if (can('hluk')) {
      const loud = vis.filter(u => G.NOISY.has(u.type) && (G.village(u.x, u.y) === side || S.sectors.some(s => s.owner === side && Math.hypot(u.x - s.x, u.y - s.y) < s.r + 300)));
      for (const u of loud) if (loud.filter(o => Math.hypot(o.x - u.x, o.y - u.y) < 380).length >= 2) { G.useDec(side, 'hluk', u.x, u.y); break; }
    }
    if (side === 'R' && can('crack') && sd.money > 110) {
      const inV = vis.filter(u => G.village(u.x, u.y) === foe);
      for (const u of inV) if (inV.filter(o => Math.hypot(o.x - u.x, o.y - u.y) < 200).length >= 2) { G.useDec(side, 'crack', u.x, u.y); break; }
    }
  }
  if (can('crack')) { const c = cluster(200, 3); if (c) G.useDec(side, 'crack', c.x, c.y); }
  if (can('jam')) { const c = cluster(280, 3); if (c && c.path) G.useDec(side, 'jam', c.x, c.y); }
  if (can('cctv')) { const c = S.cars.find(c => c.side === side && c.st === 1); if (c) G.useDec(side, 'cctv', c.x, c.y); }
  if (can('boom')) G.useDec(side, 'boom');
  if (can('lidl') && sd.money > 120) G.useDec(side, 'lidl');
  if (can('gulas') && mine.length > 4 && mine.reduce((a, u) => a + u.hp / G.UT[u.type].hp, 0) / mine.length < .6) G.useDec(side, 'gulas');
  // special units
  for (const u of mine) {
    if (u.type === 'ars' && !u.carT && !u.path) {
      if (G.night() > .4 || rnd() < .15) {
        const cars = S.cars.filter(c => c.side === foe && c.st === 0);
        if (cars.length) { cars.sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y)); G.orderBurn(u, cars[(rnd() * Math.min(5, cars.length)) | 0]); }
      }
    }
    if (u.type === 'fire') {
      const c = S.cars.filter(c => c.st === 1).sort((a, b) => Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y))[0];
      if (c && Math.hypot(c.x - u.x, c.y - u.y) > 30 && (!u.path || u.ai !== 'fire')) { G.order([u], c.x, c.y, 'move'); u.ai = 'fire'; }
      else if (!c && !u.path) { u.ai = null; }
    }
  }
  if (can('charge') && mine.some(u => (u.type === 'horse' || u.type === 'fence') && u.path)) G.useDec(side, 'charge');
  const army = mine.filter(u => u.type !== 'ars' && u.type !== 'fire');
  // defence: own sectors under threat
  for (const s of S.sectors) {
    if (s.owner !== side) continue;
    const threat = foes.filter(u => Math.hypot(u.x - s.x, u.y - s.y) < s.r + 200 && G.visibleTo(side, u)).length;
    if (!threat) continue;
    const def = army.filter(u => Math.hypot(u.x - s.x, u.y - s.y) < s.r + 250).length;
    if (def >= threat * 1.3) continue;
    const help = army.filter(u => u.ai !== 'def' && Math.hypot(u.x - s.x, u.y - s.y) < 2200).sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)).slice(0, Math.max(2, threat + 1));
    if (help.length) { G.order(help, s.x, s.y, 'amove'); help.forEach(u => u.ai = 'def'); }
  }
  // offence
  const idle = army.filter(u => !u.path && u.order === 'idle');
  const minGroup = 3;
  if (idle.length >= minGroup) {
    const hq = G.hq(side);
    const targets = S.sectors.filter(s => s.owner !== side).map(s => {
      const def = foes.filter(u => Math.hypot(u.x - s.x, u.y - s.y) < s.r + 250).length;
      let sc = -Math.hypot(s.x - hq.x, s.y - hq.y) / 900 + (s.owner === null ? 2.5 : 1.5) - def * .8 + (s.hq ? 1.2 : 0) + s.inc;
      if (s.home === side) sc += 4; // retake home first
      return [s, sc + rnd() * .8];
    }).sort((a, b) => b[1] - a[1]);
    if (targets.length) {
      const s = targets[0][0];
      // leave a small garrison on held sectors: units already inside an owned sector with no others stay
      const go = idle.filter(u => { const at = S.sectors.find(z => z.owner === side && Math.hypot(u.x - z.x, u.y - z.y) < z.r); if (!at) return true; const cnt = idle.filter(o => Math.hypot(o.x - at.x, o.y - at.y) < at.r).length; return cnt > 1 || at.hq === false && rnd() < .5; });
      if (go.length >= minGroup - 1) { G.order(go, s.x + (rnd() - .5) * 100, s.y + (rnd() - .5) * 100, 'amove'); go.forEach(u => u.ai = 'atk'); }
    }
  }
  for (const u of army) if (!u.path && u.ai === 'def') u.ai = null;
}

// Rovinka accepted closing its train stop (event): the stR sector stops paying income for the rest of the game
G.closeStopR = function () { G.S.flags.stRclosed = 1; const s = G.sec('stR'); s.inc = 0; s.pd = 'Zastávka je zrušená, vlaky tu už len prefrčia. ' + s.pd; };

// ---------- snapshot ----------
G.snapshot = function () {
  const S = G.S; if (!S) return null;
  return {
    v: 1, player: S.player, diff: S.diff, watch: S.watch, t: S.t, hour: S.hour, day: S.day, speed: S.speed, nextTrain: S.nextTrain, uid: S.uid, flags: S.flags, stats: S.stats, over: S.over,
    side: { R: { ...S.side.R, rally: null }, M: { ...S.side.M, rally: null } },
    sectors: S.sectors.map(s => [s.id, s.owner, s.prog]),
    units: S.units.map(u => [u.id, u.side, u.type, Math.round(u.x), Math.round(u.y), Math.round(u.hp)]),
    cars: S.cars.map(c => [c.st, Math.round(c.t)]),
    buildings: S.buildings.map(b => [b.id, b.side, b.type, Math.round(b.x), Math.round(b.y), Math.round(b.hp), +b.prog.toFixed(3), b.done ? 1 : 0]),
    bstats: S.bstats, qstats: S.qstats
  };
};
G.restore = function (d) {
  const S = G.newState(d.player, d.diff, d.watch);
  Object.assign(S, { t: d.t, hour: d.hour, day: d.day, speed: d.speed, nextTrain: d.nextTrain, uid: d.uid, flags: d.flags || {}, stats: d.stats || S.stats, over: d.over || null });
  for (const k of ['R', 'M']) Object.assign(S.side[k], d.side[k]);
  d.sectors.forEach((e, i) => { const s = e.length === 3 ? G.sec(e[0]) : S.sectors[i]; if (!s) return; const [o, p] = e.length === 3 ? [e[1], e[2]] : e; s.owner = o; s.prog = p; });
  S.units = d.units.filter(e => G.UT[e[2]]).map(([id, side, type, x, y, hp]) => { const u = G.spawn(side, type, x, y); u.id = id; u.hp = hp; return u; });
  S.units = S.units.slice(-d.units.filter(e => G.UT[e[2]]).length);
  d.cars.forEach(([st, t], i) => { if (S.cars[i]) { S.cars[i].st = st; S.cars[i].t = t; } });
  if (S.flags.stRclosed) G.closeStopR();
  S.buildings = (d.buildings || []).filter(e => G.BT[e[2]]).map(([id, side, type, x, y, hp, prog, done]) => ({ id, side, type, x, y, hp, prog, done: !!done, cd: rnd(), reveal: 0 }));
  if (d.bstats) S.bstats = d.bstats;
  if (d.qstats) S.qstats = d.qstats;
  G.rebuildBlocks();
  S.terrDirty = true;
  return S;
};
}
