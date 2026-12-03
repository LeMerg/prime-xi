// Point d'entrée : en-tête, navigation et routeur (#/page/...).
import { t, getLang, setLang, money } from './i18n.js';
import { state, boot, $, esc, api, nextPackIn, clock, avatarHTML, refreshMissions, refreshFriends, rewardsWaiting } from './core.js';
import { sfx, isMuted, setMuted } from './sfx.js';
import { initTilt } from './fx.js';
import { homePage } from './pages/home.js';
import { openPage } from './pages/open.js';
import { collectionPage } from './pages/collection.js';
import { cardPage } from './pages/card.js';
import { marketPage, auctionPage } from './pages/market.js';
import { tradesPage } from './pages/trades.js';
import { rankingPage, profilePage, ratesPage, creditsPage, loginPage } from './pages/misc.js';
import { playerPage } from './pages/player.js';
import { needsWelcome, showWelcome } from './welcome.js';
import { albumPage } from './pages/album.js';
import { missionsPage } from './pages/missions.js';
import { wikiPage } from './pages/wiki.js';
import { friendsPage } from './pages/friends.js';
import { referralPage } from './pages/referral.js';
import { maybeShowLogin } from './login.js';
import { needsIntro, showIntro } from './intro.js';
import { maybeShowGoat } from './goat.js';
import { maybeShowNews, newsPage } from './news.js';
import { initNotifications } from './notif.js';
import { initChat } from './chat.js';
import { initLive, challengePage } from './live.js';
import { teamPage } from './pages/team.js';
import { matchesPage, matchViewPage } from './pages/matches.js';

const ICONS = {
  packs: '<path d="M5 3h14v18H5z M5 8h14 M9 3v5"/>',
  collection: '<path d="M4 5h7v14H4z M13 5h7v14h-7z"/>',
  market: '<path d="M3 9l2-5h14l2 5 M3 9v11h18V9 M3 9h18 M9 20v-6h6v6"/>',
  trades: '<path d="M4 8h14l-4-4 M20 16H6l4 4"/>',
  ranking: '<path d="M4 20V12h4v8 M10 20V6h4v14 M16 20v-10h4v10"/>',
  missions: '<path d="M7 4h10v5a5 5 0 0 1-10 0z M7 6H4a3 3 0 0 0 3 4 M17 6h3a3 3 0 0 1-3 4 M12 14v3 M8 20h8l-1-3H9z"/>',
  wiki: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z M4 21V5 M8 7h7 M8 11h7"/>',
  friends: '<path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z M2.5 20a6.5 6.5 0 0 1 13 0 M16 4.5a3.5 3.5 0 0 1 0 6.5 M18 14a6 6 0 0 1 3.5 6"/>',
  referral: '<path d="M4 11h16v10H4z M3 7h18v4H3z M12 7v14 M12 7c-2-4-6-4-6-1.5S10 7 12 7c2 0 6 .5 6-1.5S14 3 12 7"/>',
  matches: '<circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z M12 7V3 M16 10l4-1 M14.5 14.5l2 4 M9.5 14.5l-2 4 M8 10l-4-1"/>',
  more: '<path d="M5 12h.01 M12 12h.01 M19 12h.01" stroke-width="3"/>',
};
// Rangé par usage : jouer · cartes · marché · entre joueurs (un séparateur entre chaque groupe)
const NAV_GROUPS = [
  [['packs', '#/'], ['matches', '#/matchs'], ['missions', '#/missions']],
  [['collection', '#/collection'], ['wiki', '#/wiki']],
  [['market', '#/marche'], ['trades', '#/echanges']],
  [['friends', '#/amis'], ['ranking', '#/classement'], ['referral', '#/parrainage']],
];
const NAV = NAV_GROUPS.flat();
// Sur téléphone : 4 onglets + « Plus » qui ouvre le reste
const TABS = ['packs', 'missions', 'collection', 'market'];

const ROUTES = [
  [/^\/?$/, homePage, 'packs'],
  [/^\/ouvrir\/(\w+)$/, openPage, 'packs'],
  [/^\/collection$/, collectionPage, 'collection'],
  [/^\/collection\/club\/([^/]+)$/, albumPage, 'collection'],
  [/^\/carte\/(\d+)$/, cardPage, 'collection'],
  [/^\/marche(?:\/([\w-]+))?$/, marketPage, 'market'],
  [/^\/enchere\/(\d+)$/, auctionPage, 'market'],
  [/^\/echanges(?:\/(\w+))?(?:\/([^/]+))?$/, tradesPage, 'trades'],
  [/^\/classement$/, rankingPage, 'ranking'],
  [/^\/missions$/, missionsPage, 'missions'],
  [/^\/equipe$/, teamPage, 'matches'],
  [/^\/matchs$/, matchesPage, 'matches'],
  [/^\/match\/(\d+)$/, matchViewPage, 'matches'],
  [/^\/defi\/(\d+)$/, challengePage, 'matches'],
  [/^\/wiki$/, wikiPage, 'wiki'],
  [/^\/amis$/, friendsPage, 'friends'],
  [/^\/parrainage$/, referralPage, 'referral'],
  [/^\/profil$/, profilePage, null],
  [/^\/joueur\/([^/]+)$/, playerPage, 'ranking'],
  [/^\/raretes$/, ratesPage, 'packs'],
  [/^\/nouveautes$/, newsPage, null],
  [/^\/credits$/, creditsPage, null],
  [/^\/connexion\/([\w]+)$/, loginPage, null],
];

function badge(k) {
  const n = k === 'missions' ? rewardsWaiting() : k === 'friends' ? state.friendRequests : 0;
  return n ? `<b class="nav-badge">${n}</b>` : '';
}

const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICONS[k]}</svg>`;

function renderNav(active) {
  const item = ([k, href]) => `<a href="${href}" class="${k === active ? 'on' : ''}" data-nav="${k}" title="${t(`nav.${k}`)}">
    ${icon(k)}<span>${t(`nav.${k}`)}</span>${badge(k)}</a>`;
  $('#nav').innerHTML = NAV_GROUPS.map(g => g.map(item).join('')).join('<i class="nav-sep" aria-hidden="true"></i>');
  const rest = NAV.filter(([k]) => !TABS.includes(k));
  const restBadge = rest.some(([k]) => badge(k)) ? '<b class="nav-badge dot"></b>' : '';
  $('#tabbar').innerHTML = TABS.map(k => item(NAV.find(([x]) => x === k))).join('')
    + `<button type="button" id="more-btn" class="${rest.some(([k]) => k === active) ? 'on' : ''}">${icon('more')}<span>${t('nav.more')}</span>${restBadge}</button>`;
  $('#more-sheet')?.remove();
}

// Menu « Plus » du téléphone : le reste des pages, la langue
function toggleMore() {
  const old = $('#more-sheet');
  if (old) { old.remove(); return; }
  const sheet = document.createElement('div');
  sheet.id = 'more-sheet';
  sheet.innerHTML = `<div class="more-panel">${NAV.filter(([k]) => !TABS.includes(k)).map(([k, href]) =>
    `<a href="${href}" class="${k === current.active ? 'on' : ''}">${icon(k)}<span>${t(`nav.${k}`)}</span>${badge(k)}</a>`).join('')}
    <button type="button" id="more-lang">🌐 <span>${getLang() === 'fr' ? 'English' : 'Français'}</span></button></div>`;
  document.body.appendChild(sheet);
  sheet.addEventListener('click', e => {
    if (e.target.closest('#more-lang')) { setLang(getLang() === 'fr' ? 'en' : 'fr'); location.reload(); return; }
    sheet.remove();
  });
}

function renderPills() {
  const u = state.user;
  if (!u) return;
  const s = $('#pill-stock');
  const left = nextPackIn();
  s.innerHTML = `<span class="stock-bar"><i style="width:${(u.stock / u.stockMax) * 100}%"></i></span>${u.stock}/${u.stockMax}${left !== null ? `<span class="pill-timer">${clock(left)}</span>` : ''}`;
  s.title = left !== null ? t('pack.nextShort') : t('pack.full');
  const c = $('#pill-coins');
  c.textContent = money(u.coins);
  c.title = t('coins.title');
  $('#pill-me').innerHTML = u.avatar ? avatarHTML(u.name, u.avatar, 'av-pill') : esc((u.name || '?').slice(0, 1).toUpperCase());
  $('#pill-me').title = u.name;
  $('#pill-me').href = `#/joueur/${encodeURIComponent(u.name)}`; // la photo de profil mène au profil public
  $('#lang-btn').textContent = getLang() === 'fr' ? 'EN' : 'FR';
  $('#lang-btn').title = t('profile.lang');
}

let current = { active: null };
let cleanup = null;

async function router() {
  const path = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  const [pathname, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  for (const [re, page, active] of ROUTES) {
    const m = pathname.match(re);
    if (!m) continue;
    if (cleanup) { cleanup(); cleanup = null; }
    current = { active };
    renderNav(active);
    // Nouvel élément <main> à chaque page : les écouteurs de la page précédente disparaissent avec
    const old = $('#main');
    const main = old.cloneNode(false);
    old.replaceWith(main);
    try {
      cleanup = (await page(main, m.slice(1), params)) || null;
    } catch (e) {
      console.error(e);
      main.innerHTML = `<div class="empty">${esc(e.message || t('err.server'))}</div>`;
    }
    window.scrollTo(0, 0);
    return;
  }
  location.hash = '#/';
}

function footer() {
  const f = document.createElement('footer');
  f.className = 'foot';
  f.innerHTML = `<span>Prime XI · ${t('foot.fan')}</span><a href="#/raretes">${t('foot.rates')}</a><a href="#/nouveautes">✨ ${t('foot.news')}</a>`;
  document.querySelector('.foot')?.remove();
  document.body.insertBefore(f, $('#tabbar'));
}

async function start() {
  try {
    await boot();
  } catch (e) {
    $('#main').innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    return;
  }
  renderPills();
  footer();
  document.addEventListener('pxi:user', renderPills);
  document.addEventListener('pxi:missions', () => renderNav(current.active));
  document.addEventListener('pxi:user', () => renderNav(current.active));
  $('#tabbar').addEventListener('click', e => { if (e.target.closest('#more-btn')) toggleMore(); });
  refreshMissions();
  refreshFriends();
  initNotifications();
  initChat();
  initLive();
  // Première visite : se connecter avec Discord, ou choisir un pseudo ; ensuite, la récompense de connexion du jour
  // (ensuite, à la toute première visite, la présentation du jeu, puis la récompense de connexion)
  // puis l'annonce du GOAT s'il vient d'être tiré par quelqu'un
  const after = () => maybeShowNews(() => maybeShowGoat(maybeShowLogin));
  const intro = () => (needsIntro() ? showIntro(after) : after());
  if (needsWelcome()) showWelcome(() => { renderPills(); router(); intro(); });
  else {
    if (state.refWelcome) setTimeout(() => import('./core.js').then(m => m.toast(t('ref.welcome'))), 800);
    setTimeout(intro, 600);
  }
  const soundBtn = $('#sound-btn');
  const paintSound = () => {
    soundBtn.innerHTML = isMuted()
      ? '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9h4l5-4v14l-5-4H4z M17 9l5 6 M22 9l-5 6"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9h4l5-4v14l-5-4H4z M16.5 8.5a5 5 0 0 1 0 7 M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
    soundBtn.title = t(isMuted() ? 'sound.off' : 'sound.on');
    soundBtn.setAttribute('aria-label', soundBtn.title);
  };
  paintSound();
  soundBtn.addEventListener('click', () => { setMuted(!isMuted()); paintSound(); sfx.click(); });
  initTilt();
  $('#lang-btn').addEventListener('click', () => {
    setLang(getLang() === 'fr' ? 'en' : 'fr');
    renderPills();
    footer();
    router();
  });
  // Compte à rebours du prochain booster gratuit, mis à jour chaque seconde partout où il est affiché
  let refreshing = false;
  setInterval(() => {
    const left = nextPackIn();
    if (left === null) return;
    if (left <= 0 && !refreshing) {
      refreshing = true;
      api('/me').finally(() => { refreshing = false; });
      return;
    }
    const txt = clock(left);
    const timer = document.querySelector('#pill-stock .pill-timer');
    if (timer) timer.textContent = txt;
    document.querySelectorAll('[data-countdown]').forEach(el => { el.textContent = txt; });
  }, 1000);
  window.addEventListener('hashchange', router);
  router();
}

start();
