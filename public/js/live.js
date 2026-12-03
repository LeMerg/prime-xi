// Défis en direct : envoyer un défi, attendre la réponse, recevoir une invitation (Accepter / Refuser).
// Pas de connexion permanente sur l'hébergement gratuit : on demande au serveur toutes les quelques secondes.
import { t } from './i18n.js';
import { state, api, esc, toast, avatarHTML, store } from './core.js';
import { sfx } from './sfx.js';

const POLL_MS = 4000;     // invitations reçues : vérifiées toutes les 4 s
const WAIT_POLL_MS = 2000; // défi envoyé : réponse vérifiée toutes les 2 s
const shown = new Set();  // invitations déjà affichées (pas deux fois la même fenêtre)
let waiting = null;

const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function modal(html, cls) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal live-modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  return { wrap, close: () => { wrap.remove(); if (!document.querySelector('.modal-wrap')) document.body.classList.remove('modal-open'); } };
}
const goMatch = id => { store.set('pxi_live_go', String(id)); location.hash = `#/match/${id}`; };

// Envoyer un défi (profil, liste d'amis, revanche)
export async function challenge(name) {
  try {
    const { challenge: c } = await api('/challenge', { method: 'POST', body: { opponent: name } });
    sfx.click();
    showWaiting(c);
  } catch (err) {
    sfx.error();
    toast(err.message, true);
    if (err.code === 'team_incomplete') location.hash = '#/equipe';
  }
}

// En attente de la réponse : compte à rebours, et on vérifie toutes les 2 s
function showWaiting(c) {
  if (waiting) return;
  const m = modal(`<div class="live-vs">${avatarHTML(c.to, c.toAvatar, 'av av-xl')}</div>
    <div class="kicker">📡 ${t('live.kicker')}</div>
    <h2 class="h-display">${t('live.waitTitle', { name: esc(c.to) })}</h2>
    <p class="muted">${t('live.waitSub')}</p>
    <div class="live-timer" id="live-timer">${clock(c.expiresAt - Date.now())}</div>
    <button class="btn ghost" type="button" id="live-cancel">${t('live.cancel')}</button>`, 'waiting');
  waiting = { id: c.id, ...m };
  const timer = setInterval(() => { const el = m.wrap.querySelector('#live-timer'); if (el) el.textContent = clock(c.expiresAt - Date.now()); }, 500);
  const stop = () => { clearInterval(timer); clearTimeout(waiting?.poll); m.close(); waiting = null; };
  m.wrap.addEventListener('click', async e => {
    if (!e.target.closest('#live-cancel')) return;
    await api(`/challenge/${c.id}/cancel`, { method: 'POST' }).catch(() => {});
    stop();
    toast(t('live.cancelled'));
  });
  const check = async () => {
    if (!waiting) return;
    const d = await api(`/challenge/${c.id}`).catch(() => null);
    const st = d?.challenge.status;
    if (st === 'accepted' && d.challenge.matchId) { stop(); sfx.reveal(4); toast(t('live.accepted', { name: c.to })); goMatch(d.challenge.matchId); return; }
    if (st === 'declined' || st === 'expired' || st === 'cancelled') { stop(); sfx.error(); toast(t(`live.${st}`, { name: c.to }), true); return; }
    waiting.poll = setTimeout(check, WAIT_POLL_MS);
  };
  waiting.poll = setTimeout(check, WAIT_POLL_MS);
}

// Invitation reçue : Accepter / Refuser, avant qu'elle expire
export function showInvite(c) {
  if (shown.has(c.id) || c.status !== 'pending') return;
  shown.add(c.id);
  sfx.reveal(4);
  const m = modal(`<div class="live-vs">${avatarHTML(c.from, c.fromAvatar, 'av av-xl')}</div>
    <div class="kicker">📡 ${t('live.kicker')}</div>
    <h2 class="h-display">${t('live.inviteTitle', { name: esc(c.from) })}</h2>
    <p class="muted">${c.fromOvr ? t('live.inviteSub', { n: c.fromOvr }) : ''}</p>
    <div class="live-timer" id="live-timer">${clock(c.expiresAt - Date.now())}</div>
    <div class="row-actions live-actions">
      <button class="btn primary big-btn" type="button" id="live-accept">⚽ ${t('live.accept')}</button>
      <button class="btn" type="button" id="live-decline">${t('live.decline')}</button>
    </div>`, 'invite');
  const timer = setInterval(() => {
    const left = c.expiresAt - Date.now();
    const el = m.wrap.querySelector('#live-timer');
    if (el) el.textContent = clock(left);
    if (left <= 0) { clearInterval(timer); m.close(); }
  }, 500);
  let busy = false;
  m.wrap.addEventListener('click', async e => {
    const accept = e.target.closest('#live-accept');
    const decline = e.target.closest('#live-decline');
    if ((!accept && !decline) || busy) return;
    busy = true;
    try {
      if (accept) {
        const r = await api(`/challenge/${c.id}/accept`, { method: 'POST' });
        clearInterval(timer); m.close();
        goMatch(r.matchId);
      } else {
        await api(`/challenge/${c.id}/decline`, { method: 'POST' });
        clearInterval(timer); m.close();
      }
    } catch (err) {
      sfx.error(); toast(err.message, true);
      clearInterval(timer); m.close();
      if (err.code === 'team_incomplete') location.hash = '#/equipe';
    }
  });
}

// Toutes les 4 s : une invitation reçue ? mon défi a-t-il été accepté (si j'ai rechargé la page entre-temps) ?
async function poll() {
  if (document.hidden || !state.user || !state.token) return;
  const d = await api('/challenges').catch(() => null);
  if (!d) return;
  d.incoming.forEach(showInvite);
  const o = d.outgoing;
  if (o?.status === 'pending' && !waiting) showWaiting(o);
  if (o?.status === 'accepted' && o.matchId && store.get('pxi_live_go') !== String(o.matchId) && !waiting) goMatch(o.matchId);
}

export function initLive() {
  setInterval(poll, POLL_MS);
  setTimeout(poll, 1500);
}

// Page d'un défi (lien depuis une notification) : l'invitation si elle tient toujours, sinon où elle en est
export async function challengePage(main, [idStr]) {
  const d = await api(`/challenge/${Number(idStr)}`);
  const c = d.challenge;
  if (c.status === 'accepted' && c.matchId) { location.hash = `#/match/${c.matchId}`; return; }
  main.innerHTML = `<div class="page-head"><div class="kicker">📡 ${t('live.kicker')}</div>
    <h1 class="h-display">${d.mine ? t('live.waitTitle', { name: esc(c.to) }) : t('live.inviteTitle', { name: esc(c.from) })}</h1></div>
    <section class="panel live-page">
      <p>${c.status === 'pending' ? t('live.stillOpen') : t(`live.st.${c.status}`)}</p>
      <a class="btn" href="#/matchs">${t('match.back')}</a>
      ${!d.mine && c.status !== 'pending' ? ` <button class="btn primary" type="button" data-rematch="${esc(c.from)}">📡 ${t('live.challengeBack', { name: esc(c.from) })}</button>` : ''}
    </section>`;
  if (!d.mine && c.status === 'pending') showInvite(c);
  main.addEventListener('click', e => { const b = e.target.closest('[data-rematch]'); if (b) challenge(b.dataset.rematch); });
}

