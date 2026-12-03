import { t } from '../i18n.js';
import { state, cardHTML, esc, clubName, cardName, newStickers, clearNewStickers } from '../core.js';
import { sfx } from '../sfx.js';

const PER_PAGE = 9; // 3 × 3 emplacements par page, comme un album Panini
const wait = ms => new Promise(r => setTimeout(r, ms));

// Album d'un club, façon livre Panini : pages numérotées, cartes collées, emplacements vides
export async function albumPage(main, [clubId], params) {
  const cards = state.cards.filter(c => c && c.club === clubId)
    .sort((a, b) => b.rarity - a.rarity || a.id - b.id);
  if (!cards.length) { location.hash = '#/collection?tab=albums'; return; }
  const pages = Math.ceil(cards.length / PER_PAGE);
  const owned = cards.filter(c => state.owned.has(c.id)).length;
  const spreadSize = () => (matchMedia('(min-width: 900px)').matches ? 2 : 1);
  let busy = false;
  // Autocollants obtenus depuis la dernière visite de cet album : ils se collent tout seuls, avec une animation
  const fresh = new Set(newStickers().filter(id => state.cards[id]?.club === clubId && state.owned.has(id)));
  // Page de départ : celle de la carte demandée (?carte=…), sinon celle du premier nouvel autocollant
  const focusId = Number(params?.get('carte')) || [...fresh][0];
  const focusIdx = focusId ? cards.findIndex(c => c.id === focusId) : -1;
  let first = focusIdx >= 0 ? Math.floor(focusIdx / PER_PAGE) : 0; // index de la première page affichée

  function slot(c, n) {
    if (!c) return '<div class="sticker-slot blank"></div>';
    const qty = state.owned.get(c.id);
    if (qty) {
      const isFresh = fresh.has(c.id);
      return `<div class="sticker-slot filled${isFresh ? ' just-stuck' : ''}" style="--tilt:${((c.id * 37) % 5) - 2}deg; --d:${(n % PER_PAGE) * 90}ms">
        <span class="slot-no">${n}</span>${cardHTML(c, { size: 250, qty, isNew: isFresh })}</div>`;
    }
    return `<a class="sticker-slot empty" href="#/carte/${c.id}" style="--rc:var(--r${c.rarity})">
      <span class="slot-big">${n}</span>
      <span class="slot-name">${esc(c.secret && !c.name ? '???' : cardName(c))}</span>
      <span class="slot-rar">${t(`rarity.${c.rarity}`)}</span></a>`;
  }

  function page(p, side) {
    if (p >= pages) return `<div class="album-page ${side} back-cover"><div class="cover-mark">XI</div></div>`;
    const items = cards.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
    const filled = items.filter(c => state.owned.has(c.id)).length;
    return `<div class="album-page ${side}">
      <header><b>${esc(clubName(clubId))}</b><span>${filled}/${items.length}</span></header>
      <div class="sticker-grid">${Array.from({ length: PER_PAGE }, (_, i) => slot(items[i], p * PER_PAGE + i + 1)).join('')}</div>
      <footer>${t('album.page', { n: p + 1 })}</footer>
    </div>`;
  }

  function render() {
    const size = spreadSize();
    first = Math.min(first - (first % size), Math.max(0, (Math.ceil(pages / size) - 1) * size));
    const pct = Math.round((owned / cards.length) * 100);
    main.innerHTML = `<div class="album-head">
        <a class="muted" href="#/collection?tab=albums">← ${t('col.albumBack')}</a>
        <div class="album-title">
          <div><div class="kicker">${t('album.label')}</div><h1 class="h-display">${esc(clubName(clubId))}</h1></div>
          <div class="album-progress"><b>${owned}/${cards.length}</b><span>${pct} %</span>
            <div class="bar"><i style="width:${pct}%"></i></div></div>
        </div>
      </div>
      <div class="album-book spread-${size}" id="book">
        ${page(first, size === 2 ? 'left' : 'single')}
        ${size === 2 ? page(first + 1, 'right') : ''}
      </div>
      <div class="album-nav">
        <button class="btn" id="prev" aria-label="${t('album.prev')}">‹</button>
        <span class="muted"></span>
        <button class="btn" id="next" aria-label="${t('album.next')}">›</button>
      </div>`;
    paintNav();
  }

  // Numéros de page et flèches, sans reconstruire l'album
  function paintNav() {
    const size = spreadSize();
    main.querySelector('.album-nav span').textContent = size === 2 && first + 1 < pages
      ? t('album.pages', { a: first + 1, b: first + 2, n: pages }) : t('album.pageOf', { a: first + 1, n: pages });
    main.querySelector('#prev').disabled = first === 0;
    main.querySelector('#next').disabled = first + size >= pages;
  }

  // Tourner la page comme dans un vrai album : une feuille se soulève et pivote autour de la reliure.
  // Recto de la feuille = page qu'on quitte, verso = page qui arrive ; en dessous, la page suivante est déjà là.
  // Les pages déjà affichées sont déplacées, jamais recréées : leurs photos restent chargées (pas d'écran sombre).
  // Un clic pendant l'animation est gardé et enchaîné aussitôt après.
  const TURN_MS = 560;
  const queue = []; // tours de page demandés pendant l'animation, joués à la suite
  const still = html => html.replace(/ just-stuck/g, ''); // les autocollants ne se recollent pas pendant l'animation
  const el = html => {
    const tpl = document.createElement('template');
    tpl.innerHTML = still(html).trim();
    return tpl.content.firstElementChild;
  };

  async function turn(dir) {
    const size = spreadSize();
    const target = first + dir * size;
    if (busy) { if (queue.length < 4) queue.push(dir); return; }
    if (target < 0 || target >= pages) { if (queue.length) turn(queue.shift()); return; }
    busy = true;
    const book = main.querySelector('#book');
    const [a, b] = book.children; // pages affichées : gauche et droite (ou la seule page sur téléphone)
    const leaf = document.createElement('div');
    leaf.className = `leaf leaf-${size === 2 ? (dir > 0 ? 'right' : 'left') : 'single'} ${dir > 0 ? 'go-next' : 'go-prev'}${size === 1 && dir < 0 ? ' from-back' : ''}`;
    const front = document.createElement('div');
    front.className = 'leaf-face front';
    const back = document.createElement('div');
    back.className = 'leaf-face back';
    leaf.append(front, back);
    let finish; // ce qu'il reste à mettre en place une fois la feuille retombée
    if (size === 2 && dir > 0) {
      // la feuille de droite part vers la gauche : dessous, la nouvelle page de droite ; au verso, la nouvelle de gauche
      const newLeft = el(page(target, 'left'));
      b.replaceWith(el(page(target + 1, 'right')));
      front.append(b);
      back.append(newLeft);
      finish = () => a.replaceWith(newLeft);
    } else if (size === 2) {
      // page précédente : la feuille de gauche part vers la droite
      const newRight = el(page(target + 1, 'right'));
      a.replaceWith(el(page(target, 'left')));
      front.append(a);
      back.append(newRight);
      finish = () => b.replaceWith(newRight);
    } else if (dir > 0) {
      a.replaceWith(el(page(target, 'single')));
      front.append(a);
      back.append(el('<div class="album-page single leaf-back"></div>'));
      finish = () => {};
    } else {
      const next = el(page(target, 'single'));
      front.append(next);
      back.append(el('<div class="album-page single leaf-back"></div>'));
      finish = () => a.replaceWith(next);
    }
    book.append(leaf);
    sfx.page();
    leaf.getBoundingClientRect(); // position de départ posée avant de lancer la rotation
    leaf.classList.add('turning');
    first = target;
    paintNav();
    await wait(TURN_MS);
    finish();
    leaf.remove();
    busy = false;
    if (queue.length) turn(queue.shift());
  }

  main.addEventListener('click', e => {
    if (e.target.closest('#next')) turn(1);
    if (e.target.closest('#prev')) turn(-1);
  });
  // Glisser pour tourner la page (téléphone)
  let downX = null;
  main.addEventListener('pointerdown', e => { if (e.target.closest('#book')) downX = e.clientX; });
  main.addEventListener('pointerup', e => {
    if (downX === null) return;
    const dx = e.clientX - downX;
    downX = null;
    if (Math.abs(dx) > 60) turn(dx < 0 ? 1 : -1);
  });
  const onKey = e => {
    if (e.key === 'ArrowRight') turn(1);
    if (e.key === 'ArrowLeft') turn(-1);
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => render();
  window.addEventListener('resize', onResize);
  render();
  if (fresh.size) {
    sfx.whoosh();
    // Une fois collés, ils ne sont plus « nouveaux » (l'animation ne se rejoue pas)
    setTimeout(() => { clearNewStickers([...fresh]); fresh.clear(); }, 1500);
  }
  return () => { document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onResize); };
}
