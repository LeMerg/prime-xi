import { t, fmt, money } from '../i18n.js';
import { state, api, cardHTML, esc, toast, clock, cardName, avatarHTML, ago, who, refreshFriends, confirmBox } from '../core.js';
import { sfx } from '../sfx.js';
import { openChatWith } from '../chat.js';
import { playMatch } from './matches.js';
import { challenge } from '../live.js';
import { rankBadge } from '../match.js';

const MAX = 8;
const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

// Profil public d'un joueur : vitrine, statistiques, ventes et enchères en cours
export async function playerPage(main, [rawName]) {
  const name = decodeURIComponent(rawName);
  let p;
  let editing = false;
  let picked = [];
  let q = '';
  let tick;
  let styling = null; // panneau de personnalisation ouvert : { titles, title, banner, accent, motto }

  async function load() {
    p = await api(`/players/${encodeURIComponent(name)}`);
    picked = [...p.showcase];
  }

  function slots(ids) {
    return Array.from({ length: MAX }, (_, i) => {
      const c = ids[i] && state.cards[ids[i]];
      return c ? `<div class="show-slot" data-slot="${i}">${cardHTML(c, { size: 330, href: editing ? false : undefined })}
        ${editing ? `<button class="slot-x" data-remove="${c.id}" aria-label="×">×</button>` : ''}</div>`
        : `<div class="show-slot empty"><span>${i + 1}</span></div>`;
    }).join('');
  }

  function render() {
    const me = state.user.name === p.name;
    const total = state.total;
    const pct = p.uniq ? ((p.uniq / total) * 100).toFixed(1) : '0';
    const st = styling || { ...p.style, title: p.title };
    main.innerHTML = `<section class="profile-hero banner-${esc(st.banner)}" style="--pa:var(--acc-${esc(st.accent)})">
        <div class="profile-id">${avatarHTML(p.name, p.avatar, 'av av-xl')}
          <div><span class="title-chip">${t(`title.${st.title}`)}</span>${p.league !== null && p.league !== undefined ? ` ${rankBadge(p.league)}` : ''}
            <h1 class="h-display">${esc(p.name)}</h1>
            ${st.motto ? `<p class="motto">« ${esc(st.motto)} »</p>` : ''}</div>
        </div>
        <div class="profile-rank">${p.rank ? `<b>#${fmt(p.rank)}</b><small>${t('player.rank')}</small>` : ''}</div>
        <div class="row-actions profile-actions">
          ${me ? `<button class="btn ${editing ? 'primary' : ''}" id="edit">${editing ? t('player.save') : `✏️ ${t('player.edit')}`}</button>
              ${editing ? `<button class="btn ghost" id="cancel">${t('cancel')}</button>` : ''}
              <button class="btn ${styling ? 'on' : ''}" id="style-btn">🎨 ${t('style.title')}</button>`
            : `${friendBtn()}<button class="btn" id="dm-btn" type="button">✉ ${t('player.message')}</button>
               <button class="btn" id="vs-btn" type="button">⚽ ${t('match.challenge')}</button>
               <button class="btn" id="live-btn" type="button">📡 ${t('live.challenge')}</button>
               <a class="btn" href="#/echanges/nouveau/${encodeURIComponent(p.name)}">⇄ ${t('player.trade')}</a>`}
        </div>
      </section>
      ${styling ? stylePanel() : ''}

      <section class="pstats">
        ${[[`${pct} %`, t('col.completion')], [fmt(p.uniq), t('col.unique')], [fmt(p.top), t('rank.top'), 'var(--r5)'],
          [`${fmt(p.albums)}/${fmt(p.albumsTotal)}`, t('mis.albumsDone')], [fmt(p.opened), t('player.opened')], [fmt(p.friends.length), t('friends.list')]]
          .map(([v, l, c]) => `<div class="pstat"><b${c ? ` style="color:${c}"` : ''}>${v}</b><small>${l}</small></div>`).join('')}
      </section>

      <section class="section panel rarity-panel">
        <div class="rarity-bar">${p.byRarity.map((n, r) => (n ? `<i style="flex:${n};background:var(--r${r})" title="${t(`rarity.${r}`)} : ${n}"></i>` : '')).join('')}</div>
        <div class="rarity-legend">${p.byRarity.map((n, r) => (r === 6 && !n ? '' : `<span style="--rc:var(--r${r})"><i></i>${t(`rarity.${r}`)} <b>${fmt(n)}</b></span>`)).join('')}</div>
      </section>

      ${me || p.showcase.length ? `<section class="section">
        <div class="section-head"><h2 class="h-display">${t('player.showcase')}</h2></div>
        <div class="showcase">${slots(editing ? picked : p.showcase)}</div>
      </section>` : ''}

      ${editing ? `<section class="section">
        <input class="input" style="width:100%;margin-bottom:12px" id="pq" type="search" placeholder="${t('col.search')}" value="${esc(q)}">
        <div class="grid small" id="pick">${pickGrid()}</div></section>` : ''}

      ${p.auctions.length ? `<section class="section"><div class="section-head"><h2 class="h-display">${t('auction.title')}</h2>
          <span class="live"><i></i>${t('auction.live')}</span></div>
        <div class="auction-grid">${p.auctions.map(a => `<a class="auction-tile" href="#/enchere/${a.id}">
          ${cardHTML(state.cards[a.cardId], { href: false, size: 250 })}
          <div class="auction-meta"><b>${esc(cardName(state.cards[a.cardId]))}</b><span class="price">${money(a.price)}</span>
          <span class="badge timer" data-ends="${Date.now() + a.endsIn}">${clock(a.endsIn)}</span></div></a>`).join('')}</div></section>` : ''}

      ${p.best.length || p.pulls.length ? `<div class="profile-cols">
        ${p.best.length ? `<section class="section"><h2 class="h-display">${t('player.best')}</h2>
          <div class="grid small best-grid">${p.best.map(id => state.cards[id] ? cardHTML(state.cards[id], { size: 250 }) : '').join('')}</div></section>` : ''}
        ${p.pulls.length ? `<section class="section"><h2 class="h-display">${t('player.pulls')}</h2>
          <div class="pull-list">${p.pulls.map(x => {
            const c = state.cards[x.card_id];
            return c ? `<a class="pull-row" href="#/carte/${c.id}" style="--rc:var(--r${c.rarity})"><span class="pr-dot"></span>
              <b>${esc(cardName(c))}</b><small>${t(`rarity.${c.rarity}`)} · ${ago(x.at)}</small></a>` : '';
          }).join('')}</div></section>` : ''}
      </div>` : ''}

      ${p.friends.length ? `<section class="section"><h2 class="h-display">${t('friends.list')} <span class="muted">${p.friends.length}</span></h2>
        <div class="friend-strip">${p.friends.map(f => `<a href="#/joueur/${encodeURIComponent(f.name)}" title="${esc(f.name)}">${avatarHTML(f.name, f.avatar, 'av av-rank')}<span>${esc(f.name)}</span></a>`).join('')}</div></section>` : ''}

      ${p.listings.length ? `<section class="section"><h2 class="h-display">${t('player.selling')}</h2>
        <div class="auction-grid">${p.listings.map(l => `<a class="auction-tile" href="#/carte/${l.card_id}">
          ${cardHTML(state.cards[l.card_id], { href: false, size: 250 })}
          <div class="auction-meta"><b>${esc(cardName(state.cards[l.card_id]))}</b><span class="price">${money(l.price)}</span></div></a>`).join('')}</div>
      </section>` : ''}`;
  }

  function friendBtn() {
    const n = encodeURIComponent(p.name);
    if (p.friendship === 'friends') return `<button class="btn ok-btn" data-friend="remove" data-n="${n}">✔ ${t('friends.isFriend')}</button>`;
    if (p.friendship === 'outgoing') return `<button class="btn ghost" data-friend="decline" data-n="${n}">⏳ ${t('friends.pending')}</button>`;
    if (p.friendship === 'incoming') return `<button class="btn primary" data-friend="accept" data-n="${n}">✔ ${t('friends.accept')}</button>`;
    return `<button class="btn primary" data-friend="add" data-n="${n}">＋ ${t('friends.add')}</button>`;
  }

  // Titre, bannière, couleur et devise : seulement ce qui est débloqué
  function stylePanel() {
    const cfg = state.config;
    const unlocked = new Set(styling.titles.filter(x => x.unlocked).map(x => x.key));
    const cond = key => {
      const d = cfg.titles.find(x => x.key === key);
      return d?.stat ? t(`tcond.${d.stat}`, { n: fmt(d.n) }) : '';
    };
    return `<section class="section panel style-panel">
      <div class="kicker">${t('style.titleLbl')}</div>
      <div class="title-pick">${cfg.titles.map(({ key }) => (unlocked.has(key)
        ? `<button class="title-opt ${styling.title === key ? 'on' : ''}" data-title="${key}">${t(`title.${key}`)}</button>`
        : `<span class="title-opt locked">🔒 ${t(`title.${key}`)} <em>${cond(key)}</em></span>`)).join('')}</div>
      <div class="kicker">${t('style.banner')}</div>
      <div class="swatches">${Object.entries(cfg.banners).map(([b, need]) => {
        const ok = !need || unlocked.has(need);
        return `<button class="swatch banner-${b} ${styling.banner === b ? 'on' : ''}" ${ok ? `data-banner="${b}"` : 'disabled'}
          title="${t(`banner.${b}`)}${ok ? '' : ` · 🔒 ${t(`title.${need}`)}`}"><span>${ok ? t(`banner.${b}`) : `🔒 ${t(`title.${need}`)}`}</span></button>`;
      }).join('')}</div>
      <div class="kicker">${t('style.accent')}</div>
      <div class="swatches accents">${cfg.accents.map(a => `<button class="dot ${styling.accent === a ? 'on' : ''}" data-accent="${a}"
        style="--pa:var(--acc-${a})" aria-label="${a}"></button>`).join('')}</div>
      <div class="kicker">${t('style.motto')}</div>
      <input class="input" id="motto" maxlength="60" value="${esc(styling.motto)}" placeholder="${t('style.mottoPh')}" style="width:100%">
      <div class="row-actions" style="margin-top:14px">
        <button class="btn primary" id="style-save">${t('style.save')}</button>
        <button class="btn ghost" id="style-cancel">${t('cancel')}</button>
      </div>
    </section>`;
  }

  function pickGrid() {
    const list = p.cards.map(([id, qty]) => ({ c: state.cards[id], qty }))
      .filter(x => x.c && (!q || norm(cardName(x.c)).includes(norm(q))))
      .sort((a, b) => b.c.rarity - a.c.rarity || a.c.id - b.c.id).slice(0, 200);
    return list.map(x => cardHTML(x.c, { href: false, size: 250, selected: picked.includes(x.c.id) })).join('')
      ;
  }

  main.addEventListener('click', async e => {
    if (e.target.closest('#dm-btn')) { openChatWith(p.name); return; }
    if (e.target.closest('#vs-btn')) { playMatch(p.name); return; }
    if (e.target.closest('#live-btn')) { challenge(p.name); return; }
    const fb = e.target.closest('[data-friend]');
    if (fb) {
      const action = fb.dataset.friend;
      if (action === 'remove' && !(await confirmBox(t('friends.removeConfirm', { name: esc(p.name) }), { ok: t('friends.remove'), danger: true }))) return;
      fb.disabled = true;
      try {
        await api(`/friends/${fb.dataset.n}/${action}`, { method: 'POST' });
        sfx[action === 'remove' || action === 'decline' ? 'click' : 'coin']();
        await load();
        render();
        refreshFriends();
      } catch (err) { toast(err.message, true); fb.disabled = false; }
      return;
    }
    if (e.target.closest('#style-btn')) {
      if (styling) { styling = null; render(); return; }
      const { titles } = await api('/missions');
      styling = { titles, title: p.title, ...p.style };
      sfx.click();
      render();
      return;
    }
    if (styling) {
      const pick = e.target.closest('[data-title],[data-banner],[data-accent]');
      if (pick) {
        if (pick.dataset.title) styling.title = pick.dataset.title;
        if (pick.dataset.banner) styling.banner = pick.dataset.banner;
        if (pick.dataset.accent) styling.accent = pick.dataset.accent;
        styling.motto = main.querySelector('#motto')?.value ?? styling.motto;
        sfx.click();
        render();
        return;
      }
      if (e.target.closest('#style-cancel')) { styling = null; render(); return; }
      if (e.target.closest('#style-save')) {
        try {
          const { title, banner, accent } = styling;
          await api('/me/profile', { method: 'PATCH', body: { title, banner, accent, motto: main.querySelector('#motto').value } });
          sfx.coin();
          toast(t('style.saved'));
          styling = null;
          await load();
          render();
        } catch (err) { toast(err.message, true); }
        return;
      }
    }
    if (e.target.closest('#edit')) {
      if (!editing) { editing = true; render(); return; }
      try {
        await api('/me/showcase', { method: 'PUT', body: { cards: picked } });
        toast(t('player.saved'));
        sfx.coin();
        editing = false;
        await load();
        render();
      } catch (err) { toast(err.message, true); }
      return;
    }
    if (e.target.closest('#cancel')) {
      editing = false; picked = [...p.showcase]; render();
      return;
    }
    const rm = e.target.closest('[data-remove]');
    if (rm) { picked = picked.filter(id => id !== Number(rm.dataset.remove)); render(); return; }
    const card = e.target.closest('#pick .card');
    if (card) {
      const id = Number(card.dataset.id);
      if (picked.includes(id)) picked = picked.filter(x => x !== id);
      else if (picked.length < MAX) picked.push(id);
      else { toast(t('player.full', { n: MAX }), true); return; }
      sfx.click();
      main.querySelector('.showcase').innerHTML = slots(picked);
      card.classList.toggle('selected', picked.includes(id));
    }
  });
  main.addEventListener('input', e => {
    if (e.target.id === 'pq') { q = e.target.value; main.querySelector('#pick').innerHTML = pickGrid(); }
  });

  await load();
  render();
  tick = setInterval(() => {
    main.querySelectorAll('.timer[data-ends]').forEach(el => {
      const left = Number(el.dataset.ends) - Date.now();
      el.textContent = left > 0 ? clock(left) : t('auction.ended');
    });
  }, 1000);
  return () => clearInterval(tick);
}

export const profileLink = name => `#/joueur/${encodeURIComponent(name)}`;
