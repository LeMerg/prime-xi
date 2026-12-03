// Matchs : notes des cartes, formations, collectif et simulation d'un match.
// Module sans dépendance, partagé par le navigateur (composition d'équipe) et le serveur (qui joue les matchs) :
// les deux calculent exactement les mêmes notes.

// Formations : un poste par place, du gardien aux attaquants
export const FORMATIONS = {
  '4-3-3': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW'],
  '4-4-2': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW'],
  '3-5-2': ['GK', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW'],
  '3-4-3': ['GK', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'FW', 'FW', 'FW'],
  '4-5-1': ['GK', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'MF', 'MF', 'FW'],
  '5-3-2': ['GK', 'DF', 'DF', 'DF', 'DF', 'DF', 'MF', 'MF', 'MF', 'FW', 'FW'],
};
export const DEFAULT_FORMATION = '4-3-3';
export const TEAM_SIZE = 11;
export const EMPTY_RATING = 30; // place vide : un remplaçant de fortune

// Note par rareté [minimum, maximum] : les joueurs les plus connus (numéro de carte le plus petit) en haut de la fourchette
const RATING_RANGE = [[45, 55], [55, 63], [63, 71], [71, 79], [80, 87], [88, 94], [99, 99]];

// cards : [{ id, rarity }] du catalogue entier -> Map id -> note
export function ratingTable(cards) {
  const byRarity = RATING_RANGE.map(() => []);
  for (const c of cards) if (c && byRarity[c.rarity]) byRarity[c.rarity].push(c.id);
  const table = new Map();
  byRarity.forEach((ids, r) => {
    ids.sort((a, b) => a - b);
    const [lo, hi] = RATING_RANGE[r];
    ids.forEach((id, k) => table.set(id, Math.round(hi - (hi - lo) * (ids.length > 1 ? k / (ids.length - 1) : 0))));
  });
  return table;
}

// Malus quand un joueur ne joue pas à son poste (poste inconnu = milieu)
const LINE = { GK: 0, DF: 1, MF: 2, FW: 3 };
export function posPenalty(cardPos, slotPos) {
  const a = cardPos || 'MF';
  if (a === slotPos) return 0;
  if (a === 'GK' || slotPos === 'GK') return 30;
  return Math.abs(LINE[a] - LINE[slotPos]) === 1 ? 6 : 14;
}

// Collectif : chaque coéquipier du même club compte double, de la même nation simple (bonus de 0 à +6)
const CHEM_MAX = 6;
function chemistry(players, i) {
  const p = players[i];
  if (!p) return 0;
  let links = 0;
  players.forEach((q, j) => {
    if (!q || j === i) return;
    if (p.club && q.club === p.club) links += 2;
    if (p.flag && q.flag === p.flag) links += 1;
  });
  return Math.min(CHEM_MAX, links);
}

const avg = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : EMPTY_RATING);

// players : 11 joueurs { rating, pos, club, flag } (ou null pour une place vide), dans l'ordre de la formation
export function teamStats(formation, players) {
  const slots = FORMATIONS[formation] || FORMATIONS[DEFAULT_FORMATION];
  const chem = slots.map((_, i) => chemistry(players, i));
  const eff = slots.map((pos, i) => (players[i] ? Math.max(1, players[i].rating - posPenalty(players[i].pos, pos) + chem[i]) : EMPTY_RATING));
  const line = pos => avg(eff.filter((_, i) => slots[i] === pos));
  const gk = line('GK'); const def = line('DF'); const mid = line('MF'); const att = line('FW');
  return {
    eff, chem,
    attack: Math.round(0.65 * att + 0.35 * mid),
    midfield: Math.round(mid),
    defense: Math.round(0.65 * def + 0.2 * mid + 0.15 * gk),
    keeper: Math.round(gk),
    collective: Math.round((100 * avg(chem.filter((_, i) => players[i]))) / CHEM_MAX) || 0,
    overall: Math.round(avg(eff)),
    control: 0.7 * mid + 0.15 * att + 0.15 * def,
  };
}

// Meilleure équipe possible pour une formation : chaque place reçoit le meilleur joueur dispo à ce poste
// owned : [{ id, rating, pos, qid }] ; un même joueur (qid) ne peut pas être aligné deux fois
export function autoTeam(formation, owned) {
  const slots = FORMATIONS[formation] || FORMATIONS[DEFAULT_FORMATION];
  const used = new Set();
  const picks = Array(slots.length).fill(null);
  // Les postes les plus rares d'abord (un seul gardien, puis attaquants…)
  const order = slots.map((pos, i) => i).sort((a, b) => ['GK', 'FW', 'DF', 'MF'].indexOf(slots[a]) - ['GK', 'FW', 'DF', 'MF'].indexOf(slots[b]));
  for (const i of order) {
    let best = null;
    for (const c of owned) {
      if (used.has(c.id) || used.has(c.qid)) continue;
      const v = c.rating - posPenalty(c.pos, slots[i]);
      if (!best || v > best.v) best = { c, v };
    }
    if (best) { picks[i] = best.c.id; used.add(best.c.id); if (best.c.qid) used.add(best.c.qid); }
  }
  return picks;
}

// ---------- simulation ----------

// Hasard reproductible : un même numéro de match donne toujours le même déroulé
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function weighted(rand, items) {
  const total = items.reduce((s, x) => s + x.w, 0);
  let x = rand() * total;
  for (const it of items) { if ((x -= it.w) < 0) return it; }
  return items[items.length - 1];
}

const SHOOT = { FW: 3, MF: 1.3, DF: 0.3, GK: 0 };
const PASS = { FW: 1.2, MF: 2, DF: 0.6, GK: 0.1 };

// home, away : { formation, players, stats } -> { score: [h, a], events: [{ min, side, type, p, a? }] }
// type : goal (p = buteur, a = passeur), save (p = tireur, k = gardien adverse), miss (p = tireur)
export function simulate(home, away, seed) {
  const rand = rng(seed);
  const teams = [home, away];
  // (écarts adoucis : une équipe plus faible garde ses chances d'exploit)
  const share = 1 / (1 + Math.exp(-(home.stats.control - away.stats.control) / 22));
  const chances = 9 + Math.floor(rand() * 5);
  const minutes = Array.from({ length: chances }, () => 1 + Math.floor(rand() * 90)).sort((a, b) => a - b);
  const score = [0, 0];
  const events = [];
  for (const min of minutes) {
    const side = rand() < share ? 0 : 1;
    const me = teams[side];
    const them = teams[1 - side];
    const slots = FORMATIONS[me.formation] || FORMATIONS[DEFAULT_FORMATION];
    const field = slots.map((pos, i) => ({ i, pos, r: me.stats.eff[i] })).filter(x => x.pos !== 'GK');
    const shooter = weighted(rand, field.map(x => ({ ...x, w: SHOOT[x.pos] * x.r * x.r })));
    const pGoal = Math.min(0.6, Math.max(0.1, 0.3 + (me.stats.attack - them.stats.defense) / 110));
    const keeper = (FORMATIONS[them.formation] || FORMATIONS[DEFAULT_FORMATION]).indexOf('GK');
    if (rand() < pGoal) {
      score[side] += 1;
      const mates = field.filter(x => x.i !== shooter.i);
      const assist = rand() < 0.75 ? weighted(rand, mates.map(x => ({ ...x, w: PASS[x.pos] * x.r }))) : null;
      events.push({ min, side, type: 'goal', p: shooter.i, ...(assist ? { a: assist.i } : {}) });
    } else if (rand() < 0.55) {
      events.push({ min, side, type: 'save', p: shooter.i, k: keeper });
    } else {
      events.push({ min, side, type: 'miss', p: shooter.i });
    }
  }
  return { score, events };
}

// ---------- classement : rangs, points, saisons ----------

// Rangs et points minimum ; chacun a 3 divisions (III, II, I), sauf Légende
export const RANKS = [['bronze', 0], ['silver', 300], ['gold', 600], ['platinum', 900], ['diamond', 1200], ['elite', 1600], ['legend', 2000]];

// pts -> { tier, div (3, 2, 1 ; 0 pour Légende), floor, next (points du palier suivant, null en Légende) }
export function rankOf(pts) {
  let k = 0;
  while (k + 1 < RANKS.length && pts >= RANKS[k + 1][1]) k += 1;
  const [tier, min] = RANKS[k];
  if (k === RANKS.length - 1) return { tier, div: 0, floor: min, next: null, index: k };
  const size = (RANKS[k + 1][1] - min) / 3;
  const step = Math.min(2, Math.floor((pts - min) / size));
  return { tier, div: 3 - step, floor: Math.round(min + step * size), next: Math.round(min + (step + 1) * size), index: k };
}

// Points gagnés ou perdus : selon les points de l'adversaire (battre plus fort que soi rapporte plus).
// Une victoire rapporte un petit bonus en plus : un joueur moyen monte quand même au fil de la saison.
const K = 50;
const WIN_BONUS = 10;
export function pointsDelta(mine, theirs, result) {
  const expected = 1 / (1 + 10 ** ((theirs - mine) / 400));
  if (result === 'win') return Math.max(10, Math.round(K * (1 - expected))) + WIN_BONUS;
  if (result === 'loss') return -Math.max(5, Math.round(K * expected));
  return Math.round(K * (0.5 - expected));
}

// Une saison par semaine, du lundi au dimanche (heure UTC), nommée par sa semaine ISO : « 2026-W45 »
const DAY = 86400000;
const monday = d => {
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return day - ((new Date(day).getUTCDay() + 6) % 7) * DAY;
};
export function seasonKey(d = new Date()) {
  const thursday = new Date(monday(d) + 3 * DAY); // (la semaine ISO appartient à l'année de son jeudi)
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday - jan1) / DAY / 7) + 1;
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
export const seasonStart = (d = new Date()) => monday(d);
export const seasonEnd = (d = new Date()) => monday(d) + 7 * DAY;
