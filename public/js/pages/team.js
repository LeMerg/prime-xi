// Mon équipe : 11 cartes sur un terrain, une formation, et les notes qui en découlent (attaque, milieu, défense, collectif).
import { t } from '../i18n.js';
import { state, api, cardHTML, esc, toast, cardName } from '../core.js';
import { sfx } from '../sfx.js';
import { FORMATIONS, DEFAULT_FORMATION, TEAM_SIZE, teamStats, autoTeam, posPenalty } from '../match-core.js';
import { matchCard } from '../match.js';

const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export async function teamPage(main) {
  const d = await api('/team');
  let f = d.team.f;
  let slots = [...d.team.s];
  let saved = JSON.stringify({ f, s: slots });
  let busy = false;

  const owned = () => [...state.owned.entries()].filter(([, q]) => q > 0).map(([id]) => matchCard(id)).filter(Boolean);
  const dirty = () => JSON.stringify({ f, s: slots }) !== saved;

  function statBar(label, v, cls = '') {
    return `<div class="tstat ${cls}"><span>${label}</span><div class="tbar"><i style="width:${Math.max(4, Math.min(100, v))}%"></i></div><b>${v}</b></div>`;
  }

  function render() {
    const pos = FORMATIONS[f];
    const players = slots.map(id => (id ? matchCard(id) : null));
    const st = teamStats(f, players);
    // Le terrain, des attaquants (en haut) au gardien (en bas)
    const rows = ['FW', 'MF', 'DF', 'GK'].map(line => `<div class="pitch-row">${pos.map((p, i) => (p === line ? slotHTML(i, p, players[i], st) : '')).join('')}</div>`).join('');
    const filled = slots.filter(Boolean).length;
    main.innerHTML = `<div class="page-head"><div class="kicker">${t('team.kicker')}</div><h1 class="h-display">${t('team.title')}</h1></div>
      <div class="team-layout">
        <div class="pitch">${rows}</div>
        <aside class="panel team-side">
          <div class="team-ovr"><b>${filled ? st.overall : '—'}</b><span>${t('team.overall')}</span></div>
          <div class="formations">${Object.keys(FORMATIONS).map(k => `<button type="button" class="chip ${k === f ? 'on' : ''}" data-f="${k}">${k}</button>`).join('')}</div>
          ${statBar(t('team.attack'), st.attack)}${statBar(t('team.midfield'), st.midfield)}
          ${statBar(t('team.defense'), st.defense)}${statBar(t('team.keeper'), st.keeper)}
          ${statBar(t('team.collective'), st.collective, 'chem')}
          <p class="team-count">${t('team.count', { n: filled, max: TEAM_SIZE })}</p>
          <div class="team-actions">
            <button class="btn" type="button" id="auto">⚡ ${t('team.auto')}</button>
            <button class="btn primary" type="button" id="save" ${dirty() ? '' : 'disabled'}>${t(dirty() ? 'team.save' : 'team.saved')}</button>
            <a class="btn ghost" href="#/matchs">⚽ ${t('team.toMatches')}</a>
          </div>
        </aside>
      </div>`;
  }

  function slotHTML(i, pos, p, st) {
    if (!p) {
      return `<button type="button" class="tslot empty" data-slot="${i}"><span class="plus">＋</span><span>${t(`pos.short.${pos}`)}</span></button>`;
    }
    const off = posPenalty(p.pos, pos);
    return `<button type="button" class="tslot${off ? ' off' : ''}" data-slot="${i}">
      ${cardHTML(state.cards[p.id], { href: false, size: 160 })}
      <span class="ovr-badge">${st.eff[i]}</span>
      ${st.chem[i] ? `<span class="chem-badge" title="${t('team.collective')}">+${st.chem[i]}</span>` : ''}
      ${off ? `<span class="off-badge">${t(`pos.short.${pos}`)}</span>` : ''}
    </button>`;
  }

  // Choix d'un joueur pour une place : les meilleurs à ce poste d'abord
  function openPicker(i) {
    const pos = FORMATIONS[f][i];
    const taken = new Set(slots.filter((id, k) => id && k !== i));
    const takenQ = new Set([...taken].map(id => matchCard(id)?.qid));
    const list = owned().filter(c => !taken.has(c.id) && !takenQ.has(c.qid))
      .map(c => ({ c, v: c.rating - posPenalty(c.pos, pos) }))
      .sort((a, b) => b.v - a.v || b.c.rating - a.c.rating);
    const wrap = document.createElement('div');
    wrap.className = 'modal-wrap';
    const grid = q => list.filter(x => !q || norm(cardName(state.cards[x.c.id])).includes(norm(q))).slice(0, 120)
      .map(x => `<button type="button" class="pick-card" data-pick="${x.c.id}">${cardHTML(state.cards[x.c.id], { href: false, size: 160 })}
        <span class="ovr-badge${x.v < x.c.rating ? ' low' : ''}">${x.v}</span></button>`).join('')
      || `<p class="muted">${t('team.noCard')}</p>`;
    wrap.innerHTML = `<div class="modal picker-modal" role="dialog" aria-modal="true">
      <div class="picker-head"><h3>${t('team.pickTitle', { pos: t(`pos.${pos}`) })}</h3>
        <button class="chat-close" type="button" data-close aria-label="${t('close')}">✕</button></div>
      <input class="input" id="pick-q" type="search" placeholder="${t('col.search')}" autocomplete="off">
      <div class="pick-grid" id="pick-grid">${grid('')}</div>
      ${slots[i] ? `<button class="btn ghost" type="button" data-remove>✕ ${t('team.remove')}</button>` : ''}
    </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add('modal-open');
    const close = () => { wrap.remove(); document.body.classList.remove('modal-open'); };
    wrap.addEventListener('click', e => {
      if (e.target === wrap || e.target.closest('[data-close]')) { close(); return; }
      if (e.target.closest('[data-remove]')) { slots[i] = null; close(); render(); return; }
      const b = e.target.closest('[data-pick]');
      if (b) { slots[i] = Number(b.dataset.pick); sfx.click(); close(); render(); }
    });
    wrap.querySelector('#pick-q').addEventListener('input', e => { wrap.querySelector('#pick-grid').innerHTML = grid(e.target.value.trim()); });
  }

  main.addEventListener('click', async e => {
    const s = e.target.closest('[data-slot]');
    if (s) { openPicker(Number(s.dataset.slot)); return; }
    const fb = e.target.closest('[data-f]');
    if (fb) {
      // Même joueurs, nouvelle formation : chacun garde sa place dans l'ordre
      f = fb.dataset.f;
      sfx.click();
      render();
      return;
    }
    if (e.target.closest('#auto')) {
      slots = autoTeam(f, owned());
      sfx.coin();
      render();
      return;
    }
    if (e.target.closest('#save') && !busy) {
      busy = true;
      try {
        const r = await api('/team', { method: 'PUT', body: { f, s: slots } });
        saved = JSON.stringify({ f, s: slots });
        if (state.user) state.user.teamOvr = r.ovr;
        toast(t('team.savedOk', { n: r.ovr }));
        sfx.coin();
        render();
      } catch (err) { sfx.error(); toast(err.message, true); }
      busy = false;
    }
  });

  if (!slots.some(Boolean) && owned().length) slots = autoTeam(f || DEFAULT_FORMATION, owned()); // première visite : une équipe proposée
  render();
}

