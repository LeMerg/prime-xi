// Missions : compléter des albums, agrandir sa collection, ouvrir des boosters… chacune rapporte des € et des boosters
import { t, fmt, money } from '../i18n.js';
import { state, api, esc, toast, clubName, refreshMissions } from '../core.js';
import { sfx } from '../sfx.js';
import { burst } from '../fx.js';
import { loginTiles, claimLogin } from '../login.js';

const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
const KINDS = ['col', 'albums', 'top', 'packs', 'wins'];
// Prêtes en haut, puis en cours (les plus avancées d'abord), puis déjà récupérées
const rank = m => (m.done && !m.claimed ? 0 : m.claimed ? 2 : 1);
const byState = (a, b) => rank(a) - rank(b) || b.have / b.goal - a.have / a.goal;

export async function missionsPage(main, _, params) {
  let data;
  let tab = params.get('tab') || 'albums';
  let q = '';
  let busy = false;

  const reward = m => `<span class="reward"><b>+${money(m.coins)}</b>${m.packs ? `<b class="rw-pack">+${m.packs} 🎴</b>` : ''}</span>`;
  const stars = n => `<span class="stars" aria-label="${n}/5">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>`;
  const label = m => (m.kind === 'album' ? esc(clubName(m.club)) : m.kind === 'day' ? t(`mis.day.${m.task}`)
    : t(`mis.${m.kind}${m.goal === 1 ? '1' : ''}`, { n: fmt(m.goal) }));

  function row(m) {
    const pct = Math.round((m.have / m.goal) * 100);
    const cls = m.claimed ? 'claimed' : m.done ? 'ready' : '';
    return `<div class="mission ${cls}" data-id="${esc(m.id)}">
      <div class="m-main">
        <div class="m-title">${m.kind === 'album' ? `<a href="#/collection/club/${encodeURIComponent(m.club)}">${label(m)}</a>${stars(m.stars)}` : label(m)}</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <small>${fmt(m.have)}/${fmt(m.goal)}</small>
      </div>
      ${reward(m)}
      ${m.claimed ? `<span class="badge">✔ ${t('mis.claimed')}</span>`
        : `<button class="btn ${m.done ? 'primary' : ''} small" data-claim="${esc(m.id)}" ${m.done ? '' : 'disabled'}>${t('mis.claim')}</button>`}
    </div>`;
  }

  function body() {
    if (tab === 'albums') {
      const list = data.missions.filter(m => m.kind === 'album' && (!q || norm(clubName(m.club)).includes(norm(q))))
        .sort((a, b) => byState(a, b) || b.stars - a.stars);
      return `<input class="input" id="mq" type="search" style="width:100%;margin-bottom:14px" placeholder="${t('mis.searchClub')}" value="${esc(q)}">
        <div class="mission-list">${list.slice(0, 150).map(row).join('')}</div>`;
    }
    // Les missions prêtes, toutes catégories confondues, tout en haut ; le reste rangé par catégorie
    const ready = data.missions.filter(m => KINDS.includes(m.kind) && m.done && !m.claimed);
    return (ready.length ? `<section class="section ready-block"><h2 class="h-display">🎁 ${t('mis.tab.ready')}</h2>
      <div class="mission-list">${ready.map(row).join('')}</div></section>` : '')
      + KINDS.map(k => `<section class="section"><h2 class="h-display">${t(`mis.kind.${k}`)}</h2>
      <div class="mission-list">${data.missions.filter(m => m.kind === k && !ready.includes(m)).sort(byState).map(row).join('')}</div></section>`).join('');
  }

  function render() {
    const ready = data.missions.filter(m => m.done && !m.claimed);
    const sum = ready.reduce((s, m) => ({ c: s.c + m.coins, p: s.p + m.packs }), { c: 0, p: 0 });
    const albums = data.missions.filter(m => m.kind === 'album');
    const daily = data.missions.filter(m => m.kind === 'day').sort(byState);
    const l = state.user.login;
    main.innerHTML = `<div class="page-head"><h1 class="h-display">${t('mis.title')}</h1></div>
      <section class="panel login-panel">
        <div class="section-head"><h2 class="h-display">${t('login.title')}</h2>
          ${l.claimed ? `<span class="badge">✔ ${t('mis.claimed')}</span>` : `<button class="btn primary" id="login-claim">${t('login.claim', { n: l.day })}</button>`}</div>
        ${loginTiles()}
      </section>
      <section class="section daily-missions"><h2 class="h-display">${t('mis.daily')}</h2>
        <div class="mission-list">${daily.map(row).join('')}</div></section>
      <div class="stats">
        <div class="panel stat"><b>${fmt(data.stats.albums)}/${fmt(albums.length)}</b><small>${t('mis.albumsDone')}</small></div>
        <div class="panel stat"><b>${fmt(data.missions.filter(m => m.claimed).length)}</b><small>${t('mis.claimedCount')}</small></div>
        <div class="panel stat"><b>${fmt(ready.length)}</b><small>${t('mis.readyCount')}</small></div>
      </div>
      <div class="mis-bar">
        <div class="tabs">
          <button class="tab ${tab === 'albums' ? 'on' : ''}" data-tab="albums">📒 ${t('mis.tab.albums')}${ready.some(m => m.kind === 'album') ? ' <span class="tab-n">!</span>' : ''}</button>
          <button class="tab ${tab === 'progress' ? 'on' : ''}" data-tab="progress">📈 ${t('mis.tab.progress')}${ready.some(m => m.kind !== 'album' && m.kind !== 'day') ? ' <span class="tab-n">!</span>' : ''}</button>
        </div>
        ${ready.length ? `<button class="btn primary claim-all" id="claim-all">🎁 ${t('mis.claimAll', { n: ready.length })}
          <span class="sub">+${money(sum.c)}${sum.p ? ` · +${sum.p} 🎴` : ''}</span></button>` : ''}
      </div>
      <div id="mbody">${body()}</div>`;
  }

  async function reload() {
    data = await api('/missions');
    refreshMissions(data);
    render();
  }

  main.addEventListener('click', async e => {
    const tb = e.target.closest('[data-tab]');
    if (tb) { tab = tb.dataset.tab; sfx.click(); render(); return; }
    if (busy) return;
    const loginBtn = e.target.closest('#login-claim');
    const all = e.target.closest('#claim-all');
    const btn = e.target.closest('[data-claim]');
    if (!loginBtn && !all && !btn) return;
    busy = true;
    const el = loginBtn || all || btn;
    el.disabled = true;
    try {
      if (loginBtn) {
        await claimLogin(loginBtn);
      } else if (all) {
        const r = await api('/missions/claim-all', { method: 'POST' });
        sfx.coin();
        burst(5, all, 60);
        toast(t('mis.gainedAll', { n: r.n, c: money(r.coins), p: r.packs }));
      } else {
        const r = await api('/missions/claim', { method: 'POST', body: { id: btn.dataset.claim } });
        sfx.coin();
        burst(4, btn, 30);
        toast(t('mis.gained', { c: money(r.coins), p: r.packs }));
      }
      await reload(); // (on reste sur le même onglet : la mission récupérée reste dans la liste)
    } catch (err) {
      sfx.error();
      toast(err.message, true);
      el.disabled = false;
    }
    busy = false;
  });
  main.addEventListener('input', e => {
    if (e.target.id !== 'mq') return;
    q = e.target.value;
    const pos = e.target.selectionStart;
    main.querySelector('#mbody').innerHTML = body();
    const input = main.querySelector('#mq');
    input.focus();
    input.setSelectionRange(pos, pos);
  });

  main.innerHTML = '<div class="loading"><div class="ball"></div></div>';
  await reload();
}
