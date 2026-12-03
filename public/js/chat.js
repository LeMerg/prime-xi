// Discussion en direct : le salon (tout le monde) et les messages privés (entre deux joueurs).
// Un bouton flottant ouvre un panneau ; sur téléphone, il monte du bas sans cacher tout l'écran.
// Panneau ouvert : nouveaux messages toutes les 3 s. Fermé : un coup d'œil toutes les 20 s pour la pastille.
import { t } from './i18n.js';
import { state, api, esc, toast, store, avatarHTML, $ } from './core.js';
import { sfx } from './sfx.js';

const OPEN_MS = 3000;
const CLOSED_MS = 20000;
const salon = [];               // messages du salon
const threads = new Map();      // pseudo de l'autre joueur -> messages privés échangés avec lui
let lastId = 0;
let loaded = false;
let open = false;
let view = 'salon';             // 'salon' | 'dms' (liste des conversations) | pseudo (une conversation)
let timer = null;
let busy = false;

const hhmm = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const me = () => state.user?.name;
const other = m => (m.name === me() ? m.to : m.name);
// Messages déjà lus : le salon par un numéro, chaque conversation privée par le sien
const seenSalon = () => Number(store.get('pxi_chat_seen') || 0);
const seenDms = () => { try { return JSON.parse(store.get('pxi_dm_seen') || '{}'); } catch { return {}; } };
function markRead(key, id) {
  if (key === 'salon') { if (id > seenSalon()) store.set('pxi_chat_seen', id); return; }
  const s = seenDms();
  if (id > (s[key] || 0)) { s[key] = id; store.set('pxi_dm_seen', JSON.stringify(s)); }
}
const unreadIn = (list, seen) => list.filter(m => m.id > seen && m.name !== me()).length;
const unreadSalon = () => unreadIn(salon, seenSalon());
const unreadThread = name => unreadIn(threads.get(name) || [], seenDms()[name] || 0);
const unreadDms = () => [...threads.keys()].reduce((s, n) => s + unreadThread(n), 0);

function add(messages) {
  for (const m of messages) {
    if (m.id <= lastId && loaded) continue;
    if (m.to) {
      const k = other(m);
      if (!threads.has(k)) threads.set(k, []);
      const list = threads.get(k);
      if (!list.some(x => x.id === m.id)) list.push(m);
    } else if (!salon.some(x => x.id === m.id)) {
      salon.push(m);
    }
    lastId = Math.max(lastId, m.id);
  }
  if (salon.length > 200) salon.splice(0, salon.length - 200);
}

function msgHTML(m, inThread) {
  const mine = m.name === me();
  const who = encodeURIComponent(m.name);
  return `<div class="chat-msg${mine ? ' mine' : ''}" data-id="${m.id}">
    ${mine ? '' : `<a href="#/joueur/${who}" class="chat-av">${avatarHTML(m.name, m.avatar, 'av')}</a>`}
    <div class="chat-bubble">
      ${mine || inThread ? '' : `<button class="chat-name" type="button" data-dm="${esc(m.name)}" title="${t('chat.dmWith', { name: esc(m.name) })}">${esc(m.name)}${m.title && m.title !== 'rookie' ? ` <i>${t(`title.${m.title}`)}</i>` : ''}</button>`}
      <span class="chat-text">${esc(m.text)}</span><small>${hhmm(m.at)}</small>
    </div>
  </div>`;
}

function paintBadge() {
  const b = $('#chat-btn');
  if (!b) return;
  b.querySelector('.nav-badge')?.remove();
  const n = unreadSalon() + unreadDms();
  if (n && !open) b.insertAdjacentHTML('beforeend', `<b class="nav-badge">${n > 9 ? '9+' : n}</b>`);
}

// ---------- contenu du panneau ----------
function tabsHTML() {
  const dm = unreadDms();
  const sal = view === 'salon' ? 0 : unreadSalon();
  return `<div class="chat-tabs">
    <button type="button" data-view="salon" class="${view === 'salon' ? 'on' : ''}">💬 ${t('chat.title')}${sal ? ` <b class="tab-n">${sal}</b>` : ''}</button>
    <button type="button" data-view="dms" class="${view !== 'salon' ? 'on' : ''}">✉ ${t('chat.private')}${dm ? ` <b class="tab-n">${dm}</b>` : ''}</button>
  </div>`;
}

function listHTML() {
  return `<form class="dm-new" id="dm-new" autocomplete="off">
      <div class="suggest grow"><input class="input" id="dm-to" placeholder="${t('chat.writeTo')}" aria-label="${t('chat.writeTo')}"><ul id="dm-sugg" hidden></ul></div>
      <button class="btn primary" type="submit">✎</button>
    </form>
    <div class="dm-list">${convosHTML()}</div>`;
}

// Conversations, la plus récente d'abord (redessinées seules : le champ « Écrire à… » n'est pas touché)
function convosHTML() {
  const convos = [...threads.entries()].filter(([, list]) => list.length)
    .map(([name, list]) => ({ name, last: list[list.length - 1] }))
    .sort((a, b) => b.last.id - a.last.id);
  return `${convos.map(c => {
      const n = unreadThread(c.name);
      const av = c.last.name === me() ? c.last.to_avatar : c.last.avatar;
      return `<button type="button" class="dm-row${n ? ' unread' : ''}" data-dm="${esc(c.name)}">
        ${avatarHTML(c.name, av, 'av')}
        <span class="dm-main"><b>${esc(c.name)}</b><small>${c.last.name === me() ? `${t('chat.you')} ` : ''}${esc(c.last.text)}</small></span>
        ${n ? `<b class="nav-badge">${n}</b>` : `<small class="dm-time">${hhmm(c.last.at)}</small>`}
      </button>`;
    }).join('') || '<div class="chat-empty">✉</div>'}`;
}

function paint() {
  const panel = $('#chat-panel');
  if (!panel) return;
  const thread = view !== 'salon' && view !== 'dms';
  panel.querySelector('.chat-head').innerHTML = thread
    ? `<button type="button" class="chat-back" data-view="dms" aria-label="${t('back')}">‹</button>
       <a class="chat-who" href="#/joueur/${encodeURIComponent(view)}">${esc(view)}</a>`
    : tabsHTML();
  const body = panel.querySelector('.chat-body');
  if (view === 'dms') {
    body.innerHTML = listHTML();
    panel.querySelector('#chat-form').hidden = true;
    return;
  }
  const list = view === 'salon' ? salon : (threads.get(view) || []);
  body.innerHTML = `<div id="chat-list" class="chat-list">${list.map(m => msgHTML(m, thread)).join('') || '<div class="chat-empty">💬</div>'}</div>`;
  panel.querySelector('#chat-form').hidden = false;
  panel.querySelector('#chat-input').placeholder = thread ? t('chat.phTo', { name: view }) : t('chat.ph');
  const el = $('#chat-list');
  el.scrollTop = el.scrollHeight;
  if (list.length) markRead(view, list[list.length - 1].id);
}

// Ajoute les nouveaux messages à la vue ouverte sans tout redessiner (la position de lecture est gardée)
function refresh(fresh) {
  if (!open) return;
  const thread = view !== 'salon' && view !== 'dms';
  const here = fresh.filter(m => (view === 'salon' ? !m.to : thread && m.to && other(m) === view));
  const el = $('#chat-list');
  if (el && here.length) {
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    el.querySelector('.chat-empty')?.remove();
    for (const m of here) if (!el.querySelector(`[data-id="${m.id}"]`)) el.insertAdjacentHTML('beforeend', msgHTML(m, thread));
    if (nearBottom) el.scrollTop = el.scrollHeight;
    markRead(view, here[here.length - 1].id);
  }
  if (view === 'dms' && fresh.length) {
    const box = $('#chat-panel .dm-list');
    if (box) box.innerHTML = convosHTML();
  }
  if (!thread) $('#chat-panel .chat-head').innerHTML = tabsHTML();
}

async function poll() {
  clearTimeout(timer);
  if (!document.hidden && state.user) {
    try {
      const { messages } = await api(loaded ? `/chat?after=${lastId}` : '/chat');
      const before = lastId;
      add(messages);
      if (!loaded) {
        loaded = true;
        // Première visite du salon : on ne compte pas tout l'historique comme « non lu »
        if (!store.get('pxi_chat_seen') && salon.length) markRead('salon', salon[salon.length - 1].id);
      }
      refresh(messages.filter(m => m.id > before || !before));
      paintBadge();
    } catch { /* réseau : on réessaie au prochain tour */ }
  }
  timer = setTimeout(poll, open ? OPEN_MS : CLOSED_MS);
}

function openPanel(target) {
  if (!open) {
    open = true;
    document.body.classList.add('chat-open');
    const panel = document.createElement('aside');
    panel.id = 'chat-panel';
    panel.setAttribute('aria-label', t('chat.title'));
    panel.innerHTML = `<header><div class="chat-head"></div><button class="chat-close" type="button" aria-label="${t('close')}">✕</button></header>
      <div class="chat-body"></div>
      <form id="chat-form" class="chat-form" autocomplete="off">
        <input class="input" id="chat-input" maxlength="300" aria-label="${t('chat.ph')}" enterkeyhint="send">
        <button class="btn primary" type="submit" aria-label="${t('chat.send')}">➤</button>
      </form>`;
    document.body.appendChild(panel);
    panel.addEventListener('click', onClick);
    panel.addEventListener('submit', onSubmit);
    panel.addEventListener('input', onInput);
    panel.addEventListener('keydown', onKey);
  }
  view = target || view;
  paint();
  paintBadge();
  if (matchMedia('(min-width: 761px)').matches && view !== 'dms') $('#chat-input')?.focus();
  poll();
}

function closePanel() {
  open = false;
  $('#chat-panel')?.remove();
  document.body.classList.remove('chat-open');
  paintBadge();
  poll();
}

// Ouvre directement une conversation privée (bouton « Message » d'un profil)
export function openChatWith(name) {
  if (!name || name === me()) return;
  if (!threads.has(name)) threads.set(name, []);
  openPanel(name);
}

function onClick(e) {
  if (e.target.closest('.chat-close')) { closePanel(); return; }
  const v = e.target.closest('[data-view]');
  if (v) { view = v.dataset.view; sfx.click(); paint(); return; }
  const dm = e.target.closest('[data-dm]');
  if (dm && dm.dataset.dm !== me()) {
    if (!threads.has(dm.dataset.dm)) threads.set(dm.dataset.dm, []);
    view = dm.dataset.dm;
    sfx.click();
    paint();
    return;
  }
  const pick = e.target.closest('[data-pick]');
  if (pick) { $('#dm-to').value = pick.dataset.pick; $('#dm-sugg').hidden = true; $('#dm-new').requestSubmit(); }
}

// Remplissage automatique : dès la 1re lettre, les pseudos qui commencent par ce qui est tapé
let suggTimer;
let suggAt = -1;
function onInput(e) {
  if (e.target.id !== 'dm-to') return;
  clearTimeout(suggTimer);
  const q = e.target.value.trim();
  const ul = $('#dm-sugg');
  if (!q) { ul.hidden = true; return; }
  suggTimer = setTimeout(async () => {
    const { players } = await api(`/players?q=${encodeURIComponent(q)}`).catch(() => ({ players: [] }));
    if ($('#dm-to')?.value.trim() !== q) return; // une réponse en retard sur ce qui est tapé
    suggAt = -1;
    ul.innerHTML = players.map(n => `<li><button type="button" data-pick="${esc(n)}"><b>${esc(n.slice(0, q.length))}</b>${esc(n.slice(q.length))}</button></li>`).join('');
    ul.hidden = !players.length;
  }, 120);
}

// Flèches haut/bas pour choisir, Entrée pour ouvrir, Échap pour fermer la liste
function onKey(e) {
  if (e.target.id !== 'dm-to') return;
  const ul = $('#dm-sugg');
  const items = [...ul.querySelectorAll('[data-pick]')];
  if (ul.hidden || !items.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    suggAt = (suggAt + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((b, i) => b.classList.toggle('on', i === suggAt));
  } else if (e.key === 'Enter' && suggAt >= 0) {
    e.preventDefault();
    items[suggAt].click();
  } else if (e.key === 'Escape') {
    ul.hidden = true;
  }
}

async function onSubmit(e) {
  e.preventDefault();
  if (e.target.id === 'dm-new') {
    const name = $('#dm-to').value.trim();
    if (name) openChatWith(name);
    return;
  }
  const input = $('#chat-input');
  const text = input.value.trim();
  if (!text || busy) return;
  busy = true;
  const to = view !== 'salon' && view !== 'dms' ? view : null;
  try {
    const { message } = await api('/chat', { method: 'POST', body: to ? { text, to } : { text } });
    input.value = '';
    add([message]);
    refresh([message]);
    sfx.click();
  } catch (err) { toast(err.message, true); }
  busy = false;
  input.focus();
}

export function initChat() {
  const btn = document.createElement('button');
  btn.id = 'chat-btn';
  btn.type = 'button';
  btn.title = t('chat.title');
  btn.setAttribute('aria-label', t('chat.title'));
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
  btn.addEventListener('click', () => (open ? closePanel() : openPanel()));
  document.body.appendChild(btn);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  poll();
}
