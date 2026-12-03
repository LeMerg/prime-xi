// Récompense de connexion : un calendrier de 7 jours, le 7e vaut beaucoup plus. Une fenêtre s'ouvre à la première visite du jour.
import { t, money } from './i18n.js';
import { state, api, toast, store } from './core.js';
import { sfx } from './sfx.js';
import { burst, flash } from './fx.js';

const todayKey = () => new Date().toISOString().slice(0, 10);

// Les 7 cases du calendrier : récupérées, celle du jour, à venir
export function loginTiles() {
  const { day, claimed } = state.user.login;
  return `<div class="login-days">${state.config.loginRewards.map(([coins, packs], k) => {
    const n = k + 1;
    const cls = n < day || (n === day && claimed) ? 'got' : n === day ? 'today' : '';
    return `<div class="login-day ${cls}${n === 7 ? ' big' : ''}">
      <span class="ld-n">${t('login.day', { n })}</span>
      <span class="ld-ico">${n === 7 ? '🏆' : packs ? '🎴' : '💶'}</span>
      ${coins ? `<b>${money(coins)}</b>` : ''}${packs ? `<b>+${packs} 🎴</b>` : ''}
      ${cls === 'got' ? '<i class="ld-check">✔</i>' : ''}
    </div>`;
  }).join('')}</div>`;
}

export async function claimLogin(anchor) {
  const r = await api('/login-reward', { method: 'POST' });
  sfx.coin();
  if (r.day === 7) { flash(6); burst(6, anchor, 60); } else burst(4, anchor, 30);
  toast(t('login.got', { r: [r.coins ? money(r.coins) : '', r.packs ? `${r.packs} 🎴` : ''].filter(Boolean).join(' + ') }));
  document.dispatchEvent(new Event('pxi:missions'));
  return r;
}

// Fenêtre affichée une fois par jour tant que la récompense n'est pas récupérée
export function maybeShowLogin() {
  const l = state.user?.login;
  if (!l || l.claimed || store.get('pxi_login_shown') === todayKey()) return;
  store.set('pxi_login_shown', todayKey());
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  const paint = () => {
    wrap.innerHTML = `<div class="modal login-modal" role="dialog" aria-modal="true" aria-labelledby="lg-title">
      <h2 id="lg-title" class="h-display">${t('login.title')}</h2>
      ${loginTiles()}
      <div class="row-actions" style="justify-content:center">
        ${state.user.login.claimed ? `<button class="btn primary big-btn" id="lg-close">${t('close')}</button>`
          : `<button class="btn primary big-btn" id="lg-claim">${t('login.claim', { n: state.user.login.day })}</button>`}
      </div></div>`;
  };
  paint();
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  const close = () => { wrap.remove(); document.body.classList.remove('modal-open'); };
  wrap.addEventListener('click', async e => {
    if (e.target === wrap || e.target.closest('#lg-close')) { close(); return; }
    const btn = e.target.closest('#lg-claim');
    if (!btn) return;
    btn.disabled = true;
    try {
      await claimLogin(btn);
      paint();
      setTimeout(close, 1400);
    } catch (err) { toast(err.message, true); close(); }
  });
}
