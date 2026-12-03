// Annonce à tous les joueurs (une fois) : quelqu'un a tiré la carte GOAT, son identité est maintenant révélée.
import { t } from './i18n.js';
import { state, store, cardHTML, esc, cardName, avatarHTML } from './core.js';
import { sfx } from './sfx.js';
import { flash, goldRain } from './fx.js';

export function maybeShowGoat(onDone) {
  const g = state.config.goat;
  const key = g ? String(g.at) : '';
  if (!g || store.get('pxi_goat_seen') === key) { onDone?.(); return; }
  store.set('pxi_goat_seen', key);
  // Celui qui l'a tiré l'a déjà vu à l'ouverture
  if (g.by === state.user?.name) { onDone?.(); return; }
  const card = state.cards[g.cards[0][0]];
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap goat-wrap';
  wrap.innerHTML = `<div class="modal goat-news" role="dialog" aria-modal="true" aria-labelledby="gn-title">
    <div class="kicker">🐐 ${t('goat.kicker')}</div>
    <h2 id="gn-title" class="h-display">${t('goat.title')}</h2>
    <div class="goat-card">${cardHTML(card, { size: 500 })}</div>
    <p class="goat-by">${avatarHTML(g.by, g.avatar, 'av av-rank')}<span>${t('goat.by', { name: `<b>${esc(g.by)}</b>`, card: `<b>${esc(cardName(card))}</b>` })}</span></p>
    <p class="goat-now">${t('goat.now')}</p>
    <button class="btn primary big-btn" id="gn-ok" type="button">${t('goat.ok')}</button>
  </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  sfx.reveal(6);
  flash(6);
  goldRain(3500);
  const close = () => { wrap.remove(); document.body.classList.remove('modal-open'); onDone?.(); };
  wrap.addEventListener('click', e => { if (e.target.closest('#gn-ok') || e.target === wrap) close(); });
}
