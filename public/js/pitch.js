// Terrain du match en direct, vu du dessus : 22 pions, le ballon, les actions (passes, tirs, buts, arrêts).
// Tout est une fonction du temps écoulé et du numéro du match : deux personnes qui regardent le même match au même
// moment voient exactement la même chose. Le résultat vient du serveur ; ici, on ne fait que le montrer.
import { FORMATIONS, DEFAULT_FORMATION, rng } from './match-core.js';

export const W = 105;
export const H = 68;
const LINE_X = { GK: 4.5, DF: 22, MF: 44, FW: 64 }; // (équipe qui attaque vers la droite)
const BUILD = 3.2;   // secondes de construction avant un tir
const SHOT = 0.9;    // durée du tir
const AFTER = 1.6;   // le temps de voir le résultat (but, arrêt, tir à côté)
const ease = x => (x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a, b, k) => a + (b - a) * k;

// Positions de base d'une formation (côté gauche, attaque vers la droite)
function baseSpots(f) {
  const slots = FORMATIONS[f] || FORMATIONS[DEFAULT_FORMATION];
  const lines = { GK: [], DF: [], MF: [], FW: [] };
  slots.forEach((pos, i) => lines[pos].push(i));
  const spots = [];
  for (const [pos, idx] of Object.entries(lines)) {
    idx.forEach((slot, k) => { spots[slot] = { x: LINE_X[pos], y: (H * (k + 1)) / (idx.length + 1), pos }; });
  }
  return spots;
}

// Ligne du temps du match : quand chaque action se construit, qui touche le ballon, où part le tir
export function buildTimeline({ home, away, events, seed, duration }) {
  const T = duration / 1000;
  const rand = rng(seed || 1);
  const pick = arr => arr[Math.floor(rand() * arr.length)];
  const teams = [home, away].map(t => ({ f: t.f, spots: baseSpots(t.f) }));
  const outfield = side => teams[side].spots.map((s, i) => (s.pos === 'GK' ? -1 : i)).filter(i => i >= 0);
  const ofPos = (side, pos) => teams[side].spots.map((s, i) => (s.pos === pos ? i : -1)).filter(i => i >= 0);
  const keeper = side => teams[side].spots.findIndex(s => s.pos === 'GK');

  // 1. Les actions : un tir à un instant précis, préparé par une construction juste avant.
  // Instants espacés (aller puis retour) : deux actions ne se chevauchent jamais, même groupées en fin de match.
  const GAP = SHOT + AFTER + 1.2;
  const times = events.map(e => (e.min / 90) * T);
  for (let i = 0; i < times.length; i++) times[i] = Math.max(times[i], i ? times[i - 1] + GAP : 2);
  for (let i = times.length - 1; i >= 0; i--) times[i] = Math.min(times[i], i === times.length - 1 ? T - SHOT - AFTER - 0.2 : times[i + 1] - GAP);
  let last = 0.8;
  const chances = events.map((e, i) => {
    const t = times[i];
    const build = Math.max(1, Math.min(BUILD, t - last));
    last = t + SHOT + AFTER;
    const side = e.side;
    const chain = [pick(ofPos(side, 'DF').length ? ofPos(side, 'DF') : outfield(side)), pick(ofPos(side, 'MF'))];
    if (e.a !== undefined && e.a !== e.p && !chain.includes(e.a)) chain.push(e.a);
    chain.push(e.p);
    const goalX = side === 0 ? W + 0.6 : -0.6; // (but adverse)
    const yOff = (rand() - 0.5) * (e.type === 'miss' ? 2 : 1);
    const target = e.type === 'goal' ? { x: goalX, y: H / 2 + yOff * 5 }
      : e.type === 'save' ? { x: side === 0 ? W - 3 : 3, y: H / 2 + yOff * 6 }
        : { x: side === 0 ? W + 2 : -2, y: H / 2 + (rand() < 0.5 ? -1 : 1) * (7 + rand() * 6) };
    // (construction courte : on garde seulement les dernières passes, pour que le ballon ne file pas trop vite)
    const holders = [...new Set(chain)];
    const keep = Math.max(1, Math.min(holders.length, Math.floor(build / 0.75)));
    return { ...e, t, t0: t - build, chain: holders.slice(-keep), target, keeper: keeper(1 - side) };
  });

  // 2. Le ballon, morceau par morceau : { t0, t1, a, b } ; a / b = { side, slot } (un joueur) ou { x, y } (un point)
  const segs = [];
  const add = (t0, t1, a, b, side) => { if (t1 > t0) segs.push({ t0, t1, a, b, side }); };
  const center = { x: W / 2, y: H / 2 };
  let cur = { at: 0, ref: center, side: 0 };
  // jeu entre deux actions : passes courtes, et la possession change de temps en temps
  const neutral = (from, to, startSide) => {
    if (to - from < 0.8) return; // (pas le temps de jouer : l'action suivante part d'où est le ballon)
    let t = from;
    let side = startSide;
    let holder = cur.ref.slot !== undefined && cur.ref.side === side ? cur.ref.slot : pick(outfield(side));
    if (!(cur.ref.slot === holder && cur.ref.side === side)) {
      add(t, Math.min(to, t + 0.7), cur.ref, { side, slot: holder }, side);
      t += 0.7;
    }
    let nextSwitch = t + 3 + rand() * 3;
    while (t < to - 0.3) {
      const hold = 0.35 + rand() * 0.5;
      add(t, Math.min(to, t + hold), { side, slot: holder }, { side, slot: holder }, side);
      t += hold;
      if (t >= to - 0.3) break;
      let nextSide = side;
      if (t > nextSwitch) { nextSide = 1 - side; nextSwitch = t + 3 + rand() * 3; } // (interception)
      const next = pick(outfield(nextSide).filter(s => !(nextSide === side && s === holder)));
      const pass = Math.min(0.75, to - t);
      add(t, t + pass, { side, slot: holder }, { side: nextSide, slot: next }, side);
      t += pass;
      side = nextSide;
      holder = next;
    }
    cur = { at: t, ref: { side, slot: holder }, side };
  };
  // coup d'envoi
  add(0, 0.6, center, center, 0);
  cur = { at: 0.6, ref: center, side: 0 };
  for (const c of chances) {
    neutral(cur.at, c.t0, cur.side);
    // construction : de la défense jusqu'au tireur
    const step = (c.t - c.t0) / c.chain.length;
    let prev = cur.ref;
    c.chain.forEach((slot, k) => {
      const t0 = c.t0 + k * step;
      const me = { side: c.side, slot };
      add(t0, t0 + step * 0.55, prev, me, c.side);
      add(t0 + step * 0.55, t0 + step, me, me, c.side);
      prev = me;
    });
    // le tir, puis la suite selon le résultat
    add(c.t, c.t + SHOT, prev, c.target, c.side);
    const end = c.t + SHOT + AFTER;
    if (c.type === 'goal') {
      add(c.t + SHOT, end - 0.5, c.target, c.target, c.side);
      add(end - 0.5, end, c.target, center, 1 - c.side);
      cur = { at: end, ref: center, side: 1 - c.side };
    } else {
      const k = { side: 1 - c.side, slot: c.keeper };
      add(c.t + SHOT, c.t + SHOT + 0.35, c.target, k, 1 - c.side);
      add(c.t + SHOT + 0.35, end, k, k, 1 - c.side);
      cur = { at: end, ref: k, side: 1 - c.side };
    }
  }
  neutral(cur.at, T + 1, cur.side);
  return { T, teams, chances, segs };
}

// Où est le ballon, qui l'a, et quelle équipe a la possession à l'instant t
function ballSeg(tl, t) {
  const s = tl.segs;
  let lo = 0; let hi = s.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid].t0 <= t) lo = mid; else hi = mid - 1; }
  return s[lo];
}
const possessionAt = (tl, t) => ballSeg(tl, Math.max(0, t)).side;

// Position d'un joueur à l'instant t
function spotAt(tl, side, slot, t) {
  const base = tl.teams[side].spots[slot];
  const dir = side === 0 ? 1 : -1;
  // le bloc avance quand l'équipe a le ballon et recule sinon (moyenne sur 1 s : pas d'à-coups)
  let poss = 0;
  for (const dt of [0, 0.25, 0.5, 0.75, 1]) poss += possessionAt(tl, t - dt) === side ? 1 : 0;
  poss /= 5;
  const shift = base.pos === 'GK' ? 0 : lerp(-6, base.pos === 'DF' ? 8 : 12, poss);
  const ph = side * 11 + slot * 3.7;
  let x = base.x + shift + 1.4 * Math.sin(t * 0.9 + ph);
  let y = base.y + 2.4 * Math.sin(t * 0.6 + ph * 1.3);
  // pendant une action : le tireur file vers la surface, le passeur l'accompagne, la défense se resserre
  for (const c of tl.chances) {
    if (t < c.t0 - 0.5 || t > c.t + SHOT + AFTER + 1.2) continue;
    const up = ease((t - c.t0 + 0.5) / (c.t - c.t0 + 0.5));
    const down = 1 - ease((t - c.t - SHOT) / 1.6);
    const w = Math.min(up, down);
    if (side === c.side) {
      const k = c.chain.indexOf(slot);
      if (k === c.chain.length - 1) { x = lerp(x, 86, w); y = lerp(y, H / 2 + (slot % 3 - 1) * 6, w); }
      else if (k >= 1) { x = lerp(x, 72 + k * 2, w * 0.8); y = lerp(y, H / 2 + (k % 2 ? -14 : 14), w * 0.6); }
      else if (base.pos !== 'GK') x = lerp(x, x + 8, w * 0.6);
    } else if (base.pos === 'DF') {
      x = lerp(x, 12, w * 0.7); y = lerp(y, lerp(y, H / 2, 0.4), w);
    } else if (base.pos === 'GK' && t > c.t && t < c.t + SHOT + 0.6) {
      // le gardien plonge vers le tir
      const k2 = ease((t - c.t) / SHOT);
      const ty = side === 0 ? c.target.y : H - c.target.y; // (cible du tir, dans le repère de ce gardien)
      y = lerp(y, c.type === 'goal' ? lerp(y, ty, 0.6) : ty, k2);
    }
  }
  x = Math.max(1.5, Math.min(W / 2 + 40, x));
  y = Math.max(2, Math.min(H - 2, y));
  return side === 0 ? { x, y } : { x: W - x, y: H - y };
}

function refPos(tl, ref, t) {
  return ref.slot !== undefined ? spotAt(tl, ref.side, ref.slot, t) : ref;
}

// Tout le terrain à l'instant t : les pions, le ballon, et le porteur du ballon
export function frameAt(tl, t) {
  const tokens = [0, 1].map(side => tl.teams[side].spots.map((_, slot) => spotAt(tl, side, slot, t)));
  const s = ballSeg(tl, t);
  const k = s.t1 > s.t0 ? ease((t - s.t0) / (s.t1 - s.t0)) : 1;
  const a = refPos(tl, s.a, t);
  const b = refPos(tl, s.b, t);
  const holder = s.a === s.b && s.a.slot !== undefined ? s.a : null;
  const ball = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) };
  if (holder) ball.x += holder.side === 0 ? 1.1 : -1.1; // (le ballon dans les pieds, devant le joueur)
  return { tokens, ball, holder };
}

// ---------- dessin (SVG) ----------
export function pitchSVG(tl, labels) {
  const line = 'fill="none" stroke="rgba(255,255,255,.55)" stroke-width=".35"';
  const stripes = Array.from({ length: 10 }, (_, k) => `<rect x="${(k * W) / 10}" y="0" width="${W / 10}" height="${H}" fill="${k % 2 ? '#1c6b3d' : '#1f7543'}"/>`).join('');
  const box = x => `<rect x="${x}" y="${(H - 40.3) / 2}" width="16.5" height="40.3" ${line}/><rect x="${x === 0 ? 0 : W - 5.5}" y="${(H - 18.3) / 2}" width="5.5" height="18.3" ${line}/>`;
  const tokens = [0, 1].map(side => tl.teams[side].spots.map((_, slot) => `<g class="tok tok-${side}" data-side="${side}" data-slot="${slot}">
      <circle r="1.9"/><text dy=".62">${labels[side][slot]}</text></g>`).join('')).join('');
  return `<svg class="pitch-svg" viewBox="-2 -1 ${W + 4} ${H + 2}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    ${stripes}
    <rect x="0" y="0" width="${W}" height="${H}" ${line}/>
    <line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${H}" ${line.replace('fill="none" ', '')}/>
    <circle cx="${W / 2}" cy="${H / 2}" r="9.15" ${line}/><circle cx="${W / 2}" cy="${H / 2}" r=".5" fill="rgba(255,255,255,.6)"/>
    ${box(0)}${box(W - 16.5).replace(`x="${W - 16.5}"`, `x="${W - 16.5}"`)}
    <rect x="-1.6" y="${H / 2 - 3.66}" width="1.6" height="7.32" class="goal-net goal-0"/>
    <rect x="${W}" y="${H / 2 - 3.66}" width="1.6" height="7.32" class="goal-net goal-1"/>
    ${tokens}
    <circle class="ball-shadow" r="1" cy=".5"/><circle class="ball" r=".95"/>
  </svg>`;
}

// Met à jour le dessin à l'instant t (appelé à chaque image)
export function paintPitch(svg, tl, t) {
  const f = frameAt(tl, t);
  svg.querySelectorAll('.tok').forEach(g => {
    const p = f.tokens[g.dataset.side][g.dataset.slot];
    g.setAttribute('transform', `translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`);
    g.classList.toggle('has-ball', !!f.holder && String(f.holder.side) === g.dataset.side && String(f.holder.slot) === g.dataset.slot);
  });
  const b = svg.querySelector('.ball');
  b.setAttribute('cx', f.ball.x.toFixed(2)); b.setAttribute('cy', f.ball.y.toFixed(2));
  const sh = svg.querySelector('.ball-shadow');
  sh.setAttribute('cx', (f.ball.x + 0.3).toFixed(2)); sh.setAttribute('cy', (f.ball.y + 0.5).toFixed(2));
  return f;
}
