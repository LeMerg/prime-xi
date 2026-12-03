// Wiki : toutes les cartes du jeu, en couleur si on les a déjà eues, grisées sinon.
// Le GOAT y est, mais reste une carte mystère tant que personne ne l'a tiré.
import { t, fmt } from '../i18n.js';
import { state, cardHTML, esc, cardName, clubName, isMystery } from '../core.js';

const PAGE = 120;
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

export async function wikiPage(main) {
  const all = state.cards.filter(Boolean).sort((a, b) => b.rarity - a.rarity || a.id - b.id); // (les plus rares d'abord)
  const f = { q: '', rarity: null, pos: '', seen: 'all', shown: PAGE };
  let io;

  const known = c => state.owned.has(c.id) || state.seen.has(c.id);

  function list() {
    const q = norm(f.q);
    return all.filter(c => (f.rarity === null || c.rarity === f.rarity)
      && (!f.pos || c.pos === f.pos)
      && (f.seen === 'all' || (f.seen === 'fav' ? state.favs.has(c.id) : (f.seen === 'yes') === known(c)))
      && (!q || norm(cardName(c)).includes(q) || norm(clubName(c.club)).includes(q)));
  }

  function tile(c) {
    // (le GOAT encore mystère n'est pas grisé : la carte « ??? » se suffit)
    return `<div class="wiki-tile${known(c) || isMystery(c) ? '' : ' unknown'}">${cardHTML(c, { size: 250 })}${state.favs.has(c.id) ? '<span class="wiki-fav">★</span>' : ''}</div>`;
  }

  function grid() {
    const cards = list();
    return `<p class="wiki-count"><b>${fmt(cards.length)}</b> ${t('rank.cards')}</p>
      <div class="grid wiki-grid">${cards.slice(0, f.shown).map(tile).join('')}</div>
      ${cards.length > f.shown ? '<div class="wiki-more" id="more"></div>' : ''}`;
  }

  function paint() {
    io?.disconnect();
    main.querySelector('#wiki-body').innerHTML = grid();
    // Les cartes suivantes se chargent quand on arrive en bas
    const more = main.querySelector('#more');
    if (more) {
      io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { f.shown += PAGE; paint(); } }, { rootMargin: '600px' });
      io.observe(more);
    }
  }

  const discovered = all.filter(known).length;
  main.innerHTML = `<div class="page-head"><h1 class="h-display">${t('wiki.title')}</h1></div>
    <div class="stats">
      <div class="panel stat"><b>${fmt(discovered)}/${fmt(all.length)}</b><small>${t('wiki.discovered')}</small></div>
      <div class="panel stat"><b>${((discovered / all.length) * 100).toFixed(1)} %</b><small>${t('col.completion')}</small></div>
    </div>
    <div class="filters">
      <input class="input grow" id="wq" type="search" placeholder="${t('wiki.search')}" aria-label="${t('wiki.search')}">
      <select class="input" id="wpos" aria-label="${t('wiki.pos')}">
        <option value="">${t('wiki.allPos')}</option>
        ${['GK', 'DF', 'MF', 'FW'].map(p => `<option value="${p}">${t(`pos.${p}`)}</option>`).join('')}
      </select>
      <select class="input" id="wseen" aria-label="${t('wiki.seen')}">
        <option value="all">${t('wiki.all')}</option><option value="yes">${t('wiki.yes')}</option><option value="no">${t('wiki.no')}</option><option value="fav">⭐ ${t('wiki.fav')}</option>
      </select>
    </div>
    <div class="chips" id="wrar">
      <button class="chip on" data-r="">${t('col.all')}</button>
      ${[6, 5, 4, 3, 2, 1, 0].map(r => `<button class="chip" data-r="${r}" style="--rc:var(--r${r})">${t(`rarity.${r}`)}</button>`).join('')}
    </div>
    <div id="wiki-body"></div>`;

  let timer;
  main.querySelector('#wq').addEventListener('input', e => {
    clearTimeout(timer);
    timer = setTimeout(() => { f.q = e.target.value.trim(); f.shown = PAGE; paint(); }, 180);
  });
  main.querySelector('#wpos').addEventListener('change', e => { f.pos = e.target.value; f.shown = PAGE; paint(); });
  main.querySelector('#wseen').addEventListener('change', e => { f.seen = e.target.value; f.shown = PAGE; paint(); });
  main.querySelector('#wrar').addEventListener('click', e => {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    f.rarity = b.dataset.r === '' ? null : Number(b.dataset.r);
    f.shown = PAGE;
    main.querySelectorAll('#wrar .chip').forEach(x => x.classList.toggle('on', x === b));
    paint();
  });
  paint();
  return () => io?.disconnect();
}
