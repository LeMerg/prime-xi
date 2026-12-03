// Fenêtre de bienvenue à la première visite : se connecter avec Discord, ou choisir un pseudo
import { t } from './i18n.js';
import { state, api, esc, store } from './core.js';
import { startDiscord } from './pages/misc.js';
import { sfx } from './sfx.js';

const DISCORD_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M19.6 5.3A16.7 16.7 0 0 0 15.5 4l-.5 1a15.4 15.4 0 0 0-6 0L8.5 4a16.7 16.7 0 0 0-4.1 1.3C1.8 9.2 1.1 13 1.4 16.8a16.8 16.8 0 0 0 5.1 2.6l1.1-1.7a10.8 10.8 0 0 1-1.7-.8l.4-.3a12 12 0 0 0 11.4 0l.4.3a10.8 10.8 0 0 1-1.7.8l1.1 1.7a16.7 16.7 0 0 0 5.1-2.6c.4-4.4-.7-8.2-3-11.5zM8.7 14.5c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2z"/></svg>';

// À afficher si le compte n'est pas lié à Discord et n'a pas encore choisi de pseudo
export function needsWelcome() {
  const u = state.user;
  if (!u || u.discord || store.get('pxi_onboarded') === u.id) return false;
  // Pseudo déjà personnalisé (joueur d'avant cette fenêtre) : rien à demander
  if (!/^Joueur\d{6}$/.test(u.name)) { store.set('pxi_onboarded', u.id); return false; }
  return true;
}

export function showWelcome(onDone) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal welcome" role="dialog" aria-modal="true" aria-labelledby="w-title">
    <div class="welcome-mark">XI</div>
    <h2 id="w-title" class="h-display">${t('welcome.title')}</h2>
    ${state.refWelcome ? `<p class="welcome-gift">🎁 ${t('ref.welcome')}</p>` : ''}
    <div class="welcome-step" id="w-1">
      ${state.config.discord ? `<button class="btn discord-btn big-btn" id="w-discord" type="button">${DISCORD_ICON} ${t('profile.discordLogin')}</button>
        <button class="btn ghost" id="w-skip" type="button">${t('welcome.noDiscord')}</button>` : ''}
    </div>
    <form class="welcome-step" id="w-2" ${state.config.discord ? 'hidden' : ''}>
      <label class="kicker" for="w-name">${t('welcome.pick')}</label>
      <input class="input" id="w-name" name="name" maxlength="20" minlength="3" required autocomplete="nickname" placeholder="${t('welcome.namePh')}">
      <button class="btn primary big-btn" type="submit">${t('welcome.go')}</button>
      <p class="error" id="w-err" role="alert"></p>
    </form>
  </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  const close = () => {
    wrap.remove();
    document.body.classList.remove('modal-open');
    onDone?.();
  };
  wrap.querySelector('#w-discord')?.addEventListener('click', () => { sfx.click(); startDiscord(); });
  wrap.querySelector('#w-skip')?.addEventListener('click', () => {
    wrap.querySelector('#w-1').hidden = true;
    wrap.querySelector('#w-2').hidden = false;
    wrap.querySelector('#w-name').focus();
  });
  wrap.querySelector('#w-2').addEventListener('submit', async e => {
    e.preventDefault();
    const name = wrap.querySelector('#w-name').value.trim();
    try {
      await api('/me', { method: 'PATCH', body: { name } });
      store.set('pxi_onboarded', state.user.id);
      sfx.coin();
      close();
    } catch (err) {
      wrap.querySelector('#w-err').textContent = esc(err.message);
      sfx.error();
    }
  });
  if (!state.config.discord) wrap.querySelector('#w-name').focus();
}
