// Notifications : un joueur en favori arrive sur le marché, une de nos cartes est vendue.
import { t, money } from './i18n.js';
import { state, api, esc, toast, cardName, ago, $ } from './core.js';
import { sfx } from './sfx.js';

let lastId = 0;

function text(n) {
  const c = state.cards[n.card_id];
  const vars = { card: `<b>${esc(c ? cardName(c) : '?')}</b>`, price: `<b>${money(n.price)}</b>`, who: esc(n.actor || '') };
  return t(`notif.${n.kind}`, vars);
}
const link = n => (n.kind === 'fav_auction' ? `#/enchere/${n.ref}` : n.kind === 'challenge' ? `#/defi/${n.ref}` : `#/carte/${n.card_id}`);
const ICON = { fav_listing: '⭐', fav_auction: '🔨', sold: '💶', auction_sold: '💶', challenge: '📡' };

export function paintBell() {
  const b = $('#notif-btn');
  if (!b) return;
  b.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9 M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>${state.unread ? `<b class="nav-badge">${state.unread > 9 ? '9+' : state.unread}</b>` : ''}`;
  b.title = t('notif.title');
  b.setAttribute('aria-label', t('notif.title'));
}

async function openPanel() {
  const old = $('#notif-panel');
  if (old) { old.remove(); return; }
  const panel = document.createElement('div');
  panel.id = 'notif-panel';
  panel.innerHTML = `<div class="np-head"><b>${t('notif.title')}</b></div><div class="np-list"><div class="loading" style="min-height:80px"><div class="ball"></div></div></div>`;
  document.body.appendChild(panel);
  const d = await api('/notifications');
  panel.querySelector('.np-list').innerHTML = d.notifications.length
    ? d.notifications.map(n => `<a class="np-item${n.read ? '' : ' new'}" href="${link(n)}"><span class="np-ico">${ICON[n.kind] || '•'}</span>
      <span><span class="np-text">${text(n)}</span><small>${ago(n.created_at)}</small></span></a>`).join('')
    : `<div class="np-empty">🔔</div>`;
  if (d.unread) {
    await api('/notifications/read', { method: 'POST' });
    state.unread = 0;
    paintBell();
  }
}

// Vérifie de temps en temps s'il y a du nouveau (seulement quand la page est visible)
async function poll(first) {
  if (document.hidden || !state.user) return;
  const d = await api('/notifications').catch(() => null);
  if (!d) return;
  const fresh = d.notifications.filter(n => !n.read && n.id > lastId);
  if (!first && fresh.length) {
    sfx.coin();
    toast(`${ICON[fresh[0].kind] || ''} ${text(fresh[0]).replace(/<[^>]+>/g, '')}`);
  }
  lastId = Math.max(lastId, ...d.notifications.map(n => n.id), 0);
  state.unread = d.unread;
  paintBell();
}

export function initNotifications() {
  paintBell();
  $('#notif-btn')?.addEventListener('click', e => { e.stopPropagation(); openPanel(); });
  document.addEventListener('click', e => { if (!e.target.closest('#notif-panel')) $('#notif-panel')?.remove(); });
  document.addEventListener('pxi:notif', paintBell);
  poll(true);
  setInterval(poll, 45000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
}
