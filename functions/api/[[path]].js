// API du jeu. Tout ce qui touche aux cartes et à l'argent est décidé ici, côté serveur :
// le navigateur ne fait qu'afficher.
import {
  PACKS, PITY, RECYCLE, START_COINS, STOCK_EVERY_MS, STOCK_MAX, publicConfig, slotWeights, REF_REWARD, nationOfDay,
  CLASSIC_PRICE, MISSIONS, ALBUM_MIN, albumReward, TITLES, BANNERS, ACCENTS, LOGIN_REWARDS, REF_MILESTONES,
  MARKET_RANGE, PRICE_CAP, DAILY_MISSIONS, GOAT_COPIES, RANKED_PER_DAY, RANKED_SAME_OPP, RANKED_REWARD, SEASON_REWARDS,
  BOT_MATCHES, BOT_WINDOW_MS, BOT_REWARD, SALE_HOURS, UNRANKED_REWARD, UNRANKED_CAP, UNRANKED_WINDOW_MS, BOT_LEVEL,
} from '../_lib/config.js';
import { SECRET_CARDS, CLUBS as SECRET_CLUBS } from '../_lib/secret.js';
import {
  FORMATIONS, DEFAULT_FORMATION, TEAM_SIZE, ratingTable, teamStats, simulate, rankOf, pointsDelta, seasonKey, seasonEnd,
} from '../../public/js/match-core.js';

const HISTORIC = 5;
const LEGENDARY = 4;

// ---------- utilitaires ----------

class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new ApiError(status, code); };
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

function randomInt(max) { // entier aléatoire uniforme dans [0, max)
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % max;
}
const randomFloat = () => randomInt(1_000_000_000) / 1_000_000_000;

async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return [...b].map(x => x.toString(16).padStart(2, '0')).join('');
}
const today = () => new Date().toISOString().slice(0, 10);
const yesterday = () => new Date(Date.now() - 86400000).toISOString().slice(0, 10);

// Jour du cycle de connexion à récupérer aujourd'hui (ou déjà récupéré) : on repart au jour 1 si on a raté une journée
function loginDay(u) {
  if (u.streak_at === today()) return { day: u.streak, claimed: true };
  return { day: u.streak_at === yesterday() ? (u.streak % 7) + 1 : 1, claimed: false };
}

async function body(request) {
  try { return await request.json(); } catch { return {}; }
}
const toInt = v => (Number.isInteger(Number(v)) ? Number(v) : NaN);

// ---------- catalogue (mis en cache par instance) ----------

let pools = null; // ids des cartes, rangés par rareté (et par nationalité pour « Nation du jour »), et albums
async function cardPools(db) {
  if (pools) return pools;
  const { results } = await db.prepare('SELECT id, rarity, flag, club_id FROM cards').all();
  pools = { all: [], byFlag: {}, rarity: new Map(), albums: new Map() };
  for (const r of results) {
    (pools.all[r.rarity] ||= []).push(r.id);
    if (r.flag) ((pools.byFlag[r.flag] ||= [])[r.rarity] ||= []).push(r.id);
    pools.rarity.set(r.id, r.rarity);
    // (le GOAT n'est dans aucun album : son club trahirait son identité)
    if (r.club_id && r.rarity < 6) {
      const a = pools.albums.get(r.club_id) || { ids: [], rarities: [] };
      a.ids.push(r.id);
      a.rarities.push(r.rarity);
      pools.albums.set(r.club_id, a);
    }
  }
  for (const [club, a] of pools.albums) {
    if (a.ids.length < ALBUM_MIN) pools.albums.delete(club);
    else a.reward = albumReward(a.rarities);
  }
  return pools;
}

// Tire une carte de la rareté demandée (ou la rareté inférieure la plus proche s'il n'y en a pas)
function pickCard(pool, r) {
  let rr = r;
  while (rr > 0 && !pool[rr]?.length) rr -= 1;
  if (!pool[rr]?.length) return null;
  return { id: pool[rr][randomInt(pool[rr].length)], rarity: rr };
}

function rollRarity(slot) {
  const w = slotWeights(slot);
  let x = randomFloat() * 100;
  for (let r = 0; r < w.length; r++) {
    if (x < w[r]) return r;
    x -= w[r];
  }
  return w.findLastIndex(p => p > 0);
}

// ---------- utilisateurs ----------

function stockNow(u, now) {
  if (u.stock >= STOCK_MAX) return { stock: u.stock, at: now };
  const gained = Math.floor((now - u.stock_at) / STOCK_EVERY_MS);
  const stock = Math.min(STOCK_MAX, u.stock + gained);
  return { stock, at: stock >= STOCK_MAX ? now : u.stock_at + gained * STOCK_EVERY_MS };
}

function publicUser(u, now = Date.now()) {
  const s = stockNow(u, now);
  return {
    // stock affiché = réserve qui se recharge + boosters offerts (parrainage)
    id: u.id, name: u.name, coins: u.coins, stock: s.stock + (u.bonus || 0), bonus: u.bonus || 0, stockMax: STOCK_MAX,
    nextStockIn: s.stock >= STOCK_MAX ? null : STOCK_EVERY_MS - (now - s.at),
    dailyAvailable: u.daily_at !== today(), pity: u.pity, pityMax: PITY, opened: u.opened,
    avatar: u.avatar || null, discord: !!u.discord_id, refCode: u.ref_code || null,
    title: u.title || 'rookie', style: parseStyle(u.style), login: loginDay(u), gifts: parseGifts(u.gifts),
    rankPts: u.season === seasonKey() ? u.rank_pts : 0,
  };
}

// Boosters offerts par type : { prestige: 1 } (seulement ceux qui restent)
function parseGifts(raw) {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(raw || '{}')).filter(([k, n]) => PACKS[k] && n > 0));
  } catch { return {}; }
}

const DEFAULT_STYLE = { banner: 'pitch', accent: 'lime', motto: '' };
function parseStyle(raw) {
  try { return { ...DEFAULT_STYLE, ...JSON.parse(raw || '{}') }; } catch { return { ...DEFAULT_STYLE }; }
}

// Joueur connecté s'il y en a un (pages publiques : profil)
async function viewer(request, db) {
  try { return await auth(request, db); } catch { return null; }
}

async function auth(request, db) {
  const h = request.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) fail(401, 'no_session');
  const hash = await sha256(token);
  // Jeton du compte invité, ou session ouverte via Discord
  const u = await db.prepare('SELECT * FROM users WHERE token_hash = ?').bind(hash).first()
    || await db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?').bind(hash).first();
  if (!u) fail(401, 'bad_session');
  return { ...u, tokenHash: hash };
}

async function ownedList(db, userId) {
  const { results } = await db.prepare(
    'SELECT card_id, qty FROM owned WHERE user_id = ? AND qty > 0').bind(userId).all();
  return results.map(r => [r.card_id, r.qty]);
}

const upsertOwned = (db, userId, cardId, now) => db.prepare(
  `INSERT INTO owned (user_id, card_id, qty, first_at) VALUES (?, ?, 1, ?)
   ON CONFLICT (user_id, card_id) DO UPDATE SET qty = qty + 1`).bind(userId, cardId, now);

// La base refuse une requête de plus de 100 valeurs : les grosses listes de cartes passent par paquets
const MAX_VARS = 100;

// Ajoute plusieurs cartes d'un coup (doublons regroupés), par paquets de 24 lignes (4 valeurs par ligne)
function upsertOwnedMany(db, userId, cardIds, now) {
  const qty = new Map();
  for (const id of cardIds) qty.set(id, (qty.get(id) || 0) + 1);
  const rows = [...qty];
  const stmts = [];
  for (let k = 0; k < rows.length; k += 24) {
    const part = rows.slice(k, k + 24);
    stmts.push(db.prepare(`INSERT INTO owned (user_id, card_id, qty, first_at) VALUES ${part.map(() => '(?, ?, ?, ?)').join(', ')}
      ON CONFLICT (user_id, card_id) DO UPDATE SET qty = qty + excluded.qty`).bind(...part.flatMap(([id, n]) => [userId, id, n, now])));
  }
  return stmts;
}

// Parmi ces cartes, celles que le joueur possède déjà (par paquets, même raison)
async function ownedAmong(db, userId, ids) {
  const have = new Set();
  for (let k = 0; k < ids.length; k += MAX_VARS - 10) {
    const part = ids.slice(k, k + MAX_VARS - 10);
    const { results } = await db.prepare(
      `SELECT card_id FROM owned WHERE user_id = ? AND qty > 0 AND card_id IN (${part.map(() => '?').join(',')})`)
      .bind(userId, ...part).all();
    for (const r of results) have.add(r.card_id);
  }
  return have;
}

// ---------- cache partagé ----------
// Classement et fil des tirages : calculés au plus une fois toutes les quelques secondes pour tout le monde
async function cached(url, ttl, compute) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(`${url.origin}/__cache${url.pathname}${url.search}`);
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return hit.json();
  }
  const data = await compute();
  if (cache) {
    await cache.put(key, new Response(JSON.stringify(data), {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${ttl}` },
    }));
  }
  return data;
}

// ---------- routes ----------

const routes = [];
const route = (method, pattern, handler, needsAuth = true) =>
  routes.push({ method, re: new RegExp(`^${pattern}$`), handler, needsAuth });

route('GET', '/config', async ({ env, db }) => ({
  ...publicConfig(), discord: discordOn(env), goat: await goatFound(db), goatMinted: await goatMinted(db),
}), false);

// Nombre d'exemplaires du GOAT déjà sortis des boosters
async function goatMinted(db) {
  const r = await db.prepare("SELECT value FROM world WHERE key = 'goat_minted'").first();
  return r ? Number(r.value) : 0;
}

// Le GOAT a-t-il déjà été tiré ? Si oui, son identité devient publique (avec le nom de celui qui l'a eu en premier)
async function goatFound(db) {
  const w = await db.prepare(`SELECT w.at, u.name, u.avatar FROM world w LEFT JOIN users u ON u.id = w.value
    WHERE w.key = 'goat'`).first();
  if (!w) return null;
  return { at: w.at, by: w.name || '?', avatar: w.avatar || null, cards: Object.values(SECRET_CARDS), clubs: SECRET_CLUBS };
}

// Code de parrainage : 8 lettres et chiffres au hasard, sans les caractères qui se confondent (0/o, 1/l/i)
// Le lien devient prime-xi.pages.dev/i/k7qx2mfa
const REF_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newRefCode = () => Array.from({ length: 8 }, () => REF_CHARS[randomInt(REF_CHARS.length)]).join('');

async function freeRefCode(db) {
  for (let i = 0; i < 5; i++) {
    const code = newRefCode();
    if (!(await db.prepare('SELECT id FROM users WHERE ref_code = ?').bind(code).first())) return code;
  }
  return newRefCode();
}
// Anciens codes (hexadécimal seulement) : remplacés par le nouveau format
const oldStyleCode = code => !code || /^[0-9a-f]{8}$/.test(code);

// Empreintes hachées de l'appareil (identifiant gardé par le navigateur) et du réseau (adresse IP).
// Elles servent seulement à refuser un parrainage de soi-même ; l'adresse IP n'est jamais stockée en clair.
async function fingerprint(request) {
  const ip = request.headers.get('cf-connecting-ip') || '';
  const dev = (request.headers.get('x-device') || '').slice(0, 64);
  return { ip: ip ? await sha256(`pxi-ip:${ip}`) : null, device: dev ? await sha256(`pxi-dev:${dev}`) : null };
}
const sameOwner = (a, b) => !!((a.device && a.device === b.device) || (a.ip && a.ip === b.ip));

async function referrerFor(db, code, selfId, fp) {
  if (!code) return null;
  const r = await db.prepare('SELECT id, device, ip_hash FROM users WHERE ref_code = ?').bind(String(code).toLowerCase().slice(0, 20)).first();
  if (!r || r.id === selfId) return null;
  // Même appareil ou même réseau que le parrain : c'est lui-même, pas de parrainage
  if (fp && sameOwner({ device: r.device, ip: r.ip_hash }, fp)) return null;
  return r.id;
}

route('POST', '/guest', async ({ db, request }) => {
  const token = randomToken();
  const now = Date.now();
  const id = crypto.randomUUID();
  const fp = await fingerprint(request);
  const referredBy = await referrerFor(db, (await body(request)).ref, id, fp);
  for (let i = 0; i < 5; i++) {
    const name = `Joueur${100000 + randomInt(900000)}`;
    try {
      await db.prepare(`INSERT INTO users (id, token_hash, name, coins, stock, stock_at, created_at, ref_code, referred_by, device, ip_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, await sha256(token), name, START_COINS, STOCK_MAX, now, now,
        newRefCode(), referredBy, fp.device, fp.ip).run();
      const u = await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
      return { token, user: publicUser(u), owned: [] };
    } catch (e) {
      if (!String(e).includes('UNIQUE')) throw e;
    }
  }
  fail(500, 'name_collision');
}, false);

route('GET', '/me', async ({ db, user, request }) => {
  await settleDue(db); // une enchère gagnée ou une annonce expirée apparaît dans la collection
  // Empreintes à jour (une écriture seulement si elles ont changé)
  const fp = await fingerprint(request);
  if ((fp.ip && fp.ip !== user.ip_hash) || (fp.device && fp.device !== user.device)) {
    await db.prepare('UPDATE users SET ip_hash = COALESCE(?, ip_hash), device = COALESCE(?, device) WHERE id = ?')
      .bind(fp.ip, fp.device, user.id).run();
  }
  await settleSeason(db, user);
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  // (cartes possédées un jour puis vendues ou échangées : le wiki les montre en couleur)
  const seen = (await db.prepare('SELECT card_id FROM owned WHERE user_id = ? AND qty = 0').bind(user.id).all())
    .results.map(r => r.card_id);
  const unread = (await db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read = 0').bind(user.id).first()).n;
  return { user: publicUser(fresh), owned: await ownedList(db, user.id), seen, unread };
});

// Récompense de connexion du jour
route('POST', '/login-reward', async ({ db, user }) => {
  const { day, claimed } = loginDay(user);
  if (claimed) fail(409, 'already_done');
  const [coins, packs] = LOGIN_REWARDS[day - 1];
  const r = await db.prepare(`UPDATE users SET streak = ?, streak_at = ?, coins = coins + ?, bonus = bonus + ?
    WHERE id = ? AND (streak_at IS NULL OR streak_at <> ?)`).bind(day, today(), coins, packs, user.id, today()).run();
  if (r.meta.changes < 1) fail(409, 'already_done');
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { ok: true, day, coins, packs, user: publicUser(fresh) };
});

route('PATCH', '/me', async ({ db, user, request }) => {
  const { name } = await body(request);
  if (typeof name !== 'string' || !/^[\p{L}\p{N}_.-]{3,20}$/u.test(name)) fail(400, 'bad_name');
  try {
    await db.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, user.id).run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) fail(409, 'name_taken');
    throw e;
  }
  return { user: publicUser({ ...user, name }) };
});

const MAX_OPEN = 10;

route('POST', '/open', async ({ db, user, request }) => {
  const { pack: packId, count: rawCount = 1 } = await body(request);
  const pack = PACKS[packId];
  if (!pack) fail(400, 'bad_pack');
  const count = toInt(rawCount);
  if (!(count >= 1 && count <= MAX_OPEN) || (packId === 'daily' && count !== 1)) fail(400, 'bad_count');
  const now = Date.now();
  const pools2 = await cardPools(db);
  // Booster « Nation du jour » : uniquement des joueurs de la nation du jour
  const nation = pack.nation ? nationOfDay() : null;
  const pool = nation && pools2.byFlag[nation] ? pools2.byFlag[nation] : pools2.all;

  // Tirage, booster par booster (la garantie Historique avance à chaque booster)
  let pity = user.pity;
  const packs = [];
  for (let n = 0; n < count; n++) {
    const rarities = pack.slots.map(rollRarity);
    pity += 1;
    if (pity >= PITY && !rarities.some(r => r >= HISTORIC)) rarities[rarities.length - 1] = HISTORIC;
    if (rarities.some(r => r >= HISTORIC)) pity = 0;
    packs.push(rarities.map(r => pickCard(pool[r]?.length ? pool : pools2.all, r)));
  }

  // Paiement : la condition sur les anciennes valeurs bloque deux ouvertures simultanées
  let stmt;
  let paid = 0;
  if (packId === 'free') {
    // Les boosters offerts (parrainage, missions) partent en premier, puis la réserve qui se recharge ;
    // s'il en manque pour arriver au nombre demandé, le reste est payé en €
    const s = stockNow(user, now);
    const bonus = user.bonus || 0;
    const fromBonus = Math.min(bonus, count);
    const fromStock = Math.min(s.stock, count - fromBonus);
    const cost = (count - fromBonus - fromStock) * CLASSIC_PRICE;
    if (user.coins < cost) fail(409, fromBonus + fromStock === 0 ? 'no_stock' : 'no_coins');
    paid = cost;
    const at = fromStock === 0 ? user.stock_at : s.stock >= STOCK_MAX ? now : s.at;
    const stock = fromStock === 0 ? user.stock : s.stock - fromStock;
    stmt = db.prepare(`UPDATE users SET stock = ?, stock_at = ?, bonus = ?, coins = coins - ?, pity = ?, opened = opened + ?
      WHERE id = ? AND stock = ? AND stock_at = ? AND bonus = ? AND pity = ? AND coins >= ?`)
      .bind(stock, at, bonus - fromBonus, cost, pity, count, user.id, user.stock, user.stock_at, bonus, user.pity, cost);
  } else if (packId === 'daily') {
    if (user.daily_at === today()) fail(409, 'daily_done');
    stmt = db.prepare(`UPDATE users SET daily_at = ?, pity = ?, opened = opened + 1
      WHERE id = ? AND (daily_at IS NULL OR daily_at <> ?) AND pity = ?`)
      .bind(today(), pity, user.id, today(), user.pity);
  } else {
    // Boosters offerts d'abord, le reste payé en € ; le tout dans la même requête (pas de double usage)
    const gift = Math.min(parseGifts(user.gifts)[packId] || 0, count);
    const cost = pack.cost * (count - gift);
    if (user.coins < cost) fail(409, 'no_coins');
    paid = cost;
    const path = `$.${packId}`;
    stmt = db.prepare(`UPDATE users SET coins = coins - ?1, pity = ?2, opened = opened + ?3,
        gifts = CASE WHEN ?4 > 0 THEN json_set(gifts, ?5, json_extract(gifts, ?5) - CAST(?4 AS INTEGER)) ELSE gifts END
      WHERE id = ?6 AND coins >= ?1 AND pity = ?7 AND (?4 = 0 OR json_extract(gifts, ?5) >= ?4)`)
      .bind(cost, pity, count, gift, path, user.id, user.pity);
  }
  // GOAT limité à 100 exemplaires : chaque GOAT tiré prend un exemplaire ; s'il n'y en a plus, c'est une Historique
  for (const p of packs) {
    for (let j = 0; j < p.length; j++) {
      if (p[j].rarity !== 6) continue;
      await db.prepare("INSERT OR IGNORE INTO world (key, value, at) VALUES ('goat_minted', '0', ?)").bind(now).run();
      const mint = await db.prepare(`UPDATE world SET value = CAST(value AS INTEGER) + 1, at = ?
        WHERE key = 'goat_minted' AND CAST(value AS INTEGER) < ?`).bind(now, GOAT_COPIES).run();
      if (mint.meta.changes < 1) p[j] = pickCard(pools2.all, HISTORIC);
    }
  }

  const all = packs.flat();
  const seen = await ownedAmong(db, user.id, [...new Set(all.map(c => c.id))]);
  // Paiement et cartes dans une seule transaction : si le paiement ne passe pas (deux ouvertures en même temps)
  // ou si une écriture échoue, rien n'est appliqué, ni le paiement ni les cartes.
  const stmts = [
    stmt,
    db.prepare("SELECT CASE WHEN changes() = 0 THEN json('paiement refuse') END"), // (paiement refusé : tout est annulé)
    ...upsertOwnedMany(db, user.id, all.map(c => c.id), now),
  ];
  stmts.push(bumpDay(db, user.id, 'opened', count));
  stmts.push(db.prepare('INSERT INTO pack_opens (user_id, pack, count, cost, rarities, at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(user.id, packId, count, paid, packs.map(p => p.map(c => c.rarity).join('')).join(','), now));
  // Premier GOAT du jeu : on retient qui l'a tiré, son identité devient visible pour tout le monde
  if (all.some(c => c.rarity === 6)) {
    stmts.push(db.prepare("INSERT OR IGNORE INTO world (key, value, at) VALUES ('goat', ?, ?)").bind(user.id, now));
  }
  for (const c of all) {
    if (c.rarity >= LEGENDARY) {
      stmts.push(db.prepare('INSERT INTO pulls (user_id, card_id, at) VALUES (?, ?, ?)').bind(user.id, c.id, now));
    }
  }
  try {
    await db.batch(stmts);
  } catch (e) {
    if (String(e).includes('malformed JSON')) fail(409, 'retry'); // (paiement refusé : rien n'a été appliqué)
    throw e;
  }

  const result = packs.map(p => p.map(({ id }) => {
    const isNew = !seen.has(id);
    seen.add(id);
    return { id, isNew };
  }));
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { packs: result, cards: result[0], user: publicUser(fresh), owned: await ownedList(db, user.id) };
});

// ---------- parrainage ----------
// Un joueur déjà venu sur le site peut encore être rattaché à un parrain, tant qu'il n'a pas lié Discord
route('POST', '/referral', async ({ db, user, request }) => {
  if (user.discord_id || user.referred_by) return { ok: false };
  const fp = await fingerprint(request);
  const { code } = await body(request);
  const ref = await referrerFor(db, code, user.id, fp)
    && await referrerFor(db, code, user.id, { device: user.device, ip: user.ip_hash });
  if (!ref) return { ok: false };
  await db.prepare('UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL').bind(ref, user.id).run();
  return { ok: true };
});

route('GET', '/referrals', async ({ db, user }) => {
  let code = user.ref_code;
  if (oldStyleCode(code)) {
    code = await freeRefCode(db);
    await db.prepare('UPDATE users SET ref_code = ? WHERE id = ?').bind(code, user.id).run();
  }
  const { results } = await db.prepare(`SELECT name, avatar, ref_credited, created_at FROM users WHERE referred_by = ?
    ORDER BY ref_credited DESC, created_at DESC LIMIT 100`).bind(user.id).all();
  const validated = results.filter(r => r.ref_credited === 1).length;
  const claimed = new Set((await db.prepare("SELECT mission FROM claims WHERE user_id = ? AND mission LIKE 'ref:%'")
    .bind(user.id).all()).results.map(r => r.mission));
  return {
    code, validated, pending: results.filter(r => !r.ref_credited).length, reward: REF_REWARD,
    filleuls: results.map(r => ({ name: r.name, avatar: r.avatar, validated: r.ref_credited === 1, refused: r.ref_credited === 2, since: r.created_at })),
    milestones: REF_MILESTONES.map(([n, coins, packs]) => ({ n, coins, packs, done: validated >= n, claimed: claimed.has(`ref:${n}`) })),
  };
});

route('POST', '/referrals/claim', async ({ db, user, request }) => {
  const n = toInt((await body(request)).n);
  const m = REF_MILESTONES.find(([k]) => k === n);
  if (!m) fail(404, 'no_mission');
  const done = await db.prepare('SELECT COUNT(*) AS n FROM users WHERE referred_by = ? AND ref_credited = 1').bind(user.id).first();
  if (done.n < n) fail(409, 'mission_todo');
  await claimReward(db, user.id, `ref:${n}`, m[1], m[2]);
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { ok: true, coins: m[1], packs: m[2], user: publicUser(fresh) };
});

// Identité des cartes secrètes (le GOAT), révélée seulement à ceux qui la possèdent
route('GET', '/secret', async ({ db, user }) => {
  const ids = Object.keys(SECRET_CARDS).map(Number);
  const { results } = await db.prepare(
    `SELECT card_id FROM owned WHERE user_id = ? AND qty > 0 AND card_id IN (${ids.map(() => '?').join(',')})`)
    .bind(user.id, ...ids).all();
  return {
    cards: results.map(r => SECRET_CARDS[r.card_id]),
    clubs: Object.fromEntries(results.map(r => SECRET_CARDS[r.card_id][5]).filter(Boolean).map(c => [c, SECRET_CLUBS[c]])),
  };
});

route('POST', '/recycle', async ({ db, user, request }) => {
  const { cardId, maxRarity, rarities } = await body(request);
  let gain = 0;
  if (cardId !== undefined) {
    const row = await db.prepare(`SELECT o.qty, c.rarity FROM owned o JOIN cards c ON c.id = o.card_id
      WHERE o.user_id = ? AND o.card_id = ?`).bind(user.id, toInt(cardId)).first();
    if (!row || row.qty < 2) fail(409, 'no_duplicate');
    const n = row.qty - 1;
    gain = n * RECYCLE[row.rarity];
    const r = await db.prepare('UPDATE owned SET qty = 1 WHERE user_id = ? AND card_id = ? AND qty = ?')
      .bind(user.id, toInt(cardId), row.qty).run();
    if (r.meta.changes < 1) fail(409, 'retry');
  } else {
    // Raretés choisies (Commune à Historique), ou ancienne forme : tout jusqu'à maxRarity
    const list = Array.isArray(rarities)
      ? [...new Set(rarities.map(toInt))].filter(r => r >= 0 && r <= HISTORIC)
      : Array.from({ length: Math.min(toInt(maxRarity), LEGENDARY) + 1 }, (_, r) => r);
    if (!list.length) fail(400, 'bad_rarity');
    const { results } = await db.prepare(`SELECT o.card_id, o.qty, c.rarity FROM owned o JOIN cards c ON c.id = o.card_id
      WHERE o.user_id = ? AND o.qty > 1 AND c.rarity IN (${list.map(() => '?').join(',')})`).bind(user.id, ...list).all();
    if (!results.length) fail(409, 'no_duplicate');
    const stmts = results.map(r => {
      gain += (r.qty - 1) * RECYCLE[r.rarity];
      return db.prepare('UPDATE owned SET qty = 1 WHERE user_id = ? AND card_id = ? AND qty = ?')
        .bind(user.id, r.card_id, r.qty);
    });
    await db.batch(stmts);
  }
  await db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').bind(gain, user.id).run();
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { gain, user: publicUser(fresh), owned: await ownedList(db, user.id) };
});

route('GET', '/feed', async ({ db, url }) => cached(url, 8, async () => {
  const pulls = (await db.prepare(`SELECT p.card_id, p.at, u.name, u.avatar FROM pulls p JOIN users u ON u.id = p.user_id
    ORDER BY p.id DESC LIMIT 20`).all()).results;
  return { pulls };
}), false);

route('GET', '/leaderboard', async ({ db, url }) => cached(url, 30, async () => {
  // Compteurs tenus à jour par des déclencheurs SQL (voir migration 0005) : 50 lignes lues, pas toutes les collections
  const { results } = await db.prepare(`SELECT name, avatar, uniq, top, title FROM users WHERE uniq > 0
    ORDER BY uniq DESC, top DESC LIMIT 50`).all();
  return { players: results };
}), false);

// ---------- fiche carte ----------

route('GET', '/card/(\\d+)', async ({ db, params }) => {
  await settleDue(db);
  const id = toInt(params[0]);
  const owners = await db.prepare('SELECT COUNT(*) AS n FROM owned WHERE card_id = ? AND qty > 0').bind(id).first();
  const listings = (await db.prepare(`SELECT l.id, l.price, l.expires_at, u.name AS seller FROM listings l JOIN users u ON u.id = l.seller_id
    WHERE l.card_id = ? AND l.status = 'open' ORDER BY l.price LIMIT 10`).bind(id).all()).results;
  const auctions = (await db.prepare(`${AUCTION_SELECT} WHERE a.card_id = ? AND a.status = 'open' ORDER BY a.ends_at LIMIT 10`)
    .bind(id).all()).results.map(a => publicAuction(a));
  const sales = (await db.prepare('SELECT price, kind, at FROM sales WHERE card_id = ? ORDER BY at DESC LIMIT 10').bind(id).all()).results;
  const median = async ms => {
    const { results } = await db.prepare('SELECT price FROM sales WHERE card_id = ? AND at >= ? ORDER BY price')
      .bind(id, Date.now() - ms).all();
    return results.length ? results[Math.floor(results.length / 2)].price : null;
  };
  const count30 = await db.prepare('SELECT COUNT(*) AS n FROM sales WHERE card_id = ? AND at >= ?')
    .bind(id, Date.now() - 30 * 86400000).first();
  return {
    owners: owners.n, listings, auctions, sales,
    value: { median7: await median(7 * 86400000), median30: await median(30 * 86400000), sales30: count30.n },
  };
}, false);

// ---------- marché ----------

route('GET', '/market', async ({ db, url }) => {
  await settleDue(db);
  const p = url.searchParams;
  const where = ["l.status = 'open'"];
  const args = [];
  if (p.get('rarity')) { where.push('c.rarity = ?'); args.push(toInt(p.get('rarity'))); }
  if (p.get('card')) { where.push('l.card_id = ?'); args.push(toInt(p.get('card'))); }
  // (recherche par nom : jamais sur le GOAT, son identité est secrète)
  if (p.get('q')) { where.push('c.name LIKE ? AND c.rarity < 6'); args.push(`%${p.get('q')}%`); }
  if (p.get('club')) { where.push('c.club_id = ?'); args.push(p.get('club')); }
  const order = p.get('sort') === 'price' ? 'l.price ASC' : p.get('sort') === 'rarity' ? 'c.rarity DESC, l.price ASC'
    : p.get('sort') === 'ending' ? 'l.expires_at ASC' : 'l.id DESC';
  const { results } = await db.prepare(`SELECT l.id, l.card_id, l.price, l.created_at, l.expires_at, u.name AS seller, u.avatar AS seller_avatar
    FROM listings l JOIN cards c ON c.id = l.card_id JOIN users u ON u.id = l.seller_id
    WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 120`).bind(...args).all();
  return { listings: results };
}, false);

route('GET', '/market/mine', async ({ db, user }) => {
  const { results } = await db.prepare(`SELECT l.id, l.card_id, l.price, l.status, l.created_at, l.closed_at, l.expires_at, b.name AS buyer
    FROM listings l LEFT JOIN users b ON b.id = l.buyer_id WHERE l.seller_id = ?
    ORDER BY (l.status = 'open') DESC, l.id DESC LIMIT 100`).bind(user.id).all();
  return { listings: results };
});

route('POST', '/market/list', async ({ db, user, request }) => {
  const { cardId, price, hours } = await body(request);
  const id = toInt(cardId);
  const p = toInt(price);
  const h = toInt(hours);
  if (!SALE_HOURS.includes(h)) fail(400, 'bad_duration');
  const card = await db.prepare('SELECT rarity FROM cards WHERE id = ?').bind(id).first();
  if (!card) fail(404, 'no_card');
  if (!inRange(card.rarity, p)) fail(400, 'bad_price');
  const now = Date.now();
  const r = await db.prepare('UPDATE owned SET qty = qty - 1 WHERE user_id = ? AND card_id = ? AND qty >= 1')
    .bind(user.id, id).run();
  if (r.meta.changes < 1) fail(409, 'not_owned');
  const res = await db.prepare('INSERT INTO listings (seller_id, card_id, price, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
    .bind(user.id, id, p, now, now + h * 3600 * 1000).run();
  await db.batch([
    bumpDay(db, user.id, 'listed', 1),
    notifyFans(db, 'fav_listing', id, p, res.meta.last_row_id, user, now),
  ]);
  return { ok: true, owned: await ownedList(db, user.id) };
});

route('POST', '/market/cancel', async ({ db, user, request }) => {
  const id = toInt((await body(request)).listingId);
  const l = await db.prepare("SELECT * FROM listings WHERE id = ? AND status = 'open'").bind(id).first();
  if (!l) fail(404, 'no_listing');
  if (l.seller_id !== user.id) fail(403, 'not_yours');
  const now = Date.now();
  await lockedBatch(db, `listing:${id}`, now, [
    db.prepare("UPDATE listings SET status = 'cancelled', closed_at = ? WHERE id = ?").bind(now, id),
    upsertOwned(db, user.id, l.card_id, now),
  ]);
  return { ok: true, owned: await ownedList(db, user.id) };
});

route('POST', '/market/buy', async ({ db, user, request }) => {
  const id = toInt((await body(request)).listingId);
  const l = await db.prepare("SELECT * FROM listings WHERE id = ? AND status = 'open'").bind(id).first();
  if (!l) fail(404, 'no_listing');
  if (l.seller_id === user.id) fail(409, 'own_listing');
  if (user.coins < l.price) fail(409, 'no_coins');
  const now = Date.now();
  await lockedBatch(db, `listing:${id}`, now, [
    db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').bind(l.price, user.id), // CHECK coins >= 0
    db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').bind(l.price, l.seller_id),
    db.prepare("UPDATE listings SET status = 'sold', buyer_id = ?, closed_at = ? WHERE id = ?").bind(user.id, now, id),
    upsertOwned(db, user.id, l.card_id, now),
    db.prepare("INSERT INTO sales (card_id, price, kind, at) VALUES (?, ?, 'market', ?)").bind(l.card_id, l.price, now),
    db.prepare(`INSERT INTO notifications (user_id, kind, card_id, price, ref, actor, created_at) VALUES (?, 'sold', ?, ?, ?, ?, ?)`)
      .bind(l.seller_id, l.card_id, l.price, l.id, user.name, now),
  ]);
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { ok: true, user: publicUser(fresh), owned: await ownedList(db, user.id) };
});

// Exécute les requêtes dans une transaction protégée par un verrou unique.
// Si le verrou existe déjà (annonce déjà vendue/retirée, échange déjà traité), rien n'est appliqué.
async function lockedBatch(db, key, now, stmts) {
  try {
    await db.batch([db.prepare('INSERT INTO locks (key, at) VALUES (?, ?)').bind(key, now), ...stmts]);
  } catch (e) {
    const msg = String(e);
    if (msg.includes('UNIQUE') || msg.includes('PRIMARY KEY')) fail(409, 'already_done');
    if (msg.includes('CHECK')) fail(409, 'not_enough');
    throw e;
  }
}

// ---------- enchères en direct ----------
// La carte est bloquée pendant l'enchère. Chaque mise est prélevée tout de suite ;
// la mise précédente est rendue à celui qui vient d'être dépassé. Mise dans les 30 dernières secondes = +30 s.

const SNIPE_MS = 30 * 1000;
const LISTING_TTL = 7 * 24 * 3600 * 1000; // (anciennes annonces sans date de fin : 7 jours)

const minBid = a => (a.current_bidder ? a.current_price + Math.max(1, Math.ceil(a.current_price * 0.05)) : a.start_price);

// Clôture les enchères terminées et rend les annonces expirées (appelé à chaque consultation du marché)
async function settleDue(db) {
  const now = Date.now();
  const { results } = await db.prepare("SELECT * FROM auctions WHERE status = 'open' AND ends_at <= ? LIMIT 25").bind(now).all();
  for (const a of results) {
    const stmts = [db.prepare("UPDATE auctions SET status = 'settled' WHERE id = ?").bind(a.id)];
    if (a.current_bidder) {
      stmts.push(
        upsertOwned(db, a.current_bidder, a.card_id, now),
        db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').bind(a.current_price, a.seller_id),
        db.prepare("INSERT INTO sales (card_id, price, kind, at) VALUES (?, ?, 'auction', ?)").bind(a.card_id, a.current_price, now),
        db.prepare(`INSERT INTO notifications (user_id, kind, card_id, price, ref, actor, created_at)
          SELECT ?, 'auction_sold', ?, ?, ?, name, ? FROM users WHERE id = ?`).bind(a.seller_id, a.card_id, a.current_price, a.id, now, a.current_bidder),
      );
    } else {
      stmts.push(upsertOwned(db, a.seller_id, a.card_id, now)); // personne n'a misé : la carte revient
    }
    try { await lockedBatch(db, `auction-end:${a.id}`, now, stmts); } catch { /* déjà clôturée par une autre requête */ }
  }
  // Annonce arrivée au bout de sa durée : la carte revient à son vendeur
  const old = await db.prepare(`SELECT * FROM listings WHERE status = 'open'
    AND COALESCE(expires_at, created_at + ?) <= ? LIMIT 25`).bind(LISTING_TTL, now).all();
  for (const l of old.results) {
    try {
      await lockedBatch(db, `listing:${l.id}`, now, [
        db.prepare("UPDATE listings SET status = 'expired', closed_at = ? WHERE id = ?").bind(now, l.id),
        upsertOwned(db, l.seller_id, l.card_id, now),
      ]);
    } catch { /* déjà traitée */ }
  }
}

function publicAuction(a, now = Date.now()) {
  return {
    id: a.id, cardId: a.card_id, seller: a.seller_name, bidder: a.bidder_name || null, price: a.current_price,
    startPrice: a.start_price, bids: a.bids, endsAt: a.ends_at, endsIn: Math.max(0, a.ends_at - now),
    status: a.status, minBid: minBid(a), sellerAvatar: a.seller_avatar || null, bidderAvatar: a.bidder_avatar || null,
  };
}

const AUCTION_SELECT = `SELECT a.*, s.name AS seller_name, s.avatar AS seller_avatar, b.name AS bidder_name, b.avatar AS bidder_avatar
  FROM auctions a JOIN users s ON s.id = a.seller_id LEFT JOIN users b ON b.id = a.current_bidder`;

route('POST', '/auctions', async ({ db, user, request }) => {
  const { cardId, startPrice, hours } = await body(request);
  const id = toInt(cardId);
  const p = toInt(startPrice);
  const h = toInt(hours);
  if (!SALE_HOURS.includes(h)) fail(400, 'bad_duration');
  const card = await db.prepare('SELECT rarity FROM cards WHERE id = ?').bind(id).first();
  if (!card) fail(404, 'no_card');
  if (!inRange(card.rarity, p)) fail(400, 'bad_price');
  const now = Date.now();
  const r = await db.prepare('UPDATE owned SET qty = qty - 1 WHERE user_id = ? AND card_id = ? AND qty >= 1').bind(user.id, id).run();
  if (r.meta.changes < 1) fail(409, 'not_owned');
  const res = await db.prepare(`INSERT INTO auctions (seller_id, card_id, start_price, current_price, ends_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`).bind(user.id, id, p, p, now + h * 3600 * 1000, now).run();
  await db.batch([
    bumpDay(db, user.id, 'listed', 1),
    notifyFans(db, 'fav_auction', id, p, res.meta.last_row_id, user, now),
  ]);
  return { ok: true, id: res.meta.last_row_id, owned: await ownedList(db, user.id) };
});

route('GET', '/auctions', async ({ db, url }) => {
  await settleDue(db);
  const p = url.searchParams;
  const where = ["a.status = 'open'"];
  const args = [];
  if (p.get('card')) { where.push('a.card_id = ?'); args.push(toInt(p.get('card'))); }
  if (p.get('rarity')) { where.push('c.rarity = ?'); args.push(toInt(p.get('rarity'))); }
  if (p.get('q')) { where.push('c.name LIKE ? AND c.rarity < 6'); args.push(`%${p.get('q')}%`); }
  const order = p.get('sort') === 'price' ? 'a.current_price ASC' : p.get('sort') === 'rarity' ? 'c.rarity DESC, a.ends_at ASC' : 'a.ends_at ASC';
  const { results } = await db.prepare(`${AUCTION_SELECT} JOIN cards c ON c.id = a.card_id
    WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 100`).bind(...args).all();
  return { auctions: results.map(a => publicAuction(a)), now: Date.now() };
}, false);

route('GET', '/auctions/(\\d+)', async ({ db, params }) => {
  await settleDue(db);
  const a = await db.prepare(`${AUCTION_SELECT} WHERE a.id = ?`).bind(toInt(params[0])).first();
  if (!a) fail(404, 'no_auction');
  const { results } = await db.prepare(`SELECT b.amount, b.at, u.name, u.avatar FROM bids b JOIN users u ON u.id = b.user_id
    WHERE b.auction_id = ? ORDER BY b.id DESC LIMIT 30`).bind(a.id).all();
  return { auction: publicAuction(a), bids: results, now: Date.now() };
}, false);

route('POST', '/auctions/(\\d+)/bid', async ({ db, user, params, request }) => {
  const id = toInt(params[0]);
  const amount = toInt((await body(request)).amount);
  const a = await db.prepare("SELECT * FROM auctions WHERE id = ? AND status = 'open'").bind(id).first();
  const now = Date.now();
  if (!a || a.ends_at <= now) fail(409, 'auction_over');
  if (a.seller_id === user.id) fail(409, 'own_auction');
  if (a.current_bidder === user.id) fail(409, 'already_top');
  if (!(amount >= minBid(a))) fail(400, 'bid_too_low');
  const rar = await db.prepare('SELECT rarity FROM cards WHERE id = ?').bind(a.card_id).first();
  if (amount > (MARKET_RANGE[rar.rarity][1] ?? PRICE_CAP)) fail(400, 'bid_too_high');
  if (user.coins < amount) fail(409, 'no_coins');
  const endsAt = a.ends_at - now < SNIPE_MS ? now + SNIPE_MS : a.ends_at;
  const stmts = [
    db.prepare('UPDATE users SET coins = coins - ? WHERE id = ?').bind(amount, user.id), // CHECK coins >= 0
    db.prepare(`UPDATE auctions SET current_price = ?, current_bidder = ?, bids = bids + 1, ends_at = ? WHERE id = ?`)
      .bind(amount, user.id, endsAt, id),
    db.prepare('INSERT INTO bids (auction_id, user_id, amount, at) VALUES (?, ?, ?, ?)').bind(id, user.id, amount, now),
  ];
  if (a.current_bidder) {
    stmts.push(db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').bind(a.current_price, a.current_bidder));
  }
  // Le verrou porte sur l'état de l'enchère : deux mises sur le même état, seule la première passe
  await lockedBatch(db, `bid:${id}:${a.bids}`, now, stmts);
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { ok: true, user: publicUser(fresh) };
});

// ---------- valeur des cartes (graphique) ----------

route('GET', '/card/(\\d+)/history', async ({ db, params, url }) => {
  const id = toInt(params[0]);
  const days = [7, 30, 90, 365].includes(toInt(url.searchParams.get('days'))) ? toInt(url.searchParams.get('days')) : 30;
  const since = Date.now() - days * 86400000;
  const { results } = await db.prepare(`SELECT date(at / 1000, 'unixepoch') AS day, AVG(price) AS avg, MIN(price) AS min,
      MAX(price) AS max, COUNT(*) AS n FROM sales WHERE card_id = ? AND at >= ? GROUP BY day ORDER BY day`).bind(id, since).all();
  return { days, points: results.map(r => ({ day: r.day, avg: Math.round(r.avg), min: r.min, max: r.max, n: r.n })) };
}, false);

// ---------- joueurs & échanges ----------

route('GET', '/players', async ({ db, url, user }) => {
  const q = (url.searchParams.get('q') || '').trim();
  if (!q || q.length > 24) return { players: [] };
  // Pseudos qui commencent par ce qui est tapé (% et _ pris au pied de la lettre)
  const { results } = await db.prepare("SELECT name FROM users WHERE name LIKE ? ESCAPE '!' AND id <> ? ORDER BY name COLLATE NOCASE LIMIT 8")
    .bind(`${q.replace(/[!%_]/g, '!$&')}%`, user.id).all();
  return { players: results.map(r => r.name) };
});

route('GET', '/players/([^/]+)', async ({ db, params, request }) => {
  await settleDue(db);
  const me = await viewer(request, db);
  const u = await db.prepare(`SELECT id, name, avatar, created_at, uniq, top, showcase, discord_id, title, style, opened,
    season, rank_pts, season_played, team_ovr FROM users WHERE name = ?`)
    .bind(decodeURIComponent(params[0])).first();
  if (!u) fail(404, 'no_player');
  const rank = u.uniq > 0
    ? (await db.prepare('SELECT COUNT(*) AS n FROM users WHERE uniq > ? OR (uniq = ? AND top > ?)').bind(u.uniq, u.uniq, u.top).first()).n + 1
    : null;
  const owned = await ownedList(db, u.id);
  const ownedSet = new Set(owned.map(([id]) => id));
  const showcase = (JSON.parse(u.showcase || '[]') || []).filter(id => ownedSet.has(id));
  const listings = (await db.prepare(`SELECT id, card_id, price, created_at FROM listings WHERE seller_id = ? AND status = 'open'
    ORDER BY id DESC LIMIT 24`).bind(u.id).all()).results;
  const auctions = (await db.prepare(`${AUCTION_SELECT} WHERE a.seller_id = ? AND a.status = 'open' ORDER BY a.ends_at LIMIT 24`)
    .bind(u.id).all()).results.map(a => publicAuction(a));
  // Statistiques détaillées : répartition par rareté, albums complétés, meilleures cartes, derniers gros tirages, amis
  const p = await cardPools(db);
  const byRarity = [0, 0, 0, 0, 0, 0, 0];
  for (const [id] of owned) byRarity[p.rarity.get(id) ?? 0] += 1;
  let albums = 0;
  for (const a of p.albums.values()) if (a.ids.every(id => ownedSet.has(id))) albums += 1;
  const best = owned.map(([id]) => id).sort((a, b) => (p.rarity.get(b) - p.rarity.get(a)) || a - b).slice(0, 6);
  const pulls = (await db.prepare('SELECT card_id, at FROM pulls WHERE user_id = ? ORDER BY id DESC LIMIT 8').bind(u.id).all()).results;
  const friends = (await db.prepare(`SELECT u.name, u.avatar FROM friends f JOIN users u ON u.id = f.friend_id
    WHERE f.user_id = ? AND f.status = 'accepted' ORDER BY f.created_at DESC LIMIT 60`).bind(u.id).all()).results;
  let friendship = 'none';
  if (me && me.id !== u.id) {
    const out = await db.prepare('SELECT status FROM friends WHERE user_id = ? AND friend_id = ?').bind(me.id, u.id).first();
    const inc = await db.prepare('SELECT status FROM friends WHERE user_id = ? AND friend_id = ?').bind(u.id, me.id).first();
    friendship = out?.status === 'accepted' ? 'friends' : out ? 'outgoing' : inc ? 'incoming' : 'none';
  }
  return {
    name: u.name, avatar: u.avatar, since: u.created_at, discord: !!u.discord_id, uniq: u.uniq, top: u.top, rank,
    showcase, listings, auctions, cards: owned, title: u.title || 'rookie', style: parseStyle(u.style),
    opened: u.opened, byRarity, albums, albumsTotal: p.albums.size, best, pulls, friends, friendship,
    league: u.season === seasonKey() && u.season_played > 0 ? u.rank_pts : null, teamOvr: u.team_ovr,
  };
}, false);

const SHOWCASE_MAX = 8;
route('PUT', '/me/showcase', async ({ db, user, request }) => {
  const list = cardIds((await body(request)).cards);
  if (!list || list.length > SHOWCASE_MAX) fail(400, 'bad_showcase');
  if (!(await hasAll(db, user.id, list))) fail(409, 'not_owned');
  await db.prepare('UPDATE users SET showcase = ? WHERE id = ?').bind(JSON.stringify(list), user.id).run();
  return { ok: true, showcase: list };
});

route('GET', '/me/showcase', async ({ user }) => ({ showcase: JSON.parse(user.showcase || '[]') || [] }));

const MAX_TRADE_CARDS = 10;

// Le GOAT ne peut pas être échangé (seulement vendu au marché, 150 000 € minimum)
async function hasGoat(db, ids) {
  if (!ids.length) return false;
  const r = await db.prepare(`SELECT 1 FROM cards WHERE rarity = 6 AND id IN (${ids.map(() => '?').join(',')}) LIMIT 1`)
    .bind(...ids).first();
  return !!r;
}

function cardIds(list) {
  if (!Array.isArray(list)) return null;
  const ids = [...new Set(list.map(toInt))];
  return ids.every(i => i > 0) ? ids : null;
}

async function hasAll(db, userId, ids) {
  if (!ids.length) return true;
  const { results } = await db.prepare(
    `SELECT COUNT(*) AS n FROM owned WHERE user_id = ? AND qty > 0 AND card_id IN (${ids.map(() => '?').join(',')})`)
    .bind(userId, ...ids).all();
  return results[0].n === ids.length;
}

route('POST', '/trades', async ({ db, user, request }) => {
  const b = await body(request);
  const give = cardIds(b.give);
  const want = cardIds(b.want);
  if (!give || !want || give.length + want.length === 0) fail(400, 'bad_trade');
  if (give.length > MAX_TRADE_CARDS || want.length > MAX_TRADE_CARDS) fail(400, 'too_many_cards');
  if (await hasGoat(db, [...give, ...want])) fail(400, 'goat_untradable');
  const to = await db.prepare('SELECT id FROM users WHERE name = ?').bind(String(b.to || '')).first();
  if (!to) fail(404, 'no_player');
  if (to.id === user.id) fail(400, 'self_trade');
  if (!(await hasAll(db, user.id, give))) fail(409, 'not_owned');
  if (!(await hasAll(db, to.id, want))) fail(409, 'they_dont_own');
  await db.prepare('INSERT INTO trades (from_id, to_id, give, want, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(user.id, to.id, JSON.stringify(give), JSON.stringify(want), Date.now()).run();
  return { ok: true };
});

route('GET', '/trades', async ({ db, user }) => {
  const { results } = await db.prepare(`SELECT t.id, t.give, t.want, t.status, t.created_at, t.closed_at,
      f.name AS from_name, d.name AS to_name, t.from_id = ? AS outgoing
    FROM trades t JOIN users f ON f.id = t.from_id JOIN users d ON d.id = t.to_id
    WHERE t.from_id = ? OR t.to_id = ? ORDER BY (t.status = 'pending') DESC, t.id DESC LIMIT 60`)
    .bind(user.id, user.id, user.id).all();
  return {
    trades: results.map(t => ({ ...t, give: JSON.parse(t.give), want: JSON.parse(t.want), outgoing: !!t.outgoing })),
  };
});

route('POST', '/trades/(\\d+)/(accept|decline|cancel)', async ({ db, user, params }) => {
  const id = toInt(params[0]);
  const action = params[1];
  const t = await db.prepare("SELECT * FROM trades WHERE id = ? AND status = 'pending'").bind(id).first();
  if (!t) fail(404, 'no_trade');
  const now = Date.now();
  if (action === 'cancel' || action === 'decline') {
    if ((action === 'cancel' ? t.from_id : t.to_id) !== user.id) fail(403, 'forbidden');
    await lockedBatch(db, `trade:${id}`, now, [
      db.prepare('UPDATE trades SET status = ?, closed_at = ? WHERE id = ?')
        .bind(action === 'cancel' ? 'cancelled' : 'declined', now, id),
    ]);
    return { ok: true };
  }
  if (t.to_id !== user.id) fail(403, 'forbidden');
  const give = JSON.parse(t.give);
  const want = JSON.parse(t.want);
  if (await hasGoat(db, [...give, ...want])) fail(400, 'goat_untradable');
  if (!(await hasAll(db, t.from_id, give))) fail(409, 'they_dont_own');
  if (!(await hasAll(db, t.to_id, want))) fail(409, 'not_owned');
  const move = (from, to, cid) => [
    db.prepare('UPDATE owned SET qty = qty - 1 WHERE user_id = ? AND card_id = ?').bind(from, cid), // CHECK qty >= 0
    upsertOwned(db, to, cid, now),
  ];
  await lockedBatch(db, `trade:${id}`, now, [
    db.prepare("UPDATE trades SET status = 'accepted', closed_at = ? WHERE id = ?").bind(now, id),
    ...give.flatMap(c => move(t.from_id, t.to_id, c)),
    ...want.flatMap(c => move(t.to_id, t.from_id, c)),
  ]);
  return { ok: true, owned: await ownedList(db, user.id) };
});

// ---------- missions, titres et style du profil ----------

// Tout ce qui sert aux missions et aux titres, recalculé côté serveur à partir de la collection
async function progress(db, user) {
  const p = await cardPools(db);
  const owned = await ownedList(db, user.id);
  const have = new Set(owned.map(([id]) => id));
  const albums = [];
  for (const [club, a] of p.albums) {
    const n = a.ids.reduce((k, id) => k + (have.has(id) ? 1 : 0), 0);
    albums.push({ club, have: n, total: a.ids.length, ...a.reward });
  }
  const sold = await db.prepare("SELECT COUNT(*) AS n FROM listings WHERE seller_id = ? AND status = 'sold'").bind(user.id).first();
  const claimed = new Set((await db.prepare('SELECT mission FROM claims WHERE user_id = ?').bind(user.id).all())
    .results.map(r => r.mission));
  const stats = {
    uniq: have.size, opened: user.opened, sold: sold.n,
    top: owned.filter(([id]) => p.rarity.get(id) >= HISTORIC).length,
    goat: owned.some(([id]) => p.rarity.get(id) === 6) ? 1 : 0,
    albums: albums.filter(a => a.have === a.total).length,
    wins: user.wins || 0,
  };
  const missions = [];
  // Missions du jour : compteurs remis à zéro chaque jour, réclamation propre à la date
  const day = user.day_at === today() ? { opened: user.day_opened, listed: user.day_listed, won: user.day_won || 0 }
    : { opened: 0, listed: 0, won: 0 };
  for (const [k, stat, goal, coins, packs] of DAILY_MISSIONS) {
    const key = `day:${today()}:${k}`;
    missions.push({ id: `day:${k}`, key, kind: 'day', task: k, goal, have: Math.min(day[stat], goal), coins, packs,
      done: day[stat] >= goal, claimed: claimed.has(key) });
  }
  for (const [kind, steps] of Object.entries(MISSIONS)) {
    const stat = kind === 'col' ? 'uniq' : kind === 'packs' ? 'opened' : kind;
    for (const [goal, coins, packs] of steps) {
      const id = `${kind}:${goal}`;
      missions.push({ id, kind, goal, have: Math.min(stats[stat], goal), coins, packs, done: stats[stat] >= goal, claimed: claimed.has(id) });
    }
  }
  for (const a of albums) {
    const id = `album:${a.club}`;
    missions.push({
      id, kind: 'album', club: a.club, goal: a.total, have: a.have, coins: a.coins, packs: a.packs,
      stars: a.stars, done: a.have === a.total, claimed: claimed.has(id),
    });
  }
  const titles = TITLES.map(([key, stat, n]) => ({ key, unlocked: !stat || stats[stat] >= n }));
  return { stats, missions, titles };
}

route('GET', '/missions', async ({ db, user }) => progress(db, user));

route('POST', '/missions/claim', async ({ db, user, request }) => {
  const id = String((await body(request)).id || '');
  const { missions } = await progress(db, user);
  const m = missions.find(x => x.id === id);
  if (!m) fail(404, 'no_mission');
  if (!m.done) fail(409, 'mission_todo');
  if (m.claimed) fail(409, 'already_done');
  await claimReward(db, user.id, m.key || id, m.coins, m.packs);
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { ok: true, coins: m.coins, packs: m.packs, user: publicUser(fresh) };
});

// Toutes les récompenses prêtes d'un coup
route('POST', '/missions/claim-all', async ({ db, user }) => {
  const { missions } = await progress(db, user);
  let coins = 0;
  let packs = 0;
  let n = 0;
  for (const m of missions.filter(x => x.done && !x.claimed)) {
    try {
      await claimReward(db, user.id, m.key || m.id, m.coins, m.packs);
      coins += m.coins; packs += m.packs; n += 1;
    } catch (e) { if (!(e instanceof ApiError)) throw e; } // déjà récupérée entre-temps
  }
  if (!n) fail(409, 'already_done');
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { ok: true, n, coins, packs, user: publicUser(fresh) };
});

// La clé primaire de « claims » empêche de toucher deux fois la même récompense
async function claimReward(db, userId, id, coins, packs) {
  try {
    await db.batch([
      db.prepare('INSERT INTO claims (user_id, mission, at) VALUES (?, ?, ?)').bind(userId, id, Date.now()),
      db.prepare('UPDATE users SET coins = coins + ?, bonus = bonus + ? WHERE id = ?').bind(coins, packs, userId),
    ]);
  } catch (e) {
    if (String(e).includes('UNIQUE') || String(e).includes('PRIMARY KEY')) fail(409, 'already_done');
    throw e;
  }
}

// ---------- favoris & notifications ----------

const MAX_FAVORITES = 300;
route('GET', '/favorites', async ({ db, user }) => ({
  favorites: (await db.prepare('SELECT card_id FROM favorites WHERE user_id = ?').bind(user.id).all()).results.map(r => r.card_id),
}));

async function setFavorite({ db, user, params, request }) {
  const id = toInt(params[0]);
  if (request.method === 'DELETE') {
    await db.prepare('DELETE FROM favorites WHERE user_id = ? AND card_id = ?').bind(user.id, id).run();
  } else {
    if (!(await db.prepare('SELECT 1 FROM cards WHERE id = ?').bind(id).first())) fail(404, 'no_card');
    const n = await db.prepare('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?').bind(user.id).first();
    if (n.n >= MAX_FAVORITES) fail(409, 'too_many_favorites');
    await db.prepare('INSERT OR IGNORE INTO favorites (user_id, card_id, created_at) VALUES (?, ?, ?)').bind(user.id, id, Date.now()).run();
  }
  return { ok: true };
}
route('PUT', '/favorites/(\\d+)', setFavorite);
route('DELETE', '/favorites/(\\d+)', setFavorite);

// ---------- matchs (amicaux) ----------

// Notes, postes, clubs et nations de toutes les cartes (une fois par instance).
// Les postes ne sont pas dans la base : on les lit dans le catalogue public (et le fichier secret pour le GOAT).
let matchCards = null;
async function matchCatalog(db, env, url) {
  if (matchCards) return matchCards;
  const { results } = await db.prepare('SELECT id, rarity, qid, flag, club_id FROM cards').all();
  const pos = new Map();
  try {
    const res = await env.ASSETS.fetch(new URL('/data/cards.json', url));
    for (const row of (await res.json()).cards) pos.set(row[0], row[3]);
  } catch { /* sans postes : tout le monde est compté milieu */ }
  for (const [id, row] of Object.entries(SECRET_CARDS)) pos.set(Number(id), row[3]);
  const ratings = ratingTable(results);
  matchCards = new Map(results.map(r => [r.id,
    { id: r.id, rating: ratings.get(r.id), pos: pos.get(r.id) || null, club: r.club_id, flag: r.flag, qid: r.qid }]));
  return matchCards;
}

function parseTeam(raw) {
  try {
    const team = JSON.parse(raw || 'null');
    if (team && FORMATIONS[team.f] && Array.isArray(team.s) && team.s.length === TEAM_SIZE) return team;
  } catch { /* équipe illisible : comme pas d'équipe */ }
  return null;
}

// Équipe d'un joueur telle qu'elle joue : une carte qu'il ne possède plus laisse sa place vide
async function loadTeam(db, catalog, userId, raw) {
  const team = parseTeam(raw) || { f: DEFAULT_FORMATION, s: Array(TEAM_SIZE).fill(null) };
  const ids = team.s.filter(id => Number.isInteger(id));
  const owned = new Set(ids.length ? (await db.prepare(
    `SELECT card_id FROM owned WHERE user_id = ? AND qty > 0 AND card_id IN (${ids.map(() => '?').join(',')})`)
    .bind(userId, ...ids).all()).results.map(r => r.card_id) : []);
  const s = team.s.map(id => (owned.has(id) && catalog.has(id) ? id : null));
  const players = s.map(id => (id ? catalog.get(id) : null));
  return { f: team.f, s, players, stats: teamStats(team.f, players) };
}

// Ce qu'on garde d'une équipe dans un match (la feuille de match ne change plus ensuite)
const teamSheet = t => ({
  f: t.f, s: t.s, eff: t.stats.eff, ovr: t.stats.overall, attack: t.stats.attack, midfield: t.stats.midfield,
  defense: t.stats.defense, keeper: t.stats.keeper, collective: t.stats.collective,
});

function matchPayload(m) {
  return {
    id: m.id, at: m.at, score: [m.hs, m.aws], events: JSON.parse(m.events), kind: m.kind || 'friendly', pts: m.pts, reward: m.reward,
    awayReward: m.away_reward, startAt: m.start_at, now: Date.now(), // (heure du serveur : les deux joueurs se calent dessus)
    home: { name: m.home_name, avatar: m.home_avatar, ...JSON.parse(m.home_team) },
    away: { name: m.away_name, avatar: m.away_avatar, ...JSON.parse(m.away_team), bot: m.away_id === BOT_ID },
  };
}
const BOT_ID = 'bot'; // adversaire « IA » d'un match (pas un compte)
const MATCH_SELECT = `SELECT m.*, h.name AS home_name, h.avatar AS home_avatar,
    COALESCE(a.name, json_extract(m.away_team, '$.name')) AS away_name, a.avatar AS away_avatar
  FROM matches m JOIN users h ON h.id = m.home_id LEFT JOIN users a ON a.id = m.away_id`;
const MATCH_GAP_MS = 4000;     // un match toutes les 4 secondes au plus

route('GET', '/team', async ({ db, env, url, user }) => {
  const catalog = await matchCatalog(db, env, url);
  const team = await loadTeam(db, catalog, user.id, user.team);
  return { team: { f: team.f, s: team.s }, saved: !!user.team };
});

route('PUT', '/team', async ({ db, env, url, user, request }) => {
  const b = await body(request);
  if (!FORMATIONS[b.f] || !Array.isArray(b.s) || b.s.length !== TEAM_SIZE) fail(400, 'bad_team');
  const s = b.s.map(id => (id === null ? null : toInt(id)));
  const ids = s.filter(id => id !== null);
  if (ids.some(id => !Number.isInteger(id)) || new Set(ids).size !== ids.length) fail(400, 'bad_team');
  const catalog = await matchCatalog(db, env, url);
  const qids = ids.map(id => catalog.get(id)?.qid);
  if (qids.some(q => !q)) fail(400, 'bad_team');
  if (new Set(qids).size !== qids.length) fail(400, 'team_same_player');
  const team = await loadTeam(db, catalog, user.id, JSON.stringify({ f: b.f, s }));
  if (team.s.filter(Boolean).length !== ids.length) fail(409, 'not_owned');
  await db.prepare('UPDATE users SET team = ?, team_ovr = ? WHERE id = ?')
    .bind(JSON.stringify({ f: team.f, s: team.s }), team.stats.overall, user.id).run();
  return { ok: true, ovr: team.stats.overall };
});

// € gagnés en non classé sur les dernières 24 heures
async function unrankedEarned(db, userId, now) {
  return (await db.prepare(`SELECT COALESCE(SUM(CASE WHEN home_id = ?1 THEN reward ELSE away_reward END), 0) AS n FROM matches
    WHERE kind IN ('friendly', 'live') AND (home_id = ?1 OR (away_id = ?1 AND kind = 'live')) AND at >= ?2`)
    .bind(userId, now - UNRANKED_WINDOW_MS).first()).n;
}

// Non classé : les équipes de mes amis (et l'IA, toujours disponible), et ce que j'ai déjà gagné sur 24 h
route('GET', '/match/opponents', async ({ db, user }) => {
  const { results } = await db.prepare(`SELECT u.name, u.avatar, u.title, u.team_ovr AS ovr FROM friends f JOIN users u ON u.id = f.friend_id
    WHERE f.user_id = ? AND f.status = 'accepted' AND u.team IS NOT NULL ORDER BY u.team_ovr DESC, u.name LIMIT 100`).bind(user.id).all();
  return { opponents: results, ovr: user.team ? user.team_ovr : null, earned: await unrankedEarned(db, user.id, Date.now()), cap: UNRANKED_CAP };
});

// Non classé (type « friendly ») : autant de matchs qu'on veut, contre l'IA ({ bot: true }) ou l'équipe d'un joueur
// ({ opponent }), qu'il soit en ligne ou non. 10 € par victoire, 5 € sinon, 200 € au plus sur 24 heures.
route('POST', '/match', async ({ db, env, url, user, request }) => {
  const b = await body(request);
  let opp = null;
  if (!b.bot) {
    opp = await db.prepare('SELECT id, name, team FROM users WHERE name = ?').bind(String(b.opponent || '')).first();
    if (!opp) fail(404, 'no_player');
    if (opp.id === user.id) fail(400, 'match_self');
    if (!opp.team) fail(409, 'no_team');
  }
  const now = Date.now();
  const last = await db.prepare('SELECT at FROM matches WHERE home_id = ? ORDER BY id DESC LIMIT 1').bind(user.id).first();
  if (last && now - last.at < MATCH_GAP_MS) fail(429, 'match_slow');
  const catalog = await matchCatalog(db, env, url);
  const home = await loadTeam(db, catalog, user.id, user.team);
  if (home.s.some(id => !id)) fail(409, 'team_incomplete');
  const away = opp ? await loadTeam(db, catalog, opp.id, opp.team)
    : botTeam(catalog, home, user.season === seasonKey() ? user.rank_pts : 0); // (IA au niveau de ton rang)
  const awayId = opp ? opp.id : BOT_ID;
  const seed = randomInt(2 ** 31);
  const result = simulate({ formation: home.f, stats: home.stats }, { formation: away.f, stats: away.stats }, seed);
  const [a, c] = result.score;
  const outcome = a > c ? 'win' : a === c ? 'draw' : 'loss';
  const reward = Math.min(UNRANKED_REWARD[outcome], Math.max(0, UNRANKED_CAP - await unrankedEarned(db, user.id, now)));
  const awaySheet = { ...teamSheet(away), ...(opp ? {} : { name: away.name, tier: away.tier }) };
  const [ins] = await db.batch([
    db.prepare(`INSERT INTO matches (home_id, away_id, home_team, away_team, hs, aws, events, seed, at, reward)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(user.id, awayId, JSON.stringify(teamSheet(home)), JSON.stringify(awaySheet),
      a, c, JSON.stringify(result.events), seed, now, reward),
    db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').bind(reward, user.id),
  ]);
  const m = await db.prepare(`${MATCH_SELECT} WHERE m.id = ?`).bind(ins.meta.last_row_id).first();
  return { match: matchPayload(m) };
});

route('GET', '/matches', async ({ db, user }) => {
  const { results } = await db.prepare(`SELECT m.id, m.at, m.hs, m.aws, m.kind, m.pts, m.away_id = '${BOT_ID}' AS bot,
      h.name AS home_name, h.avatar AS home_avatar, COALESCE(a.name, json_extract(m.away_team, '$.name')) AS away_name, a.avatar AS away_avatar
    FROM matches m JOIN users h ON h.id = m.home_id LEFT JOIN users a ON a.id = m.away_id
    WHERE m.home_id = ?1 OR m.away_id = ?1 ORDER BY m.id DESC LIMIT 20`).bind(user.id).all();
  return { matches: results.map(m => ({ id: m.id, at: m.at, score: [m.hs, m.aws], home: m.home_name, away: m.away_name, kind: m.kind, pts: m.pts, bot: !!m.bot,
    homeAvatar: m.home_avatar, awayAvatar: m.away_avatar })) };
});

route('GET', '/match/(\\d+)', async ({ db, params }) => {
  const m = await db.prepare(`${MATCH_SELECT} WHERE m.id = ?`).bind(Number(params[0])).first();
  if (!m) fail(404, 'no_match');
  return { match: matchPayload(m) };
});

// ---------- matchs classés & saisons ----------

// Nouvelle saison : récompense selon le rang atteint (si on a joué en classé), puis la moitié des points est gardée.
// Une seule fois par joueur et par saison (la condition sur l'ancienne saison bloque un double passage).
async function settleSeason(db, user) {
  const current = seasonKey();
  if (user.season === current) return user;
  const played = user.season && user.season_played > 0;
  const tier = rankOf(user.rank_pts).tier;
  const [coins, packs, prestige] = played ? SEASON_REWARDS[tier] : [0, 0, 0];
  const keep = played ? Math.floor(user.rank_pts / 2) : 0;
  const res = await db.prepare(`UPDATE users SET season = ?1, rank_pts = ?2, season_played = 0, coins = coins + ?3, bonus = bonus + ?4,
      gifts = CASE WHEN ?5 > 0 THEN json_set(gifts, '$.prestige', COALESCE(json_extract(gifts, '$.prestige'), 0) + CAST(?5 AS INTEGER)) ELSE gifts END
    WHERE id = ?6 AND season IS ?7`).bind(current, keep, coins, packs, prestige, user.id, user.season ?? null).run();
  if (res.meta.changes && played) {
    await db.prepare(`INSERT OR IGNORE INTO season_results (user_id, season, pts, tier, coins, packs, prestige, at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(user.id, user.season, user.rank_pts, tier, coins, packs, prestige, Date.now()).run();
  }
  return { ...user, season: current, rank_pts: keep, season_played: 0 };
}

const dayStart = () => Date.parse(`${today()}T00:00:00Z`);

// ---------- IA (quand aucun vrai joueur n'est disponible) ----------

const BOT_NAMES = ['Tiki-Taka', 'Catenaccio', 'Total Football', 'Gegenpress', 'Joga Bonito', 'Galácticos', 'Kick and Rush', 'Samba FC'];

// Équipe IA calée sur celle du joueur : même formation, et à chaque place un joueur du même poste dont la note
// est la plus proche possible de la note (collectif compris) du joueur à cette place, plus ou moins selon son rang :
// une IA facile en Bronze, de plus en plus forte en montant (BOT_LEVEL)
function botTeam(catalog, home, pts = 0) {
  const tier = rankOf(pts).tier;
  const offset = BOT_LEVEL[tier];
  const slots = FORMATIONS[home.f];
  const all = [...catalog.values()].filter(c => c.rating < 99); // (jamais le GOAT)
  const used = new Set();
  const s = slots.map((pos, i) => {
    const target = home.stats.eff[i] + offset;
    for (let gap = 0; gap <= 40; gap += 1) {
      const pool = all.filter(c => (c.pos || 'MF') === pos && Math.abs(c.rating - target) <= gap && !used.has(c.qid));
      if (pool.length) {
        const c = pool[randomInt(pool.length)];
        used.add(c.qid);
        return c.id;
      }
    }
    return null;
  });
  const players = s.map(id => (id ? catalog.get(id) : null));
  return { f: home.f, s, players, stats: teamStats(home.f, players), tier, name: `IA · ${BOT_NAMES[randomInt(BOT_NAMES.length)]}` };
}

// Matchs classés joués aujourd'hui contre de vrais joueurs, et contre l'IA sur les 2 dernières heures
async function rankedCounts(db, userId, now) {
  const human = (await db.prepare(`SELECT COUNT(*) AS n FROM matches
    WHERE home_id = ? AND kind = 'ranked' AND away_id <> ? AND at >= ?`).bind(userId, BOT_ID, dayStart()).first()).n;
  const { results: bots } = await db.prepare(`SELECT at FROM matches WHERE home_id = ? AND kind = 'ranked' AND away_id = ? AND at >= ?
    ORDER BY at`).bind(userId, BOT_ID, now - BOT_WINDOW_MS).all();
  return {
    humanLeft: Math.max(0, RANKED_PER_DAY - human),
    botLeft: Math.max(0, BOT_MATCHES - bots.length),
    // (quand une place contre l'IA se libère : 2 h après le plus ancien des 5 derniers)
    botNext: bots.length >= BOT_MATCHES ? bots[bots.length - BOT_MATCHES].at + BOT_WINDOW_MS : null,
  };
}

// Vrais adversaires possibles : une équipe, pas déjà affrontés 2 fois aujourd'hui, les plus proches au classement
async function humanPool(db, userId, pts) {
  const { results } = await db.prepare(`SELECT id, name, team, CASE WHEN season = ?1 THEN rank_pts ELSE 0 END AS pts FROM users
    WHERE team IS NOT NULL AND id <> ?2 AND id NOT IN (
      SELECT away_id FROM matches WHERE home_id = ?2 AND kind = 'ranked' AND at >= ?3 GROUP BY away_id HAVING COUNT(*) >= ?4)
    ORDER BY ABS(CASE WHEN season = ?1 THEN rank_pts ELSE 0 END - ?5) LIMIT 8`)
    .bind(seasonKey(), userId, dayStart(), RANKED_SAME_OPP, pts).all();
  return results;
}

route('GET', '/ranked', async ({ db, user }) => {
  const me = await settleSeason(db, user);
  const season = seasonKey();
  const counts = await rankedCounts(db, user.id, Date.now());
  const humans = counts.humanLeft > 0 ? (await humanPool(db, user.id, me.rank_pts)).length : 0;
  const { results: top } = await db.prepare(`SELECT name, avatar, title, rank_pts AS pts, team_ovr AS ovr FROM users
    WHERE season = ? AND season_played > 0 ORDER BY rank_pts DESC, wins DESC LIMIT 50`).bind(season).all();
  const pos = me.season_played > 0 ? (await db.prepare(`SELECT COUNT(*) + 1 AS n FROM users
    WHERE season = ? AND season_played > 0 AND rank_pts > ?`).bind(season, me.rank_pts).first()).n : null;
  const last = await db.prepare('SELECT * FROM season_results WHERE user_id = ? ORDER BY season DESC LIMIT 1').bind(user.id).first();
  return {
    season, ends: seasonEnd(), pts: me.rank_pts, played: me.season_played, wins: user.wins || 0, pos,
    perDay: RANKED_PER_DAY, ...counts, vsBot: !(counts.humanLeft > 0 && humans > 0),
    hasTeam: !!user.team, top, last: last || null,
  };
});

route('POST', '/match/ranked', async ({ db, env, url, user }) => {
  const me = await settleSeason(db, user);
  const now = Date.now();
  const last = await db.prepare('SELECT at FROM matches WHERE home_id = ? ORDER BY id DESC LIMIT 1').bind(user.id).first();
  if (last && now - last.at < MATCH_GAP_MS) fail(429, 'match_slow');
  const catalog = await matchCatalog(db, env, url);
  const home = await loadTeam(db, catalog, user.id, user.team);
  if (home.s.some(id => !id)) fail(409, 'team_incomplete');
  // Un vrai joueur s'il en reste un de disponible (et des matchs classés dans la journée), sinon l'IA
  const counts = await rankedCounts(db, user.id, now);
  const pool = counts.humanLeft > 0 ? await humanPool(db, user.id, me.rank_pts) : [];
  let away; let awayId; let oppPts; let rewards;
  if (pool.length) {
    const opp = pool[randomInt(pool.length)];
    away = await loadTeam(db, catalog, opp.id, opp.team);
    awayId = opp.id;
    oppPts = opp.pts;
    rewards = RANKED_REWARD;
  } else {
    if (counts.botLeft <= 0) fail(429, counts.humanLeft > 0 ? 'bot_limit' : 'ranked_limit');
    away = botTeam(catalog, home, me.rank_pts);
    awayId = BOT_ID;
    oppPts = me.rank_pts; // (l'IA est à ton niveau : victoire et défaite valent comme contre un égal)
    rewards = BOT_REWARD;
  }
  const seed = randomInt(2 ** 31);
  const result = simulate({ formation: home.f, stats: home.stats }, { formation: away.f, stats: away.stats }, seed);
  const [a, b] = result.score;
  const outcome = a > b ? 'win' : a === b ? 'draw' : 'loss';
  const delta = Math.max(-me.rank_pts, pointsDelta(me.rank_pts, oppPts, outcome)); // (jamais en dessous de 0 point)
  const coins = rewards[outcome];
  const won = outcome === 'win' ? 1 : 0;
  const awaySheet = { ...teamSheet(away), ...(awayId === BOT_ID ? { name: away.name, tier: away.tier } : {}) };
  const stmts = [
    db.prepare(`INSERT INTO matches (home_id, away_id, home_team, away_team, hs, aws, events, seed, at, kind, pts, reward)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ranked', ?, ?)`).bind(user.id, awayId, JSON.stringify(teamSheet(home)),
      JSON.stringify(awaySheet), a, b, JSON.stringify(result.events), seed, now, delta, coins),
    db.prepare(`UPDATE users SET rank_pts = MAX(0, rank_pts + ?), coins = coins + ?, season_played = season_played + 1,
      wins = wins + ? WHERE id = ?`).bind(delta, coins, won, user.id),
  ];
  if (won) stmts.push(bumpDay(db, user.id, 'won', 1));
  const [ins] = await db.batch(stmts);
  const m = await db.prepare(`${MATCH_SELECT} WHERE m.id = ?`).bind(ins.meta.last_row_id).first();
  return { match: matchPayload(m), before: me.rank_pts, after: Math.max(0, me.rank_pts + delta) };
});

// ---------- défis en direct (1 contre 1) ----------
// A défie B ; B reçoit une notification et une fenêtre « Accepter / Refuser » ; s'il accepte, le serveur joue le match
// tout de suite et fixe un coup d'envoi commun quelques secondes plus tard : les deux regardent le même match en même temps.
const CHALLENGE_TTL = 2 * 60 * 1000;  // une demande sans réponse expire au bout de 2 minutes
const KICKOFF_DELAY = 8000;           // compte à rebours avant le coup d'envoi

const challengeStatus = (c, now) => (c.status === 'pending' && now - c.created_at > CHALLENGE_TTL ? 'expired' : c.status);
const CHALLENGE_SELECT = `SELECT c.*, f.name AS from_name, f.avatar AS from_avatar, f.team_ovr AS from_ovr,
    t.name AS to_name, t.avatar AS to_avatar, t.team_ovr AS to_ovr
  FROM challenges c JOIN users f ON f.id = c.from_id JOIN users t ON t.id = c.to_id`;
const publicChallenge = (c, now) => ({
  id: c.id, status: challengeStatus(c, now), from: c.from_name, fromAvatar: c.from_avatar, fromOvr: c.from_ovr,
  to: c.to_name, toAvatar: c.to_avatar, toOvr: c.to_ovr, expiresAt: c.created_at + CHALLENGE_TTL, matchId: c.match_id,
});

route('POST', '/challenge', async ({ db, env, url, user, request }) => {
  const b = await body(request);
  const opp = await db.prepare('SELECT id, name, team FROM users WHERE name = ?').bind(String(b.opponent || '')).first();
  if (!opp) fail(404, 'no_player');
  if (opp.id === user.id) fail(400, 'match_self');
  if (!opp.team) fail(409, 'no_team');
  const catalog = await matchCatalog(db, env, url);
  const home = await loadTeam(db, catalog, user.id, user.team);
  if (home.s.some(id => !id)) fail(409, 'team_incomplete');
  const now = Date.now();
  // une seule demande en attente à la fois
  const busy = await db.prepare("SELECT id FROM challenges WHERE from_id = ? AND status = 'pending' AND created_at > ?")
    .bind(user.id, now - CHALLENGE_TTL).first();
  if (busy) fail(409, 'challenge_pending');
  const res = await db.prepare('INSERT INTO challenges (from_id, to_id, created_at) VALUES (?, ?, ?)').bind(user.id, opp.id, now).run();
  const id = res.meta.last_row_id;
  await db.prepare(`INSERT INTO notifications (user_id, kind, card_id, ref, actor, created_at) VALUES (?, 'challenge', 0, ?, ?, ?)`)
    .bind(opp.id, id, user.name, now).run();
  const c = await db.prepare(`${CHALLENGE_SELECT} WHERE c.id = ?`).bind(id).first();
  return { challenge: publicChallenge(c, now) };
});

// Mes défis : ceux qu'on m'envoie (en attente), et le dernier que j'ai envoyé
route('GET', '/challenges', async ({ db, user }) => {
  const now = Date.now();
  const { results } = await db.prepare(`${CHALLENGE_SELECT} WHERE c.to_id = ? AND c.status = 'pending' AND c.created_at > ?
    ORDER BY c.id DESC LIMIT 5`).bind(user.id, now - CHALLENGE_TTL).all();
  const out = await db.prepare(`${CHALLENGE_SELECT} WHERE c.from_id = ? AND c.created_at > ? ORDER BY c.id DESC LIMIT 1`)
    .bind(user.id, now - 5 * 60 * 1000).first();
  return { incoming: results.map(c => publicChallenge(c, now)), outgoing: out ? publicChallenge(out, now) : null };
});

route('GET', '/challenge/(\\d+)', async ({ db, user, params }) => {
  const c = await db.prepare(`${CHALLENGE_SELECT} WHERE c.id = ?`).bind(Number(params[0])).first();
  if (!c || (c.from_id !== user.id && c.to_id !== user.id)) fail(404, 'no_challenge');
  return { challenge: publicChallenge(c, Date.now()), mine: c.from_id === user.id };
});

route('POST', '/challenge/(\\d+)/(accept|decline|cancel)', async ({ db, env, url, user, params }) => {
  const now = Date.now();
  const c = await db.prepare(`${CHALLENGE_SELECT} WHERE c.id = ?`).bind(Number(params[0])).first();
  if (!c) fail(404, 'no_challenge');
  const action = params[1];
  if (action === 'cancel' ? c.from_id !== user.id : c.to_id !== user.id) fail(403, 'not_yours');
  const st = challengeStatus(c, now);
  if (st === 'expired') fail(409, 'challenge_expired');
  if (st !== 'pending') fail(409, 'challenge_closed');
  if (action !== 'accept') {
    await db.prepare("UPDATE challenges SET status = ? WHERE id = ? AND status = 'pending'")
      .bind(action === 'cancel' ? 'cancelled' : 'declined', c.id).run();
    return { ok: true };
  }
  // Accepté : les deux équipes telles qu'elles sont maintenant
  const catalog = await matchCatalog(db, env, url);
  const challenger = await db.prepare('SELECT * FROM users WHERE id = ?').bind(c.from_id).first();
  const home = await loadTeam(db, catalog, challenger.id, challenger.team);
  const away = await loadTeam(db, catalog, user.id, user.team);
  if (away.s.some(id => !id)) fail(409, 'team_incomplete');
  // (une seule acceptation possible, même avec deux clics)
  const lock = await db.prepare("UPDATE challenges SET status = 'accepted' WHERE id = ? AND status = 'pending'").bind(c.id).run();
  if (lock.meta.changes < 1) fail(409, 'challenge_closed');
  const seed = randomInt(2 ** 31);
  const result = simulate({ formation: home.f, stats: home.stats }, { formation: away.f, stats: away.stats }, seed);
  const [a, b] = result.score;
  const outcome = side => { const [me, them] = side === 0 ? [a, b] : [b, a]; return me > them ? 'win' : me === them ? 'draw' : 'loss'; };
  const pay = async (uid, side) => Math.min(UNRANKED_REWARD[outcome(side)], Math.max(0, UNRANKED_CAP - await unrankedEarned(db, uid, now)));
  const homeReward = await pay(challenger.id, 0);
  const awayReward = await pay(user.id, 1);
  const [ins] = await db.batch([
    db.prepare(`INSERT INTO matches (home_id, away_id, home_team, away_team, hs, aws, events, seed, at, kind, reward, away_reward, start_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'live', ?, ?, ?)`).bind(challenger.id, user.id, JSON.stringify(teamSheet(home)),
      JSON.stringify(teamSheet(away)), a, b, JSON.stringify(result.events), seed, now, homeReward, awayReward, now + KICKOFF_DELAY),
    db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').bind(homeReward, challenger.id),
    db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').bind(awayReward, user.id),
  ]);
  await db.prepare('UPDATE challenges SET match_id = ? WHERE id = ?').bind(ins.meta.last_row_id, c.id).run();
  return { matchId: ins.meta.last_row_id };
});

route('GET', '/notifications', async ({ db, user }) => {
  const { results } = await db.prepare(`SELECT id, kind, card_id, price, ref, actor, created_at, read FROM notifications
    WHERE user_id = ? ORDER BY id DESC LIMIT 40`).bind(user.id).all();
  return { notifications: results, unread: results.filter(n => !n.read).length };
});

route('POST', '/notifications/read', async ({ db, user }) => {
  await db.batch([
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0').bind(user.id),
    db.prepare('DELETE FROM notifications WHERE user_id = ? AND created_at < ?').bind(user.id, Date.now() - 30 * 86400000),
  ]);
  return { ok: true };
});

// Prix autorisé pour cette rareté au marché
function inRange(rarity, price) {
  const [min, max] = MARKET_RANGE[rarity];
  return Number.isInteger(price) && price >= min && price <= (max ?? PRICE_CAP);
}

// Compteurs des missions du jour (remis à zéro quand la date change)
const DAY_COLS = { opened: 'day_opened', listed: 'day_listed', won: 'day_won' };
function bumpDay(db, userId, field, n) {
  // (un nouveau jour remet tous les compteurs à zéro)
  const sets = Object.entries(DAY_COLS).map(([k, col]) => (k === field
    ? `${col} = CASE WHEN day_at = ?1 THEN ${col} + ?2 ELSE ?2 END`
    : `${col} = CASE WHEN day_at = ?1 THEN ${col} ELSE 0 END`)).join(', ');
  return db.prepare(`UPDATE users SET ${sets}, day_at = ?1 WHERE id = ?3`).bind(today(), n, userId);
}

// Prévient ceux qui ont ce joueur en favori qu'il vient d'arriver sur le marché
function notifyFans(db, kind, cardId, price, ref, seller, now) {
  return db.prepare(`INSERT INTO notifications (user_id, kind, card_id, price, ref, actor, created_at)
    SELECT user_id, ?, ?, ?, ?, ?, ? FROM favorites WHERE card_id = ? AND user_id <> ?`)
    .bind(kind, cardId, price, ref, seller.name, now, cardId, seller.id);
}

// ---------- salon de discussion ----------
// Les navigateurs viennent chercher les nouveaux messages toutes les quelques secondes (after = dernier id reçu)

const CHAT_MAX = 300;      // caractères par message
const CHAT_KEEP = 2000;    // messages du salon conservés (les messages privés restent)
// « to » = destinataire d'un message privé (null pour le salon)
const CHAT_SELECT = `SELECT c.id, c.text, c.at, u.name, u.avatar, u.title, r.name AS "to", r.avatar AS to_avatar
  FROM chat c JOIN users u ON u.id = c.user_id LEFT JOIN users r ON r.id = c.to_id`;

// Salon + messages privés où je suis l'expéditeur ou le destinataire (jamais ceux des autres)
route('GET', '/chat', async ({ db, url, user }) => {
  const after = toInt(url.searchParams.get('after')) || 0;
  const mine = '(c.to_id = ?1 OR (c.user_id = ?1 AND c.to_id IS NOT NULL))';
  if (after) {
    const { results } = await db.prepare(`${CHAT_SELECT} WHERE c.id > ?2 AND (c.to_id IS NULL OR ${mine}) ORDER BY c.id LIMIT 150`)
      .bind(user.id, after).all();
    return { messages: results };
  }
  // Première ouverture : les derniers messages du salon et l'historique récent de mes conversations privées
  const salon = (await db.prepare(`SELECT * FROM (${CHAT_SELECT} WHERE c.to_id IS NULL ORDER BY c.id DESC LIMIT 60) ORDER BY id`).all()).results;
  const dms = (await db.prepare(`SELECT * FROM (${CHAT_SELECT} WHERE ${mine} ORDER BY c.id DESC LIMIT 300) ORDER BY id`).bind(user.id).all()).results;
  return { messages: [...salon, ...dms].sort((a, b) => a.id - b.id) };
});

route('POST', '/chat', async ({ db, user, request }) => {
  const b = await body(request);
  // Texte sur une ligne, sans caractères de contrôle
  const text = String(b.text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) fail(400, 'chat_empty');
  if (text.length > CHAT_MAX) fail(400, 'chat_long');
  let to = null;
  if (b.to) {
    to = await db.prepare('SELECT id, name, avatar FROM users WHERE name = ?').bind(String(b.to)).first();
    if (!to) fail(404, 'no_player');
    if (to.id === user.id) fail(400, 'chat_self');
  }
  const now = Date.now();
  const last = await db.prepare('SELECT text, at FROM chat WHERE user_id = ? ORDER BY id DESC LIMIT 1').bind(user.id).first();
  if (last && now - last.at < 2000) fail(429, 'chat_slow');               // un message toutes les 2 s au plus
  if (last && last.text === text && now - last.at < 30000) fail(429, 'chat_repeat'); // pas de copier-coller en boucle
  const res = await db.prepare('INSERT INTO chat (user_id, text, at, to_id) VALUES (?, ?, ?, ?)').bind(user.id, text, now, to?.id ?? null).run();
  const id = res.meta.last_row_id;
  if (id % 100 === 0) await db.prepare('DELETE FROM chat WHERE id <= ? AND to_id IS NULL').bind(id - CHAT_KEEP).run();
  return {
    message: { id, text, at: now, name: user.name, avatar: user.avatar, title: user.title, to: to?.name ?? null, to_avatar: to?.avatar ?? null },
  };
});

// ---------- amis ----------

route('GET', '/friends', async ({ db, user }) => {
  const list = async (sql) => (await db.prepare(sql).bind(user.id).all()).results;
  return {
    friends: await list(`SELECT u.name, u.avatar, u.uniq, u.title FROM friends f JOIN users u ON u.id = f.friend_id
      WHERE f.user_id = ? AND f.status = 'accepted' ORDER BY u.uniq DESC LIMIT 200`),
    incoming: await list(`SELECT u.name, u.avatar, u.uniq, f.created_at FROM friends f JOIN users u ON u.id = f.user_id
      WHERE f.friend_id = ? AND f.status = 'pending' ORDER BY f.created_at DESC LIMIT 100`),
    outgoing: await list(`SELECT u.name, u.avatar, u.uniq, f.created_at FROM friends f JOIN users u ON u.id = f.friend_id
      WHERE f.user_id = ? AND f.status = 'pending' ORDER BY f.created_at DESC LIMIT 100`),
  };
});

const MAX_FRIENDS = 200;
route('POST', '/friends/([^/]+)/(add|accept|decline|remove)', async ({ db, user, params }) => {
  const other = await db.prepare('SELECT id FROM users WHERE name = ?').bind(decodeURIComponent(params[0])).first();
  if (!other) fail(404, 'no_player');
  if (other.id === user.id) fail(400, 'self_friend');
  const now = Date.now();
  const action = params[1];
  const inc = await db.prepare('SELECT status FROM friends WHERE user_id = ? AND friend_id = ?').bind(other.id, user.id).first();
  const accept = () => db.batch([
    db.prepare("UPDATE friends SET status = 'accepted' WHERE user_id = ? AND friend_id = ?").bind(other.id, user.id),
    db.prepare(`INSERT INTO friends (user_id, friend_id, status, created_at) VALUES (?, ?, 'accepted', ?)
      ON CONFLICT (user_id, friend_id) DO UPDATE SET status = 'accepted'`).bind(user.id, other.id, now),
  ]);
  if (action === 'add') {
    // L'autre m'avait déjà demandé : on devient amis directement
    if (inc) await accept();
    else {
      const n = await db.prepare('SELECT COUNT(*) AS n FROM friends WHERE user_id = ?').bind(user.id).first();
      if (n.n >= MAX_FRIENDS) fail(409, 'too_many_friends');
      await db.prepare('INSERT OR IGNORE INTO friends (user_id, friend_id, status, created_at) VALUES (?, ?, \'pending\', ?)')
        .bind(user.id, other.id, now).run();
    }
  } else if (action === 'accept') {
    if (!inc) fail(404, 'no_request');
    await accept();
  } else {
    // Refuser une demande, annuler la sienne ou retirer un ami : on efface les deux sens
    await db.batch([
      db.prepare('DELETE FROM friends WHERE user_id = ? AND friend_id = ?').bind(user.id, other.id),
      db.prepare('DELETE FROM friends WHERE user_id = ? AND friend_id = ?').bind(other.id, user.id),
    ]);
  }
  return { ok: true };
});

// Titre affiché et style du profil (bannière, couleur, devise)
route('PATCH', '/me/profile', async ({ db, user, request }) => {
  const b = await body(request);
  const { titles } = await progress(db, user);
  const unlocked = new Set(titles.filter(x => x.unlocked).map(x => x.key));
  const cur = parseStyle(user.style);
  const title = b.title === undefined ? (user.title || 'rookie') : String(b.title);
  const banner = b.banner === undefined ? cur.banner : String(b.banner);
  const accent = b.accent === undefined ? cur.accent : String(b.accent);
  if (!Object.hasOwn(BANNERS, banner) || !ACCENTS.includes(accent)) fail(400, 'bad_style');
  if (!unlocked.has(title) || (BANNERS[banner] && !unlocked.has(BANNERS[banner]))) fail(409, 'title_locked');
  const motto = b.motto === undefined ? cur.motto : String(b.motto).replace(/\s+/g, ' ').trim().slice(0, 60);
  await db.prepare('UPDATE users SET title = ?, style = ? WHERE id = ?')
    .bind(title, JSON.stringify({ banner, accent, motto }), user.id).run();
  const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
  return { user: publicUser(fresh) };
});

// ---------- connexion avec Discord ----------
// Le pseudo et la photo de profil sont repris de Discord à chaque connexion.
// Variables Cloudflare : DISCORD_CLIENT_ID (public) et DISCORD_CLIENT_SECRET (secret).

function discordOn(env) { return !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET); }
const callbackUrl = url => `${url.origin}/api/auth/discord/callback`;

function discordAvatar(du) {
  if (du.avatar) return `https://cdn.discordapp.com/avatars/${du.id}/${du.avatar}.${du.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`;
  return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(du.id) >> 22n) % 6n)}.png`;
}

// Pseudo Discord adapté aux règles du jeu (3 à 20 caractères : lettres, chiffres, _ . -) et rendu unique
async function freeName(db, du, userId) {
  let base = (du.global_name || du.username || 'Joueur').normalize('NFKC').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 20);
  if (base.length < 3) base = (du.username || '').replace(/[^\p{L}\p{N}_.-]/gu, '').slice(0, 20);
  if (base.length < 3) base = 'Joueur';
  for (let i = 0; i < 6; i++) {
    const name = i === 0 ? base : `${base.slice(0, 15)}-${1000 + randomInt(9000)}`;
    const taken = await db.prepare('SELECT id FROM users WHERE name = ? AND id <> ?').bind(name, userId).first();
    if (!taken) return name;
  }
  return `${base.slice(0, 11)}-${randomToken().slice(0, 8)}`;
}

route('GET', '/auth/discord/start', async ({ db, user, env, url }) => {
  if (!discordOn(env)) fail(503, 'discord_off');
  const state = randomToken();
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM oauth_states WHERE created_at < ?').bind(now - 10 * 60 * 1000),
    db.prepare('INSERT INTO oauth_states (state, user_id, created_at) VALUES (?, ?, ?)').bind(state, user.id, now),
  ]);
  const q = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID, response_type: 'code', redirect_uri: callbackUrl(url),
    scope: 'identify', state, prompt: 'none',
  });
  return { url: `https://discord.com/oauth2/authorize?${q}` };
});

route('GET', '/auth/discord/callback', async ({ db, env, url, request }) => {
  const back = path => Response.redirect(`${url.origin}/#/connexion/${path}`, 302);
  try {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    if (!code || !state || !discordOn(env)) return back('erreur');
    const st = await db.prepare('SELECT * FROM oauth_states WHERE state = ?').bind(state).first();
    await db.prepare('DELETE FROM oauth_states WHERE state = ?').bind(state).run();
    if (!st || Date.now() - st.created_at > 10 * 60 * 1000) return back('erreur');

    // Échange du code contre un jeton Discord, puis lecture du profil
    const tokRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID, client_secret: env.DISCORD_CLIENT_SECRET,
        grant_type: 'authorization_code', code, redirect_uri: callbackUrl(url),
      }),
    });
    if (!tokRes.ok) return back('erreur');
    const { access_token: accessToken } = await tokRes.json();
    const meRes = await fetch('https://discord.com/api/users/@me', { headers: { authorization: `Bearer ${accessToken}` } });
    if (!meRes.ok) return back('erreur');
    const du = await meRes.json();

    // Compte déjà lié à ce Discord ? Sinon on lie le compte invité en cours (il garde sa collection)
    const now = Date.now();
    let target = await db.prepare('SELECT * FROM users WHERE discord_id = ?').bind(du.id).first();
    if (!target && st.user_id) {
      const guest = await db.prepare('SELECT * FROM users WHERE id = ?').bind(st.user_id).first();
      if (guest && !guest.discord_id) target = guest;
    }
    if (!target) {
      const id = crypto.randomUUID();
      await db.prepare(`INSERT INTO users (id, token_hash, name, coins, stock, stock_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id, await sha256(randomToken()), `tmp-${id.slice(0, 12)}`,
        START_COINS, STOCK_MAX, now, now).run();
      target = { id };
    }
    const name = await freeName(db, du, target.id);
    const loginCode = randomToken();
    const reward = [];
    const full = await db.prepare('SELECT * FROM users WHERE id = ?').bind(target.id).first();
    const sponsor = full?.referred_by
      ? await db.prepare('SELECT device, ip_hash FROM users WHERE id = ?').bind(full.referred_by).first() : null;
    const fp = await fingerprint(request);
    const self = sponsor && (sameOwner({ device: sponsor.device, ip: sponsor.ip_hash }, { device: full.device, ip: full.ip_hash })
      || sameOwner({ device: sponsor.device, ip: sponsor.ip_hash }, fp));
    if (full && !full.discord_id && full.referred_by && !full.ref_credited && self) {
      // Même appareil ou même réseau que le parrain : parrainage refusé, personne n'est récompensé
      reward.push(db.prepare('UPDATE users SET ref_credited = 2 WHERE id = ? AND ref_credited = 0').bind(target.id));
    } else if (full && !full.discord_id && full.referred_by && !full.ref_credited) {
      // Parrainage validé : le filleul s'inscrit vraiment (Discord), le parrain et le filleul sont récompensés
      reward.push(
        db.prepare('UPDATE users SET bonus = bonus + ?, ref_credited = 1 WHERE id = ? AND ref_credited = 0')
          .bind(REF_REWARD.referee, target.id),
        db.prepare('UPDATE users SET bonus = bonus + ? WHERE id = ?').bind(REF_REWARD.referrer, full.referred_by),
      );
    }
    await db.batch([
      ...reward,
      db.prepare('UPDATE users SET discord_id = ?, avatar = ?, name = ? WHERE id = ?').bind(du.id, discordAvatar(du), name, target.id),
      db.prepare('DELETE FROM login_codes WHERE created_at < ?').bind(now - 2 * 60 * 1000),
      db.prepare('INSERT INTO login_codes (code, user_id, created_at) VALUES (?, ?, ?)').bind(loginCode, target.id, now),
    ]);
    return back(loginCode);
  } catch (e) {
    console.error(e);
    return back('erreur');
  }
}, false);

// Le navigateur échange le code à usage unique contre une session
route('POST', '/auth/exchange', async ({ db, request }) => {
  const code = String((await body(request)).code || '');
  const row = await db.prepare('SELECT * FROM login_codes WHERE code = ?').bind(code).first();
  await db.prepare('DELETE FROM login_codes WHERE code = ?').bind(code).run();
  if (!row || Date.now() - row.created_at > 2 * 60 * 1000) fail(400, 'bad_login');
  const token = randomToken();
  await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), row.user_id, Date.now()).run();
  const u = await db.prepare('SELECT * FROM users WHERE id = ?').bind(row.user_id).first();
  return { token, user: publicUser(u), owned: await ownedList(db, u.id) };
}, false);

route('POST', '/auth/logout', async ({ db, user }) => {
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(user.tokenHash).run();
  return { ok: true };
});

// ---------- point d'entrée ----------

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '') || '/';
  for (const r of routes) {
    if (r.method !== request.method) continue;
    const m = path.match(r.re);
    if (!m) continue;
    try {
      const ctx = { db: env.DB, env, request, url, params: m.slice(1) };
      if (r.needsAuth) ctx.user = await auth(request, env.DB);
      const out = await r.handler(ctx);
      return out instanceof Response ? out : json(out);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.code }, e.status);
      console.error(e);
      return json({ error: 'server' }, 500);
    }
  }
  return json({ error: 'not_found' }, 404);
}
