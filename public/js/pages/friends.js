// Amis : ajouter quelqu'un par son pseudo, accepter ou refuser les demandes, voir ses amis
import { t, fmt } from '../i18n.js';
import { api, esc, toast, avatarHTML, who, ago, refreshFriends, confirmBox } from '../core.js';
import { sfx } from '../sfx.js';
import { openChatWith } from '../chat.js';

export async function friendsPage(main) {
  let d;
  let busy = false;

  const card = (f, actions) => `<div class="friend-card">
    ${avatarHTML(f.name, f.avatar, 'av av-rank')}
    <div class="fc-main"><b>${who(f.name)}</b>
      <small>${f.created_at ? ago(f.created_at) : `${fmt(f.uniq || 0)} ${t('rank.cards')}`}${f.title && f.title !== 'rookie' ? ` · ${t(`title.${f.title}`)}` : ''}</small></div>
    <div class="fc-actions">${actions}</div>
  </div>`;
  const act = (name, a, label, cls = '') => `<button class="btn small ${cls}" data-act="${a}" data-name="${esc(name)}">${label}</button>`;

  function render() {
    main.innerHTML = `<div class="page-head"><h1 class="h-display">${t('friends.title')}</h1></div>
      <form class="friend-add panel" id="add-form">
        <div class="suggest grow"><input class="input" style="width:100%" id="add-name" placeholder="${t('friends.addPh')}" autocomplete="off" aria-label="${t('friends.add')}"><ul id="sugg" hidden></ul></div>
        <button class="btn primary" type="submit">＋ ${t('friends.add')}</button>
      </form>

      ${d.incoming.length ? `<section class="section"><h2 class="h-display">${t('friends.incoming')} <span class="tab-n">${d.incoming.length}</span></h2>
        <div class="friend-grid">${d.incoming.map(f => card(f, act(f.name, 'accept', `✔ ${t('friends.accept')}`, 'primary') + act(f.name, 'decline', '✕'))).join('')}</div></section>` : ''}

      <section class="section"><h2 class="h-display">${t('friends.list')} <span class="muted">${d.friends.length}</span></h2>
        <div class="friend-grid">${d.friends.map(f => card(f,
          `<button class="btn small" type="button" data-dm="${esc(f.name)}" title="${t('player.message')}">✉</button><a class="btn small" href="#/echanges/nouveau/${encodeURIComponent(f.name)}">⇄</a>${act(f.name, 'remove', '✕', 'ghost')}`)).join('')}</div></section>

      ${d.outgoing.length ? `<section class="section"><h2 class="h-display">${t('friends.outgoing')}</h2>
        <div class="friend-grid">${d.outgoing.map(f => card(f, act(f.name, 'decline', t('cancel'), 'ghost'))).join('')}</div></section>` : ''}`;
  }

  async function reload() {
    d = await api('/friends');
    refreshFriends();
    render();
  }

  async function run(name, action) {
    if (busy) return;
    busy = true;
    try {
      await api(`/friends/${encodeURIComponent(name)}/${action}`, { method: 'POST' });
      sfx[action === 'add' || action === 'accept' ? 'coin' : 'click']();
      if (action === 'add') toast(t('friends.sent', { name }));
      await reload();
    } catch (err) { sfx.error(); toast(err.message, true); }
    busy = false;
  }

  main.addEventListener('click', async e => {
    const dm = e.target.closest('[data-dm]');
    if (dm) { openChatWith(dm.dataset.dm); return; }
    const b = e.target.closest('[data-act]');
    if (b) {
      if (b.dataset.act === 'remove' && !(await confirmBox(t('friends.removeConfirm', { name: esc(b.dataset.name) }), { ok: t('friends.remove'), danger: true }))) return;
      run(b.dataset.name, b.dataset.act);
      return;
    }
    const s = e.target.closest('[data-pick]');
    if (s) { main.querySelector('#add-name').value = s.dataset.pick; main.querySelector('#sugg').hidden = true; }
  });
  main.addEventListener('submit', e => {
    e.preventDefault();
    const name = main.querySelector('#add-name').value.trim();
    if (name) run(name, 'add');
  });
  // Suggestions de pseudos pendant la saisie
  let timer;
  main.addEventListener('input', e => {
    if (e.target.id !== 'add-name') return;
    clearTimeout(timer);
    const q = e.target.value.trim();
    const ul = main.querySelector('#sugg');
    if (q.length < 2) { ul.hidden = true; return; }
    timer = setTimeout(async () => {
      const { players } = await api(`/players?q=${encodeURIComponent(q)}`).catch(() => ({ players: [] }));
      ul.innerHTML = players.map(n => `<li data-pick="${esc(n)}">${esc(n)}</li>`).join('');
      ul.hidden = !players.length;
    }, 200);
  });

  main.innerHTML = '<div class="loading"><div class="ball"></div></div>';
  await reload();
}
