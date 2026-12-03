// État partagé, appels à l'API et rendu des cartes.
import { t, fmt, getLang } from './i18n.js';

export const state = {
  config: null,
  cards: [],          // index = id de carte
  clubs: {},          // id club -> [nom fr, nom en]
  total: 0,
  user: null,
  owned: new Map(),   // id carte -> quantité
  seen: new Set(),    // cartes possédées un jour (wiki)
  friendRequests: 0,  // demandes d'ami reçues (pastille)
  favs: new Set(),    // joueurs en favori
  unread: 0,          // notifications non lues
  token: null,
};

// ---------- stockage local (protégé : peut être indisponible) ----------
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

// ---------- API ----------
export class ApiError extends Error {}

// Identifiant de ce navigateur, gardé même quand le compte change : sert à refuser qu'on se parraine soi-même
function deviceId() {
  let id = store.get('pxi_device');
  if (!id) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    store.set('pxi_device', id);
  }
  return id;
}

export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(state.token ? { authorization: `Bearer ${state.token}` } : {}),
        'x-device': deviceId(),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(t('err.network'));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new ApiError(t(`err.${data.error}`) === `err.${data.error}` ? t('err.server') : t(`err.${data.error}`));
    e.code = data.error;
    throw e;
  }
  if (data.user) { state.user = data.user; state.userAt = Date.now(); }
  if (data.owned) {
    state.owned = new Map(data.owned);
    for (const [id] of data.owned) state.seen.add(id);
  }
  if (data.seen) for (const id of data.seen) state.seen.add(id);
  if (typeof data.unread === 'number' && path !== '/notifications') {
    state.unread = data.unread;
    document.dispatchEvent(new Event('pxi:notif'));
  }
  if (data.user || data.owned) document.dispatchEvent(new Event('pxi:user'));
  return data;
}

export async function boot() {
  const [config, catalog] = await Promise.all([
    api('/config'),
    fetch('/data/cards.json').then(r => r.json()),
  ]);
  state.config = config;
  state.clubs = catalog.clubs;
  for (const c of catalog.cards) {
    const [id, name, rarity, pos, flag, club, season, born, img, credit, qid, nation, focus, h] = c;
    // name null = carte secrète (le GOAT) : son identité n'est envoyée qu'à ceux qui la possèdent
    state.cards[id] = { id, name, rarity, pos, flag, club, season, born, img, credit, qid, nation, focus, h, secret: !name };
  }
  state.total = catalog.cards.length;
  applyGoat(config.goat);

  // Lien de parrainage (/i/CODE, ou l'ancien ?parrain=CODE) : gardé jusqu'à ce qu'il soit utilisé
  const url = new URLSearchParams(location.search);
  const invite = location.pathname.match(/^\/i\/([\w-]{1,20})\/?$/);
  if (invite || url.get('parrain')) {
    store.set('pxi_ref', invite ? invite[1] : url.get('parrain'));
    url.delete('parrain');
    history.replaceState(null, '', `/${url.toString() ? `?${url}` : ''}${location.hash}`);
  }

  state.token = store.get('pxi_token');
  store.set('pxi_tester', ''); // (ancien mode testeur, retiré)
  if (state.token) {
    try {
      await api('/me');
      api('/favorites').then(d => { state.favs = new Set(d.favorites); }, () => {});
      await revealSecrets();
      await applyReferral();
      return;
    } catch (e) { if (e.code !== 'bad_session' && e.code !== 'no_session') throw e; }
  }
  await newGuest();
}

// Rattache un compte déjà existant (pas encore lié à Discord) au parrain du lien
async function applyReferral() {
  const ref = store.get('pxi_ref');
  if (!ref) return;
  store.set('pxi_ref', '');
  if (state.user.discord) return;
  const r = await api('/referral', { method: 'POST', body: { code: ref } }).catch(() => ({}));
  if (r.ok) state.refWelcome = true;
}

// ---------- missions ----------
// Nombre de récompenses à récupérer (pastille dans la navigation)
// Récompenses en attente : missions prêtes + récompense de connexion du jour
export const rewardsWaiting = () => (state.missionsReady || 0) + (state.user?.login && !state.user.login.claimed ? 1 : 0);

export function refreshFriends() {
  api('/friends').then(d => {
    state.friendRequests = d.incoming.length;
    document.dispatchEvent(new Event('pxi:missions'));
  }, () => {});
}

export function refreshMissions(data) {
  const set = d => {
    state.missionsReady = d.missions.filter(m => m.done && !m.claimed).length;
    document.dispatchEvent(new Event('pxi:missions'));
  };
  if (data) set(data);
  else api('/missions').then(set, () => {});
}

// Récupère l'identité des cartes secrètes que le joueur possède (à appeler après un tirage)
// Le GOAT a été tiré : son identité est publique pour tout le monde
export function applyGoat(goat) {
  if (!goat) return;
  Object.assign(state.clubs, goat.clubs);
  for (const c of goat.cards) {
    const [id, name, rarity, pos, flag, club, season, born, img, credit, qid, nation, focus, h] = c;
    Object.assign(state.cards[id], { name, rarity, pos, flag, club, season, born, img, credit, qid, nation, focus, h });
  }
}

export async function revealSecrets() {
  const hidden = [...state.owned.keys()].filter(id => state.cards[id]?.secret && !state.cards[id].name);
  if (!hidden.length) return;
  const d = await api('/secret');
  Object.assign(state.clubs, d.clubs);
  for (const c of d.cards) {
    const [id, name, rarity, pos, flag, club, season, born, img, credit, qid, nation, focus, h] = c;
    Object.assign(state.cards[id], { name, rarity, pos, flag, club, season, born, img, credit, qid, nation, focus, h });
  }
}

export const isMystery = card => card.secret && !card.name;

export async function newGuest() {
  state.token = null;
  const ref = store.get('pxi_ref') || undefined;
  const d = await api('/guest', { method: 'POST', body: { ref } });
  if (ref) { store.set('pxi_ref', ''); state.refWelcome = true; }
  state.token = d.token;
  store.set('pxi_token', d.token);
}

// ---------- utilitaires ----------
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function clubName(id) {
  const c = state.clubs[id];
  if (!c) return '';
  return getLang() === 'fr' ? c[0] : c[1];
}

export function cardNo(id) {
  return `#${String(id).padStart(String(state.total).length, '0')}/${fmt(state.total)}`;
}

// Miniature Wikimedia : lien direct vers upload.wikimedia.org (tailles standard), sinon via la redirection
const SIZES = [120, 250, 330, 500];
// Photo de carte qui ne charge pas : Wikimedia refuse parfois quand on demande beaucoup d'images d'un coup.
// On réessaie après une pause, puis on passe par le lien de secours ; en dernier recours, les initiales du joueur.
const PHOTO_RETRY = [1500, 4000, 0, 6000]; // (3e essai : lien de secours tout de suite, 4e : secours après une pause)
window.pxiPhotoErr = img => {
  const n = Number(img.dataset.n || 0);
  img.dataset.n = n + 1;
  if (n >= PHOTO_RETRY.length || !img.isConnected) {
    img.insertAdjacentHTML('afterend', `${SILHOUETTE}<div class="initials">${img.dataset.ini || ''}</div>`);
    img.remove();
    return;
  }
  const url = n >= 2 && img.dataset.alt ? img.dataset.alt : img.src;
  setTimeout(() => { if (img.isConnected) img.src = url; }, PHOTO_RETRY[n]);
};

export function photoUrl(file, width = 330, h = null) {
  const w = SIZES.find(x => x >= width) || 500;
  if (!h) return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=${w}`;
  const name = encodeURIComponent(file.replace(/ /g, '_'));
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h}/${name}/${w}px-${name}`;
}

export function flagUrl(code) {
  return `https://flagcdn.com/w40/${code}.png`;
}

let toastTimer;
export function toast(msg, err = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = `toast show${err ? ' err' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 2800);
}

export function duration(ms) {
  const total = Math.max(0, Math.ceil(ms / 60000));
  const h = Math.floor(total / 60);
  return h ? t('time.h', { h, m: total % 60 }) : t('time.m', { m: total });
}

export function ago(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return t('time.now');
  return t('time.ago', { t: duration(s * 1000) });
}

// ---------- cartes ----------
const SILHOUETTE = `<svg class="silhouette" viewBox="0 0 100 120" fill="currentColor" aria-hidden="true">
  <circle cx="50" cy="32" r="20"/><path d="M10 120c2-30 18-48 40-48s38 18 40 48z"/></svg>`;

function initials(name) {
  return name.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

export function seasonLabel(card) {
  if (card.season === '*') return t('card.career');
  return card.season || '';
}

// Couches décoratives selon la rareté (reflets, étincelles, filigrane)
function layers(r) {
  if (r < 3) return '';
  let html = '<span class="shine" aria-hidden="true"></span>';
  if (r >= 4) html += '<span class="holo" aria-hidden="true"></span>';
  if (r === 5) html += '<span class="laurel" aria-hidden="true"></span>';
  if (r === 6) html += `<span class="sparkles" aria-hidden="true">${'<i></i>'.repeat(9)}</span>`;
  return html;
}

// opts : { qty, isNew, missing, href (false = pas de lien), selected, size }
export function cardHTML(card, opts = {}) {
  const tag = opts.href === false ? 'div' : 'a';
  const href = opts.href === false ? '' : ` href="${opts.href || `#/carte/${card.id}`}"`;
  const mystery = isMystery(card);
  const classes = ['card', `r${card.rarity}`, mystery && 'mystery', card.season === '*' && 'career',
    opts.missing && 'missing', opts.selected && 'selected'].filter(Boolean).join(' ');
  if (mystery) {
    return `<${tag} class="${classes}"${href} data-id="${card.id}" aria-label="${t('rarity.6')} — ${t('card.mystery')}">
      ${layers(6)}
      <div class="photo"><div class="qmark">?</div></div>
      <div class="top-row"><span class="pos">???</span></div>
      ${opts.qty > 1 ? `<span class="qty">×${opts.qty}</span>` : ''}
      <div class="info"><div class="rar">${t('rarity.6')}</div><div class="name">???</div>
        <div class="meta">${t('card.mystery')}</div></div>
    </${tag}>`;
  }
  const season = seasonLabel(card);
  const sub = season ? `${season} · ${clubName(card.club)}` : clubName(card.club);
  return `<${tag} class="${classes}"${href} data-id="${card.id}" aria-label="${esc(card.name)}, ${esc(t(`rarity.${card.rarity}`))}">
    <div class="photo">${card.img
      ? `<img src="${photoUrl(card.img, opts.size || 330, card.h)}" alt="" loading="${opts.eager ? 'eager' : 'lazy'}" decoding="async" referrerpolicy="no-referrer"${card.focus ? ` style="object-position:${card.focus}"` : ''} data-alt="${photoUrl(card.img, opts.size || 330)}" data-ini="${esc(initials(card.name))}" onerror="pxiPhotoErr(this)">`
      : `${SILHOUETTE}<div class="initials">${esc(initials(card.name))}</div>`}</div>
    ${layers(card.rarity)}
    ${opts.isNew ? `<span class="new">${t('open.new')}</span>` : ''}
    <div class="top-row">
      <span class="pos">${card.pos ? t(`pos.short.${card.pos}`) : '—'}</span>
      ${card.flag ? `<img class="flag" src="${flagUrl(card.flag)}" alt="${esc(card.nation || '')}" loading="lazy">` : ''}
    </div>
    ${opts.qty > 1 ? `<span class="qty">×${opts.qty}</span>` : ''}
    <div class="info">
      <div class="rar">${card.season === '*' ? `${t(`rarity.${card.rarity}`)} · ${t('card.career')}` : t(`rarity.${card.rarity}`)}</div>
      <div class="name">${esc(card.name)}</div>
      <div class="meta">${esc(sub)}</div>
    </div>
  </${tag}>`;
}

// Probabilité d'obtenir au moins une carte de rareté >= r dans un booster
export function packOdds(pack, r) {
  let none = 1;
  for (const slot of pack.slots) {
    const p = slot.slice(r).reduce((a, b) => a + b, 0) / 100;
    none *= 1 - p;
  }
  return 1 - none;
}

// Probabilité d'obtenir au moins une carte de cette rareté exacte dans un booster
export function rarityOdds(pack, r) {
  return 1 - pack.slots.reduce((none, slot) => none * (1 - slot[r] / 100), 1);
}

export function pct(x) {
  const v = x * 100;
  if (v >= 99.95) return getLang() === 'fr' ? '100 %' : '100%';
  // (très petites chances, comme le GOAT : un seul chiffre significatif, ex. 0,0002 %)
  const s = v >= 10 ? v.toFixed(0) : v >= 0.1 ? String(Number(v.toFixed(2))) : String(Number(v.toPrecision(1)));
  return getLang() === 'fr' ? `${s.replace('.', ',')} %` : `${s}%`;
}

export function uniqueCount() {
  return state.owned.size;
}

export const cardName = card => card.name ?? '???';

export function avatarHTML(name, url, cls = 'av') {
  // Sans photo (ou si elle ne charge pas) : l'initiale sur une couleur propre à chaque joueur
  const hue = [...(name || '?')].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) % 360, 7);
  const letter = `<span class="${cls} av-letter" style="--h:${hue}">${esc((name || '?').slice(0, 1).toUpperCase())}</span>`;
  return url
    ? `<img class="${cls}" src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML=${esc(JSON.stringify(letter))}">`
    : letter;
}

// Temps restant avant le prochain booster gratuit (null si la réserve est pleine)
export function nextPackIn() {
  const u = state.user;
  if (!u || u.nextStockIn === null) return null;
  return Math.max(0, u.nextStockIn - (Date.now() - (state.userAt || Date.now())));
}

export function clock(ms) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Fenêtre de confirmation du site : renvoie true si on valide. Entrée = valider, Échap = annuler.
export function confirmBox(message, { ok = t('confirm'), cancel = t('cancel'), danger = false, title = '' } = {}) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    wrap.innerHTML = `<div class="modal confirm-box" role="alertdialog" aria-modal="true">
      ${title ? `<h2 class="h-display">${esc(title)}</h2>` : ''}
      <p>${message}</p>
      <div class="row-actions confirm-actions">
        <button class="btn ghost" data-v="0" type="button">${esc(cancel)}</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" data-v="1" type="button">${esc(ok)}</button>
      </div></div>`;
    const done = v => {
      wrap.remove();
      document.removeEventListener('keydown', onKey);
      if (!document.querySelector('.modal-wrap')) document.body.classList.remove('modal-open');
      resolve(v);
    };
    const onKey = e => {
      if (e.key === 'Escape') done(false);
      if (e.key === 'Enter') { e.preventDefault(); done(true); }
    };
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-v]');
      if (b) done(b.dataset.v === '1');
      else if (e.target === wrap) done(false);
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(wrap);
    document.body.classList.add('modal-open');
    wrap.querySelector('[data-v="1"]').focus();
  });
}

// Pseudo cliquable vers le profil public du joueur
export const who = name => `<a class="who-link" href="#/joueur/${encodeURIComponent(name)}">${esc(name)}</a>`;

// ---------- autocollants récents (l'album se remplit tout seul) ----------
// Les joueurs obtenus pour la première fois sont mémorisés ici : l'album les « colle » avec une animation
// la première fois qu'on l'ouvre.
export function newStickers() {
  try { return JSON.parse(store.get('pxi_new') || '[]'); } catch { return []; }
}
export function addNewStickers(ids) {
  const all = [...new Set([...newStickers(), ...ids])].slice(-300);
  store.set('pxi_new', JSON.stringify(all));
}
export function clearNewStickers(ids) {
  const drop = new Set(ids);
  store.set('pxi_new', JSON.stringify(newStickers().filter(id => !drop.has(id))));
}
