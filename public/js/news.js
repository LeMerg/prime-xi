// Écran « nouveautés » après une mise à jour (une fois par appareil) : ce qui est nouveau, ce qui change, les bugs corrigés.
// Le contenu est dans releases.js ; la page #/nouveautes montre tout l'historique.
import { t, getLang } from './i18n.js';
import { state, store, cardHTML, esc } from './core.js';
import { sfx } from './sfx.js';
import { RELEASES } from './releases.js';

const SEEN_KEY = 'pxi_news'; // id de la dernière mise à jour vue
const MAX_SHOWN = 3;         // (quelqu'un qui revient après longtemps ne voit que les 3 dernières)

const dateLabel = d => new Date(`${d}T12:00:00Z`).toLocaleDateString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

// Une mise à jour : titre, date, puis les listes nouveautés / changements / corrections
export function releaseHTML(r, { big = false } = {}) {
  const c = r[getLang()] || r.fr;
  const list = (key, icon) => (c[key]?.length ? `<div class="rel-group rel-${key}">
      <h4>${icon} ${t(`news.${key}`)}</h4><ul>${c[key].map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '');
  const cards = (r.cards || []).map(id => state.cards[id]).filter(Boolean);
  return `<article class="release${big ? ' big' : ''}">
    <div class="rel-head"><span class="kicker">✨ ${t('news.kicker')} · ${dateLabel(r.date)}</span><h2 class="h-display">${esc(c.title)}</h2></div>
    ${list('new', '✨')}${list('change', '⚖️')}${list('fix', '🛠️')}
    ${cards.length ? `<div class="news-cards">${cards.map(card => cardHTML(card, { size: 160, href: false })).join('')}</div>` : ''}
  </article>`;
}

export function maybeShowNews(onDone) {
  const seen = store.get(SEEN_KEY);
  const latest = RELEASES[0];
  if (!latest || seen === latest.id) { onDone?.(); return; }
  store.set(SEEN_KEY, latest.id);
  // Un tout nouveau joueur découvre le jeu : pas besoin de lui raconter ce qui a changé
  if (!state.user?.opened && !state.user?.gifts?.prestige) { onDone?.(); return; }
  const k = RELEASES.findIndex(r => r.id === seen);
  // (un récapitulatif remplace les mises à jour plus anciennes qu'il résume : on s'arrête à lui)
  const all = RELEASES.slice(0, k < 0 ? MAX_SHOWN : Math.min(k, MAX_SHOWN));
  const recap = all.findIndex(r => r.recap);
  const unseen = recap < 0 ? all : all.slice(0, recap + 1);
  const cta = unseen[0].cta;
  // (pas de second bouton « Ouvrir mon Prestige » si c'est déjà le bouton principal)
  const gift = cta?.href === '#/ouvrir/prestige' ? 0 : state.user?.gifts?.prestige || 0;
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal news" role="dialog" aria-modal="true" aria-label="${t('news.kicker')}">
    ${unseen.map((r, i) => releaseHTML(r, { big: i === 0 })).join('<hr class="rel-sep">')}
    <div class="row-actions news-actions">
      ${cta ? `<a class="btn primary big-btn" id="news-cta" href="${cta.href}">${esc(cta[getLang()] || cta.fr)}</a>` : ''}
      ${gift ? `<a class="btn ${cta ? '' : 'primary big-btn'}" id="news-open" href="#/ouvrir/prestige">🎁 ${t('news.openGift')}</a>` : ''}
      <button class="btn ${cta || gift ? 'ghost' : 'primary big-btn'}" id="news-ok" type="button">${t('news.ok')}</button>
    </div>
  </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  sfx.reveal(4);
  const close = () => { wrap.remove(); document.body.classList.remove('modal-open'); onDone?.(); };
  wrap.addEventListener('click', e => {
    if (e.target.closest('#news-ok, #news-open, #news-cta') || e.target === wrap) close();
  });
}

// Page « Nouveautés » : toutes les mises à jour
export function newsPage(main) {
  main.innerHTML = `<div class="page-head"><div class="kicker">${t('news.kicker')}</div><h1 class="h-display">${t('news.pageTitle')}</h1></div>
    <div class="release-list">${RELEASES.map(r => `<section class="panel">${releaseHTML(r)}</section>`).join('')}</div>`;
}
