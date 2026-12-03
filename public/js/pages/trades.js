import { t } from '../i18n.js';
import { state, api, cardHTML, esc, toast, ago, cardName } from '../core.js';

const norm = s => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

export async function tradesPage(main, [tab = 'recus', who]) {
  function head() {
    return `<div class="page-head"><h1 class="h-display">${t('trades.title')}</h1></div>
      <div class="tabs">
        <a class="tab ${tab === 'recus' ? 'on' : ''}" href="#/echanges/recus">${t('trades.received')}</a>
        <a class="tab ${tab === 'envoyes' ? 'on' : ''}" href="#/echanges/envoyes">${t('trades.sent')}</a>
        <a class="tab ${tab === 'nouveau' ? 'on' : ''}" href="#/echanges/nouveau">+ ${t('trades.new')}</a>
      </div>`;
  }

  const mini = ids => (ids.length
    ? `<div class="mini-row">${ids.map(id => cardHTML(state.cards[id], { size: 120 })).join('')}</div>`
    : '');

  async function listView() {
    main.innerHTML = `${head()}<div id="list" class="row-list"><div class="loading" style="min-height:120px"><div class="ball"></div></div></div>`;
    const { trades } = await api('/trades');
    const mine = trades.filter(x => x.outgoing === (tab === 'envoyes'));
    main.querySelector('#list').innerHTML = mine.length ? mine.map(x => {
      // Du point de vue du joueur connecté
      const youGive = x.outgoing ? x.give : x.want;
      const youGet = x.outgoing ? x.want : x.give;
      const actions = x.status !== 'pending' ? `<span class="badge">${t(`trades.status.${x.status}`)}</span>`
        : x.outgoing ? `<button class="btn small danger" data-act="cancel" data-id="${x.id}">${t('trades.cancelBtn')}</button>`
          : `<button class="btn small" data-act="decline" data-id="${x.id}">${t('trades.decline')}</button>
             <button class="btn small primary" data-act="accept" data-id="${x.id}">${t('trades.accept')}</button>`;
      return `<div class="panel trade">
        <div class="trade-head"><b>${x.outgoing ? t('trades.to', { name: esc(x.to_name) }) : t('trades.from', { name: esc(x.from_name) })}</b>
          <span class="dim">${ago(x.created_at)}</span><span style="display:flex;gap:6px">${actions}</span></div>
        <div class="trade-sides">
          <div><h4>${t('trades.youGive')}</h4>${mini(youGive)}</div><div class="arrow">⇄</div>
          <div><h4>${t('trades.youGet')}</h4>${mini(youGet)}</div>
        </div></div>`;
    }).join('') : '';
  }

  async function newView() {
    const give = new Set();
    const want = new Set();
    let theirs = null;
    let qMine = '';
    let qTheirs = '';
    if (who) {
      try { theirs = await api(`/players/${encodeURIComponent(who)}`); } catch (e) { toast(e.message, true); }
    }

    function grid(entries, q, selected, side) {
      const list = entries.map(([id, qty]) => ({ c: state.cards[id], qty }))
        .filter(x => x.c && x.c.rarity < 6 && (!q || norm(cardName(x.c)).includes(norm(q)))) // (le GOAT ne s'échange pas)
        .sort((a, b) => b.c.rarity - a.c.rarity).slice(0, 150);
      return list.map(x => cardHTML(x.c, { href: false, qty: x.qty, selected: selected.has(x.c.id), size: 160 })).join('');
    }

    // Cartes choisies, chacune avec une croix pour la retirer
    const picked = (set, side) => (set.size
      ? `<div class="mini-row">${[...set].map(id => `<div class="pick-slot">${cardHTML(state.cards[id], { href: false, size: 120 })}
          <button type="button" class="pick-x" data-unpick="${side}" data-id="${id}" aria-label="${t('close')}">✕</button></div>`).join('')}</div>`
      : '');
    // Résumé de l'échange (ce que je donne / ce que je demande) + bouton d'envoi
    function box() {
      return `<div class="trade-sides">
          <div><h4>${t('trades.give')}</h4>${picked(give, 'give')}</div><div class="arrow">⇄</div>
          <div><h4>${t('trades.want')}</h4>${picked(want, 'want')}</div>
        </div>
        <div><button class="btn primary" data-send ${give.size + want.size ? '' : 'disabled'}>${t('trades.send')}</button></div>`;
    }
    // Sur téléphone : barre fixée en bas avec les compteurs et le bouton, toujours visible pendant qu'on choisit
    function bar() {
      return `<span>${t('trades.give')} <b>${give.size}</b> · ${t('trades.want')} <b>${want.size}</b></span>
        <button class="btn primary small" data-send ${give.size + want.size ? '' : 'disabled'}>${t('trades.send')}</button>`;
    }
    const paintSummary = () => {
      main.querySelector('#trade-box').innerHTML = box();
      main.querySelector('#trade-bar').innerHTML = bar();
    };

    function render() {
      main.innerHTML = `${head()}
        <div class="filters">
          <div class="suggest"><input class="input" style="width:100%" id="who" placeholder="${t('trades.playerPh')}" value="${esc(theirs?.name || who || '')}" autocomplete="off" aria-label="${t('trades.with')}"><ul id="sugg" hidden></ul></div>
        </div>
        ${theirs ? `
          <div class="panel trade" id="trade-box" style="margin-bottom:18px">${box()}</div>
          <div class="picker">
            <div class="panel inv-panel"><h3 style="margin-bottom:8px">${t('trades.myCards')}</h3>
              <input class="input" style="width:100%;margin-bottom:10px" id="qm" type="search" placeholder="${t('col.search')}" value="${esc(qMine)}">
              <div class="grid small" data-side="give" id="grid-give">${grid([...state.owned.entries()], qMine, give, 'give')}</div></div>
            <div class="panel inv-panel"><h3 style="margin-bottom:8px">${t('trades.theirCards', { name: esc(theirs.name) })}</h3>
              <input class="input" style="width:100%;margin-bottom:10px" id="qt" type="search" placeholder="${t('col.search')}" value="${esc(qTheirs)}">
              <div class="grid small" data-side="want" id="grid-want">${grid(theirs.cards, qTheirs, want, 'want')}</div></div>
          </div>
          <div class="trade-bar" id="trade-bar">${bar()}</div>` : ''}`;
    }

    let timer;
    let searchTimer;
    main.addEventListener('input', e => {
      if (e.target.id === 'who') {
        clearTimeout(timer);
        const q = e.target.value.trim();
        timer = setTimeout(async () => {
          const ul = main.querySelector('#sugg');
          if (!q) { ul.hidden = true; return; }
          const { players } = await api(`/players?q=${encodeURIComponent(q)}`);
          ul.innerHTML = players.map(n => `<li><button type="button" data-who="${esc(n)}">${esc(n)}</button></li>`).join('');
          ul.hidden = !players.length;
        }, 200);
      }
      // Recherche : on ne redessine que la liste concernée (le champ garde le focus, le clavier reste ouvert)
      if (e.target.id === 'qm' || e.target.id === 'qt') {
        clearTimeout(searchTimer);
        const mine = e.target.id === 'qm';
        const value = e.target.value;
        searchTimer = setTimeout(() => {
          if (mine) { qMine = value; main.querySelector('#grid-give').innerHTML = grid([...state.owned.entries()], qMine, give, 'give'); }
          else { qTheirs = value; main.querySelector('#grid-want').innerHTML = grid(theirs.cards, qTheirs, want, 'want'); }
        }, 150);
      }
    });
    main.addEventListener('keydown', e => {
      if (e.target.id === 'who' && e.key === 'Enter' && e.target.value.trim()) {
        location.hash = `#/echanges/nouveau/${encodeURIComponent(e.target.value.trim())}`;
      }
    });
    let sending = false;
    main.addEventListener('click', async e => {
      const pick = e.target.closest('[data-who]');
      if (pick) { location.hash = `#/echanges/nouveau/${encodeURIComponent(pick.dataset.who)}`; return; }
      const un = e.target.closest('[data-unpick]');
      if (un) {
        const side = un.dataset.unpick;
        const id = Number(un.dataset.id);
        (side === 'give' ? give : want).delete(id);
        main.querySelector(`#grid-${side} .card[data-id="${id}"]`)?.classList.remove('selected');
        paintSummary();
        return;
      }
      const card = e.target.closest('.picker .card');
      if (card) {
        // Juste la carte touchée et le résumé : pas de page reconstruite, pas de saut ni de photos rechargées
        const set = card.parentElement.dataset.side === 'give' ? give : want;
        const id = Number(card.dataset.id);
        if (set.has(id)) set.delete(id);
        else if (set.size < 10) set.add(id);
        else { toast(t('err.too_many_cards'), true); return; }
        card.classList.toggle('selected', set.has(id));
        paintSummary();
        return;
      }
      if (e.target.closest('[data-send]') && !sending) {
        sending = true;
        try {
          await api('/trades', { method: 'POST', body: { to: theirs.name, give: [...give], want: [...want] } });
          toast(t('trades.sentOk'));
          location.hash = '#/echanges/envoyes';
        } catch (err) { toast(err.message, true); }
        sending = false;
      }
    });
    render();
    return () => { clearTimeout(timer); clearTimeout(searchTimer); };
  }

  if (tab === 'nouveau') return newView();

  main.addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    try {
      await api(`/trades/${b.dataset.id}/${b.dataset.act}`, { method: 'POST' });
      if (b.dataset.act === 'accept') toast(t('trades.done'));
    } catch (err) { toast(err.message, true); }
    await listView();
  });
  await listView();
}
