import { t, money } from '../i18n.js';
import { state, api, cardHTML, esc, toast, revealSecrets, cardName, nextPackIn, clock, addNewStickers, refreshMissions, photoUrl } from '../core.js';
import { PACK_ORDER, packHTML, packCost, packName, packChoices, packCoins } from '../packs.js';
import { sfx } from '../sfx.js';
import { burst, shake, flash, goldRain } from '../fx.js';

const wait = ms => new Promise(r => setTimeout(r, ms));

// Bord dentelé de la déchirure, un peu différent à chaque ouverture (autour de la ligne pointillée, à 15 %)
function jaggedEdge() {
  const pts = [];
  for (let k = 0; k <= 16; k++) pts.push(`${(k * 100) / 16}% ${(k % 2 ? 16.5 : 13.5) + (Math.random() * 1.6 - 0.8)}%`);
  return {
    top: `polygon(0% 0%, 100% 0%, ${[...pts].reverse().join(', ')})`,
    bottom: `polygon(${pts.join(', ')}, 100% 100%, 0% 100%)`,
  };
}

// Effets à la révélation d'une carte
function revealFx(card, el) {
  const r = card.rarity;
  sfx.reveal(r);
  if (r >= 3) { flash(r); burst(r, el); }
  if (r === 5) shake(1);
  if (r === 6) { shake(1.8); goldRain(3500); }
}

export async function openPage(main, [packId], params) {
  if (!PACK_ORDER.includes(packId)) { location.hash = '#/'; return; }
  // Plus grand lot proposé (1, 3, 5 ou 10) qui ne dépasse pas ce qui est demandé
  const fit = want => packChoices(packId).filter(n => n <= want).pop() || 1;
  let count = fit(Number(params.get('n')) || 1);
  let busy = false;
  const offs = [];
  const off = () => { while (offs.length) offs.pop()(); };
  const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); };

  // ---------- 1. le sachet, avec sa languette à tirer ----------
  function showPack() {
    off();
    const choices = packChoices(packId);
    count = fit(count);
    const ok = choices.includes(count);
    const reason = packId === 'daily' ? t('pack.dailyDone') : packId === 'free' ? t('err.no_stock') : t('err.no_coins');
    main.innerHTML = `<div class="opener">
      <div class="kicker">${esc(packName(packId))}</div>
      <div class="pack-stage${ok ? ' can-pull' : ''}">
        ${count > 1 ? Array.from({ length: Math.min(count, 4) - 1 }, (_, i) =>
          packHTML(packId, { size: 'big', extra: `behind behind-${i + 1}` })).join('') : ''}
        ${packHTML(packId, { size: 'big', extra: 'front' })}
        ${ok ? `<div class="pull-track"><button class="pull-tab" type="button" aria-label="${t('open.pull')}"><span>➜</span></button></div>` : ''}
        ${count > 1 ? `<span class="pack-count">×${count}</span>` : ''}
      </div>
      <p class="muted pull-hint">${ok ? '' : reason}</p>
      ${choices.length > 1 ? `<div class="count-picker" role="group" aria-label="${t('open.count')}">
        ${choices.map(n => `<button class="chip ${n === count ? 'on' : ''}" data-n="${n}">×${n}</button>`).join('')}
      </div>` : ''}
      <button class="btn ${ok ? 'primary' : ''} big-btn" id="go" ${ok ? '' : 'disabled'}>${t('pack.open')}${count > 1 ? ` ×${count}` : ''}
        <span class="sub">${packId === 'free' && count <= state.user.stock ? t('open.stockLeft', { n: state.user.stock }) : packCost(packId, count)}</span></button>
      ${packId === 'free' && nextPackIn() !== null ? `<p class="muted">${t('pack.nextIn')} <b class="countdown" data-countdown>${clock(nextPackIn())}</b></p>` : ''}
      <a class="muted" href="#/">${t('open.change')}</a>
    </div>`;
    main.querySelector('#go').addEventListener('click', () => ok && open());
    main.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => {
      if (busy) return;
      count = Number(b.dataset.n);
      sfx.click();
      showPack();
    }));
    if (ok) bindPull();
  }

  // Glisser la languette le long des pointillés : le sachet se déchire au fur et à mesure
  function bindPull() {
    const stage = main.querySelector('.pack-stage');
    const track = main.querySelector('.pull-track');
    const tab = main.querySelector('.pull-tab');
    let startX = 0;
    let dragging = false;
    let lastStep = 0;
    const set = p => stage.style.setProperty('--cut', p.toFixed(3));
    tab.addEventListener('pointerdown', e => {
      dragging = true;
      startX = e.clientX;
      tab.setPointerCapture(e.pointerId);
      stage.classList.add('pulling');
      sfx.click();
    });
    tab.addEventListener('pointermove', e => {
      if (!dragging) return;
      const width = track.clientWidth - tab.clientWidth;
      const p = Math.max(0, Math.min(1, (e.clientX - startX) / width));
      set(p);
      const step = Math.floor(p * 8);
      if (step > lastStep) { sfx.rip(); lastStep = step; }
      if (p >= 0.85) { dragging = false; set(1); open(); }
    });
    const release = () => {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove('pulling');
      lastStep = 0;
      set(0); // pas assez tiré : la languette revient
    };
    tab.addEventListener('pointerup', release);
    tab.addEventListener('pointercancel', release);
    // Au clavier : Entrée sur la languette ouvre directement
    tab.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  }

  // ---------- 2. ouverture ----------
  async function open() {
    if (busy) return;
    busy = true;
    main.querySelector('.opener').classList.add('opening');
    const stage = main.querySelector('.pack-stage');
    stage.classList.remove('can-pull', 'pulling');
    stage.style.setProperty('--cut', '1');
    main.querySelector('.pull-hint').textContent = '';
    const req = api('/open', { method: 'POST', body: { pack: packId, count } })
      .then(async r => { await revealSecrets(); return r; });
    // Mise au point : la salle s'assombrit, les sachets se rassemblent en un seul qui se met à trembler
    const veil = document.createElement('div');
    veil.className = 'ob-veil';
    main.querySelector('.opener').appendChild(veil);
    offs.push(() => veil.remove());
    stage.classList.add('focus', 'rumble');
    sfx.shake();
    let res;
    try {
      res = await req;
    } catch (e) {
      busy = false;
      veil.remove();
      sfx.error();
      toast(e.message, true);
      showPack();
      return;
    }
    // Toujours de la moins rare à la plus rare
    const cards = res.packs.flat().map(c => ({ ...c, card: state.cards[c.id] }))
      .sort((a, b) => a.card.rarity - b.card.rarity);
    const best = cards[cards.length - 1].card.rarity;
    refreshMissions();
    // Le sachet s'illumine de la couleur de la meilleure carte (à partir de Rare) : plus c'est rare, plus ça dure
    if (best >= 2) {
      stage.classList.add('aura', `aura-r${best}`);
      veil.classList.add(`aura-r${best}`);
      if (best >= 5) sfx.shake();
      await wait([0, 0, 350, 550, 800, 1000, 1300][best]);
    }
    // Les nouveaux joueurs vont directement dans l'album (collés à la prochaine ouverture de l'album)
    addNewStickers(cards.filter(c => c.isNew && c.card.club).map(c => c.id));
    // La ligne pointillée s'allume de gauche à droite : le sachet commence à se déchirer
    const front = stage.querySelector('.front');
    const body = front.querySelector('.b-body');
    const rip = jaggedEdge();
    stage.style.setProperty('--rip-top', rip.top);
    stage.style.setProperty('--rip-bottom', rip.bottom);
    const seam = document.createElement('div');
    seam.className = 'ob-seam';
    front.appendChild(seam);
    stage.classList.add('charge');
    for (let k = 0; k < 7; k++) sfx.rip(k * 0.075);
    await wait(560);
    // Le haut du sachet s'arrache le long d'un bord dentelé, la lumière jaillit de l'ouverture
    const cap = body.cloneNode(true);
    cap.classList.add('ob-cap');
    front.appendChild(cap);
    const emerge = document.createElement('div');
    emerge.className = `emerge${best >= 2 ? ` glow-r${best}` : ''}`;
    emerge.innerHTML = Array.from({ length: 5 }, (_, i) => `<i style="--i:${i}"><span>XI</span></i>`).join('');
    stage.appendChild(emerge);
    stage.classList.remove('rumble');
    stage.classList.add('torn', 'ripped');
    sfx.tear();
    if (best >= 3) flash(best);
    burst(Math.max(3, best), seam, best >= 4 ? 50 : 26);
    await wait(380);
    // Les cartes sortent par le haut, en éventail
    stage.classList.add('rising');
    for (let i = 0; i < 5; i++) sfx.whoosh(i * 0.08);
    await wait(950);
    // Le sachet vide tombe, les cartes se rangent en pile
    cap.remove();
    seam.remove();
    stage.classList.add('drop');
    await wait(420);
    stage.classList.add('gather');
    veil.classList.add('out');
    await wait(460);
    // Position de la pile : la pile de l'écran suivant part exactement de là
    const from = emerge.lastElementChild.getBoundingClientRect();
    veil.remove();
    reveal(cards, from);
  }

  // ---------- 3. la pile de cartes : retourner, puis glisser pour la suivante ----------
  function reveal(list, from) {
    off();
    let i = 0;
    let flipped = false;
    let locked = false; // une animation est en cours : les clics en plus sont mis en attente
    let pending = 0;    // clics reçus pendant une animation : rejoués aussitôt, en accéléré
    let ended = false;
    const n = list.length;
    // Toutes les photos du tirage se chargent dès maintenant : aucune carte vide au moment de la retourner
    const preload = list.map(({ card }) => {
      if (!card.img) return null;
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = photoUrl(card.img, 500, card.h);
      return img;
    });
    const thumbs = n <= 25;
    main.innerHTML = `<div class="opener reveal">
      <div class="reveal-top">
        <span class="counter"><b id="k">1</b>/${n}</span>
        <div class="row-actions">
          <button class="btn small skip-to" id="skip" hidden></button>
          <button class="btn small" id="all">${t('open.revealAll')}</button>
        </div>
      </div>
      <div class="reveal-wrap">
        <div class="rays"></div>
        <div class="reveal-stage" role="button" tabindex="0" aria-live="polite">
          <div class="card-back stack"><span>XI</span></div>
          <div class="flip"><div class="card-back front-back"><span>XI</span></div><div class="slot"></div></div>
        </div>
      </div>
      <div class="reveal-name"></div>
      ${thumbs ? `<div class="thumbs">${list.map(() => '<i></i>').join('')}</div>`
        : `<div class="progress"><i style="width:0%"></i></div>`}
    </div>`;
    const wrap = main.querySelector('.reveal-wrap');
    const stage = main.querySelector('.reveal-stage');
    const flip = main.querySelector('.flip');
    const back = main.querySelector('.front-back');
    const name = main.querySelector('.reveal-name');
    const marks = thumbs ? [...main.querySelectorAll('.thumbs i')] : null;

    // faceUp : en avance rapide, la carte suivante arrive déjà retournée (on voit le joueur, pas le dos)
    function load(first, faceUp = false) {
      const { card, isNew } = list[i];
      flip.classList.remove('flipped', 'fly-left', 'fly-right', 'instant');
      if (!first && !faceUp) flip.classList.add('enter');
      wrap.className = 'reveal-wrap';
      flipped = false;
      main.querySelector('.slot').innerHTML = cardHTML(card, { href: false, isNew, size: 500, eager: true });
      back.className = `card-back front-back${card.rarity >= 3 ? ` hint hint-r${card.rarity}` : ''}`;
      name.innerHTML = '';
      main.querySelector('.stack').style.display = i < n - 1 ? '' : 'none';
      main.querySelector('#k').textContent = i + 1;
      paintSkip();
      if (faceUp) flip.classList.add('instant', 'flipped');
      else requestAnimationFrame(() => flip.classList.remove('enter'));
    }

    // Bouton « aller jusqu'à » : palier par palier (Épique, puis Légendaire, Historique, GOAT).
    // Les cartes sont triées de la moins rare à la plus rare : la cible est la plus petite rareté
    // Épique+ encore à venir qui dépasse la carte affichée.
    function skipTarget() {
      const cur = list[i].card.rarity;
      for (let k = i + 1; k < n; k++) {
        const r = list[k].card.rarity;
        if (r >= 3 && r > cur) return k;
      }
      return -1;
    }
    function paintSkip() {
      const btn = main.querySelector('#skip');
      const k = skipTarget();
      btn.hidden = k < 0;
      if (k < 0) return;
      const r = list[k].card.rarity;
      btn.style.setProperty('--rc', `var(--r${r})`);
      btn.innerHTML = `⏭ ${t('open.skipTo', { r: t(`rarity.${r}`) })}`;
    }

    function mark(k) {
      const r = list[k].card.rarity;
      if (marks) { marks[k].classList.add('done'); marks[k].style.setProperty('--dc', `var(--r${r})`); }
      else main.querySelector('.progress i').style.width = `${((k + 1) / n) * 100}%`;
    }

    async function doFlip(quick, instant = false) {
      const { card } = list[i];
      // Une Épique ou mieux arrête l'avance rapide : on la voit tranquillement
      if (card.rarity >= 3) { pending = 0; quick = false; instant = false; }
      flip.classList.toggle('quick', !!quick);
      if (!instant) flip.classList.remove('instant');
      if (card.rarity >= 5 && !quick) {
        wrap.classList.add(card.rarity === 6 ? 'charge-goat' : 'charge');
        if (card.rarity === 6) { sfx.reveal(6); await wait(950); } else { sfx.shake(); await wait(450); }
        // (la secousse remplace la rotation de la carte : on l'arrête avant de retourner)
        wrap.classList.remove('charge', 'charge-goat');
        if (ended) return;
      }
      flip.classList.add('flipped');
      flipped = true;
      wrap.classList.add(`lit-r${card.rarity}`);
      mark(i);
      name.innerHTML = `<div class="rar" style="color:var(--r${card.rarity})">${t(`rarity.${card.rarity}`)}</div>
        <h2 class="${card.rarity >= 5 ? 'big-name' : ''}">${esc(cardName(card))}</h2>`;
      sfx.flip();
      if (quick && card.rarity < 4) sfx.reveal(card.rarity);
      else if (card.rarity === 6) { flash(6); burst(6, flip); shake(1.8); goldRain(3500); } else revealFx(card, flip);
      await wait(instant ? 40 : quick ? 60 : 220); // la carte finit de se retourner avant qu'on puisse passer à la suivante
    }

    async function next(dir = 'left', quick = false) {
      flip.classList.toggle('quick', !!quick);
      flip.classList.add(dir === 'right' ? 'fly-right' : 'fly-left');
      sfx.whoosh();
      await wait(quick ? 150 : 260);
      if (ended) return;
      i += 1;
      if (i >= n) finish();
      else if (quick && list[i].card.rarity < 3) { load(false, true); await doFlip(true, true); } // un clic = une carte
      else { load(); await wait(120); }
    }

    async function step(dir, quick) {
      if (ended) return;
      if (locked) { pending = Math.min(pending + 1, 6); return; } // on peut « spammer » : chaque clic compte
      locked = true;
      try {
        if (!flipped) await doFlip(quick);
        else await next(dir, quick);
      } finally { locked = false; }
      if (pending > 0 && !ended) { pending -= 1; step(dir, true); }
    }

    function finish() {
      if (ended) return;
      ended = true;
      summary(list);
    }

    // Toucher / glisser
    let downX = null;
    stage.addEventListener('pointerdown', e => {
      downX = e.clientX;
      stage.setPointerCapture(e.pointerId); // le relâchement arrive ici même si le doigt sort de la carte
    });
    stage.addEventListener('pointerup', e => {
      const dx = downX === null ? 0 : e.clientX - downX;
      downX = null;
      if (Math.abs(dx) > 50 && flipped) step(dx > 0 ? 'right' : 'left');
      else step();
    });
    // Clavier : Espace = suivante, maintenir = avance rapide
    let lastKey = 0;
    listen(document, 'keydown', e => {
      if (![' ', 'Enter', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const now = Date.now();
      if (e.repeat && now - lastKey < 110) return;
      lastKey = now;
      step('left', e.repeat);
    });
    main.querySelector('#all').addEventListener('click', e => { e.stopPropagation(); finish(); });
    main.querySelector('#skip')?.addEventListener('click', e => {
      e.stopPropagation();
      if (locked || ended) return;
      // Retourne en silence jusqu'au prochain palier de rareté, qu'on laisse retourner soi-même
      const k = skipTarget();
      if (k < 0) return;
      for (let j = i; j < k; j++) mark(j);
      i = k;
      load();
    });
    load(!!from);
    // La pile qui sort du sachet glisse jusqu'à sa place : aucun saut entre les deux écrans
    if (from && from.width) {
      const to = stage.getBoundingClientRect();
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      const s = from.width / to.width;
      stage.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'none' }],
        { duration: 520, easing: 'cubic-bezier(.2, .85, .25, 1)' });
      main.querySelectorAll('.reveal-top, .reveal-name, .thumbs, .progress, .rays').forEach(el =>
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 240, easing: 'ease-out', fill: 'backwards' }));
    }
  }

  // ---------- 4. récapitulatif ----------
  function summaryBlock(list) {
    const fresh = list.filter(x => x.isNew).length;
    const counts = [0, 0, 0, 0, 0, 0, 0];
    list.forEach(x => { counts[x.card.rarity] += 1; });
    const best = list[list.length - 1];
    const again = fit(count);
    const canAgain = packChoices(packId).includes(again);
    return `<div class="summary-bar">
      <p class="muted">${t('open.summary', { n: list.length, k: fresh })} · ${t('open.best')} :
        <b style="color:var(--r${best.card.rarity})">${esc(cardName(best.card))}</b> (${t(`rarity.${best.card.rarity}`)})</p>
      <div class="rar-counts">${counts.map((c, r) => (c ? `<span style="--rc:var(--r${r})"><b>${c}</b> ${t(`rarity.${r}`)}</span>` : '')).reverse().join('')}</div>
      <div class="row-actions">
        ${canAgain ? `<button class="btn primary" id="again">${t('pack.openAnother')}${again > 1 ? ` ×${again}` : ''}${packCoins(packId, again) ? ` · ${money(packCoins(packId, again))}` : ''}</button>` : ''}
        <a class="btn" href="#/">${t('open.change')}</a>
        ${(() => {
          // Bouton vers l'album du meilleur nouveau joueur, ouvert à la bonne page
          const fresh = [...list].reverse().find(x => x.isNew && x.card.club);
          return fresh ? `<a class="btn" href="#/collection/club/${encodeURIComponent(fresh.card.club)}?carte=${fresh.card.id}">📒 ${t('open.toAlbum')}</a>`
            : `<a class="btn" href="#/collection">${t('open.toCollection')}</a>`;
        })()}
      </div>
    </div>`;
  }

  function summary(list) {
    off();
    busy = false;
    // Récapitulatif : la carte la plus rare en premier, les nouvelles avant les doublons à rareté égale
    const sorted = list.map((x, i) => ({ x, i }))
      .sort((a, b) => b.x.card.rarity - a.x.card.rarity || b.x.isNew - a.x.isNew || a.i - b.i).map(({ x }) => x);
    main.innerHTML = `<div class="opener summary">
      <div class="kicker">${esc(packName(packId))}${count > 1 ? ` ×${count}` : ''}</div>
      <h1 class="h-display">${t('open.summaryTitle')}</h1>
      <div class="grid${list.length > 5 ? ' many' : ''}">${sorted.map((x, k) => `<div class="deal" style="--k:${k}">${cardHTML(x.card, { isNew: x.isNew })}</div>`).join('')}</div>
      ${summaryBlock(list)}
    </div>`;
    main.querySelector('#again')?.addEventListener('click', () => {
      if (busy) return;
      count = fit(count);
      showPack();
      open();
    });
  }

  showPack();
  return off;
}
