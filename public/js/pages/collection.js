import { t, fmt } from '../i18n.js';
import { state, api, cardHTML, esc, clubName, toast, store, cardName, newStickers } from '../core.js';
import { openRecycle } from '../recycle.js';
import { sfx } from '../sfx.js';

const PAGE = 60;

function albums() {
  const map = new Map();
  for (const c of state.cards) {
    if (!c || !c.club) continue;
    const a = map.get(c.club) || { id: c.club, total: 0, owned: 0 };
    a.total += 1;
    if (state.owned.has(c.id)) a.owned += 1;
    map.set(c.club, a);
  }
  return [...map.values()].filter(a => a.total >= 5);
}

export async function collectionPage(main, [clubId], params) {
  const saved = JSON.parse(store.get('pxi_col') || '{}');
  const f = {
    tab: params.get('tab') || (clubId ? 'cards' : saved.tab || 'cards'),
    rarity: saved.rarity ?? null, q: '', scope: clubId ? 'all' : saved.scope || 'owned',
    sort: saved.sort || 'rarity', shown: PAGE, albumQ: '',
  };
  const persist = () => store.set('pxi_col', JSON.stringify({ tab: f.tab, rarity: f.rarity, scope: f.scope, sort: f.sort }));

  function list() {
    let cards = clubId ? state.cards.filter(c => c && c.club === clubId) : state.cards.filter(Boolean);
    if (f.scope === 'owned') cards = cards.filter(c => state.owned.has(c.id));
    if (f.scope === 'missing') cards = cards.filter(c => !state.owned.has(c.id));
    if (f.rarity !== null) cards = cards.filter(c => c.rarity === f.rarity);
    if (f.q) {
      const q = f.q.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
      cards = cards.filter(c => cardName(c).toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').includes(q));
    }
    // (tri par rareté explicite : les cartes ajoutées après coup ont de grands numéros mais doivent rester à leur rang)
    cards = f.sort === 'name' ? [...cards].sort((a, b) => cardName(a).localeCompare(cardName(b)))
      : [...cards].sort((a, b) => b.rarity - a.rarity || a.id - b.id);
    return cards;
  }

  function header() {
    const uniq = state.owned.size;
    let dups = 0;
    for (const q of state.owned.values()) dups += q - 1;
    if (clubId) {
      const all = state.cards.filter(c => c && c.club === clubId);
      const own = all.filter(c => state.owned.has(c.id)).length;
      return `<div class="page-head">
        <a class="muted" href="#/collection?tab=albums">← ${t('col.albumBack')}</a>
        <h1 class="h-display" style="margin-top:8px">${esc(clubName(clubId))}</h1>
        <p>${own}/${all.length} · ${Math.round((own / all.length) * 100)} %</p>
        <div class="bar" style="max-width:420px"><i style="width:${(own / all.length) * 100}%"></i></div>
      </div>`;
    }
    return `<div class="page-head"><h1 class="h-display">${t('col.title')}</h1></div>
      <div class="stats">
        <div class="panel stat"><b>${fmt(uniq)}/${fmt(state.total)}</b><small>${t('col.unique')}</small></div>
        <div class="panel stat"><b>${((uniq / state.total) * 100).toFixed(1)} %</b><small>${t('col.completion')}</small></div>
        <div class="panel stat"><b>${fmt(dups)}</b><small>${t('col.dups')}</small></div>
        <button class="btn" id="recycle" ${dups ? '' : 'disabled'}>♻ ${t('col.recycleAll')}</button>
      </div>
      <div class="tabs">
        <button class="tab ${f.tab === 'cards' ? 'on' : ''}" data-tab="cards">${t('col.cards')}</button>
        <button class="tab ${f.tab === 'albums' ? 'on' : ''}" data-tab="albums">${t('col.albums')}</button>
      </div>`;
  }

  function cardsView() {
    const cards = list();
    return `<div class="filters">
        <input class="input grow" id="q" type="search" placeholder="${t('col.search')}" value="${esc(f.q)}">
        <select class="input" id="scope">
          ${['owned', 'all', 'missing'].map(s => `<option value="${s}" ${f.scope === s ? 'selected' : ''}>${t(`col.${s}`)}</option>`).join('')}
        </select>
        <select class="input" id="sort">
          ${['rarity', 'name'].map(s => `<option value="${s}" ${f.sort === s ? 'selected' : ''}>${t(`col.sort.${s}`)}</option>`).join('')}
        </select>
      </div>
      <div class="filters">
        <button class="chip ${f.rarity === null ? 'on' : ''}" data-r="">${t('col.allRarities')}</button>
        ${[6, 5, 4, 3, 2, 1, 0].map(r => `<button class="chip ${f.rarity === r ? 'on' : ''}" data-r="${r}" style="${f.rarity === r ? `color:var(--r${r})` : ''}">${t(`rarity.${r}`)}</button>`).join('')}
      </div>
      <p class="dim" style="margin:0 0 10px">${fmt(cards.length)} ${t('rank.cards')}</p>
      ${cards.length ? `<div class="grid" id="grid">${cards.slice(0, f.shown).map(c => cardHTML(c, {
        qty: state.owned.get(c.id), missing: !state.owned.has(c.id),
      })).join('')}</div>
      ${cards.length > f.shown ? `<div class="more"><button class="btn" id="more">${t('col.more')}</button></div>` : ''}`
        : (f.scope === 'owned' ? `<div class="empty"><a class="btn primary" href="#/">${t('nav.packs')}</a></div>` : '')}`;
  }

  function albumsView() {
    const freshBy = {};
    newStickers().forEach(id => { const c = state.cards[id]; if (c?.club) freshBy[c.club] = (freshBy[c.club] || 0) + 1; });
    let a = albums();
    if (f.albumQ) a = a.filter(x => clubName(x.id).toLowerCase().includes(f.albumQ.toLowerCase()));
    a.sort((x, y) => (freshBy[y.id] || 0) - (freshBy[x.id] || 0) || y.owned - x.owned || y.total - x.total);
    return `<div class="filters"><input class="input grow" id="aq" type="search" placeholder="${t('col.allClubs')}" value="${esc(f.albumQ)}"></div>
      <div class="shelf">${a.slice(0, f.shown).map(x => {
        const name = clubName(x.id);
        const hue = [...x.id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
        return `<a class="book ${x.owned === x.total ? 'done' : ''}" style="--hue:${hue}" href="#/collection/club/${encodeURIComponent(x.id)}">
          <span class="book-spine"></span>
          <span class="book-mark">XI</span>
          ${freshBy[x.id] ? `<span class="book-new">+${freshBy[x.id]}</span>` : ''}
          <b class="book-title">${esc(name)}</b>
          <span class="book-count">${x.owned}/${x.total}</span>
          <span class="book-bar"><i style="width:${(x.owned / x.total) * 100}%"></i></span></a>`;
      }).join('')}</div>
      ${a.length > f.shown ? `<div class="more"><button class="btn" id="more">${t('col.more')}</button></div>` : ''}`;
  }

  function render(keepFocus) {
    const focusId = keepFocus && document.activeElement?.id;
    const pos = document.activeElement?.selectionStart;
    main.innerHTML = header() + (f.tab === 'albums' && !clubId ? albumsView() : cardsView());
    if (focusId) {
      const el = main.querySelector(`#${focusId}`);
      if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* select */ } }
    }
  }

  main.addEventListener('click', async e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { f.tab = tab.dataset.tab; f.shown = PAGE; persist(); render(); return; }
    const chip = e.target.closest('[data-r]');
    if (chip) { f.rarity = chip.dataset.r === '' ? null : Number(chip.dataset.r); f.shown = PAGE; persist(); render(); return; }
    if (e.target.closest('#more')) { f.shown += PAGE * 2; render(); return; }
    if (e.target.closest('#recycle')) openRecycle(() => render());
  });
  main.addEventListener('input', e => {
    if (e.target.id === 'q') { f.q = e.target.value; f.shown = PAGE; render(true); }
    if (e.target.id === 'aq') { f.albumQ = e.target.value; f.shown = PAGE; render(true); }
  });
  main.addEventListener('change', e => {
    if (e.target.id === 'scope') { f.scope = e.target.value; f.shown = PAGE; persist(); render(); }
    if (e.target.id === 'sort') { f.sort = e.target.value; persist(); render(); }
  });
  render();
}
