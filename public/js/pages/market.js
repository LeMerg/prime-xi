import { t, fmt, money } from '../i18n.js';
import { state, api, cardHTML, esc, toast, cardName, clock, avatarHTML, who, confirmBox } from '../core.js';
import { sfx } from '../sfx.js';
import { burst } from '../fx.js';
import { openSellModal } from '../sell.js';

const TABS = [['acheter', '🛒', 'market.buy'], ['encheres', '🔨', 'market.auctions'], ['vendre', '💰', 'market.sell'], ['mes-annonces', '📋', 'market.mine']];

// Temps restant d'une annonce : « 42 min », « 11 h »
export function timeLeft(at) {
  const ms = at - Date.now();
  if (ms <= 0) return t('market.ended');
  const min = Math.ceil(ms / 60000);
  return min < 60 ? t('market.leftMin', { n: min }) : t('market.leftH', { n: Math.floor(min / 60) });
}

export async function marketPage(main, [tab = 'acheter']) {
  const f = { rarity: '', q: '', sort: tab === 'encheres' ? 'ending' : 'recent' };
  let timer;
  let tick;

  function head() {
    return `<div class="page-head market-head"><div class="kicker">💸 ${t('market.kicker')}</div><h1 class="h-display">${t('market.title')}</h1>
        <p class="muted">${t('market.sub')}</p></div>
      <div class="tabs market-tabs">${TABS.map(([k, icon, label]) => `<a class="tab ${tab === k ? 'on' : ''}" href="#/marche/${k}">${icon} ${t(label)}</a>`).join('')}</div>`;
  }

  // Filtres : la rareté en pastilles de couleur, la recherche et le tri
  function filters(sorts) {
    return `<div class="market-filters">
      <div class="rar-chips">${['', 6, 5, 4, 3, 2, 1, 0].map(r => `<button type="button" class="rchip ${String(r) === f.rarity ? 'on' : ''}"
        data-rar="${r}" style="--rc:${r === '' ? 'var(--accent)' : `var(--r${r})`}">${r === '' ? t('col.allRarities') : t(`rarity.${r}`)}</button>`).join('')}</div>
      <div class="filters">
        <input class="input grow" id="q" type="search" placeholder="🔎 ${t('col.search')}" value="${esc(f.q)}">
        <select class="input" id="sort">${sorts.map(([k, label]) => `<option value="${k}" ${f.sort === k ? 'selected' : ''}>${label}</option>`).join('')}</select>
      </div>
    </div>`;
  }

  // Une annonce : la carte en grand, le vendeur, le temps restant, le prix et l'action
  function tile(l, foot) {
    const c = state.cards[l.card_id];
    return `<div class="mkt-tile" style="--rc:var(--r${c.rarity})">
      <a class="mkt-card" href="#/carte/${c.id}">${cardHTML(c, { href: false, size: 330 })}</a>
      ${l.seller ? `<span class="mkt-seller">${avatarHTML(l.seller, l.seller_avatar, 'av av-xs')}${who(l.seller)}</span>` : ''}
      <div class="mkt-row"><span class="mkt-price">${money(l.price)}</span>
        ${l.expires_at && (!l.status || l.status === 'open') ? `<span class="mkt-time" data-exp="${l.expires_at}">⏳ ${timeLeft(l.expires_at)}</span>` : ''}</div>
      ${foot}
    </div>`;
  }
  const empty = (icon, key) => `<div class="mkt-empty"><span>${icon}</span><p>${t(key)}</p></div>`;

  // ---------- acheter (prix fixe) ----------
  async function buyView() {
    main.innerHTML = `${head()}${filters([['recent', t('market.sort.recent')], ['ending', t('market.sort.ending')], ['price', t('market.sort.price')], ['rarity', t('market.sort.rarity')]])}
      <div id="list" class="mkt-grid"><div class="loading" style="min-height:120px"><div class="ball"></div></div></div>`;
    await loadList();
  }
  async function loadList() {
    const p = new URLSearchParams({ sort: f.sort });
    if (f.rarity) p.set('rarity', f.rarity);
    if (f.q) p.set('q', f.q);
    const { listings } = await api(`/market?${p}`);
    const el = main.querySelector('#list');
    if (!el) return;
    el.innerHTML = listings.length ? listings.map(l => tile(l, l.seller === state.user.name
      ? `<button class="btn ghost mkt-btn" data-cancel="${l.id}">✕ ${t('market.cancel')}</button>`
      : `<button class="btn primary mkt-btn" data-buy="${l.id}" data-price="${l.price}" data-card="${l.card_id}" ${state.user.coins < l.price ? 'disabled' : ''}>${t('card.buy')}</button>`)).join('')
      : empty('🛒', 'market.empty');
  }

  // ---------- enchères en cours ----------
  async function auctionsView() {
    main.innerHTML = `${head()}
      ${filters([['ending', t('auction.endsIn')], ['price', t('market.sort.price')], ['rarity', t('market.sort.rarity')]])}
      <div id="list" class="auction-grid"><div class="loading" style="min-height:120px"><div class="ball"></div></div></div>`;
    await loadAuctions();
    tick = setInterval(() => {
      main.querySelectorAll('[data-ends]').forEach(el => {
        const left = Number(el.dataset.ends) - Date.now();
        el.textContent = left > 0 ? clock(left) : t('auction.ended');
        el.classList.toggle('hot', left > 0 && left < 60000);
      });
    }, 1000);
  }
  async function loadAuctions() {
    const p = new URLSearchParams({ sort: f.sort === 'ending' ? '' : f.sort });
    if (f.rarity) p.set('rarity', f.rarity);
    if (f.q) p.set('q', f.q);
    const { auctions } = await api(`/auctions?${p}`);
    const el = main.querySelector('#list');
    if (!el) return;
    el.innerHTML = auctions.length ? auctions.map(a => {
      const c = state.cards[a.cardId];
      return `<a class="auction-tile" href="#/enchere/${a.id}" style="--rc:var(--r${c.rarity})">
        ${cardHTML(c, { href: false, size: 330 })}
        <div class="auction-meta">
          <b>${esc(cardName(c))}</b>
          <span class="price">${money(a.price)}</span>
          <span class="muted">${a.bids ? t('auction.bids', { n: a.bids }) : t('auction.startAt')}</span>
          <span class="badge timer" data-ends="${Date.now() + a.endsIn}">${clock(a.endsIn)}</span>
        </div></a>`;
    }).join('') : empty('🔨', 'market.noAuctions');
  }

  // ---------- vendre : on choisit une carte, la fenêtre de vente s'ouvre ----------
  function sellView() {
    const mine = [...state.owned.entries()].map(([id, qty]) => ({ c: state.cards[id], qty }))
      .filter(x => x.c && x.qty > 0 && (!f.q || cardName(x.c).toLowerCase().includes(f.q.toLowerCase())))
      .sort((a, b) => (b.qty > 1) - (a.qty > 1) || b.c.rarity - a.c.rarity);
    main.innerHTML = `${head()}
      <div class="sell-intro panel"><span>💡</span><p>${t('market.sellHint')}</p></div>
      <div class="filters"><input class="input grow" id="sq" type="search" placeholder="🔎 ${t('col.search')}" value="${esc(f.q)}"></div>
      ${mine.length ? `<div class="grid sell-grid">${mine.slice(0, 120).map(x => `<button type="button" class="sell-pick" data-sell="${x.c.id}">
        ${cardHTML(x.c, { qty: x.qty, href: false })}${x.qty > 1 ? `<span class="dup-tag">${t('market.dup')}</span>` : ''}</button>`).join('')}</div>`
        : empty('🃏', 'market.noCards')}`;
  }

  // ---------- mes annonces ----------
  async function mineView() {
    main.innerHTML = `${head()}<div id="list" class="mkt-grid"><div class="loading" style="min-height:120px"><div class="ball"></div></div></div>`;
    const { listings } = await api('/market/mine');
    main.querySelector('#list').innerHTML = listings.length ? listings.map(l => tile(l, l.status === 'open'
      ? `<button class="btn ghost mkt-btn" data-cancel="${l.id}">✕ ${t('market.cancel')}</button>`
      : `<span class="mkt-status st-${l.status}">${l.status === 'sold' ? `✅ ${t('market.status.sold', { name: esc(l.buyer) })}`
        : l.status === 'expired' ? `⌛ ${t('market.status.expired')}` : `↩ ${t('market.status.cancelled')}`}</span>`)).join('')
      : empty('📋', 'market.noMine');
  }

  const view = { acheter: buyView, encheres: auctionsView, vendre: sellView, 'mes-annonces': mineView }[tab] || buyView;
  const reload = () => (tab === 'encheres' ? loadAuctions() : tab === 'mes-annonces' ? mineView() : loadList());

  main.addEventListener('click', async e => {
    const rc = e.target.closest('[data-rar]');
    if (rc) {
      f.rarity = rc.dataset.rar;
      main.querySelectorAll('[data-rar]').forEach(b => b.classList.toggle('on', b === rc));
      reload();
      return;
    }
    const pick = e.target.closest('[data-sell]');
    if (pick) { openSellModal(state.cards[Number(pick.dataset.sell)], () => sellView()); return; }
    const cancel = e.target.closest('[data-cancel]');
    if (cancel) {
      if (!(await confirmBox(t('market.confirmCancel'), { ok: t('market.cancel') }))) return;
      try {
        await api('/market/cancel', { method: 'POST', body: { listingId: Number(cancel.dataset.cancel) } });
        toast(t('market.cancelled'));
        sfx.click();
      } catch (err) { toast(err.message, true); }
      await reload();
      return;
    }
    const buy = e.target.closest('[data-buy]');
    if (!buy) return;
    try {
      const c = state.cards[Number(buy.dataset.card)];
      if (!(await confirmBox(t('market.confirmBuy', { card: esc(cardName(c)), n: fmt(Number(buy.dataset.price)) }), { ok: t('card.buy') }))) return;
      await api('/market/buy', { method: 'POST', body: { listingId: Number(buy.dataset.buy) } });
      toast(t('market.bought'));
      sfx.coin();
      burst(c.rarity, buy);
      await loadList();
    } catch (err) { toast(err.message, true); await loadList(); }
  });
  main.addEventListener('input', e => {
    if (e.target.id === 'q') { f.q = e.target.value; clearTimeout(timer); timer = setTimeout(reload, 250); }
    if (e.target.id === 'sq') {
      f.q = e.target.value; sellView();
      const el = main.querySelector('#sq'); el.focus(); el.setSelectionRange(f.q.length, f.q.length);
    }
  });
  main.addEventListener('change', e => {
    if (e.target.id === 'sort') { f.sort = e.target.value; reload(); }
  });
  // Temps restant des annonces, mis à jour toutes les 30 s
  const left = setInterval(() => {
    main.querySelectorAll('[data-exp]').forEach(el => { el.textContent = `⏳ ${timeLeft(Number(el.dataset.exp))}`; });
  }, 30000);
  await view();
  return () => { clearTimeout(timer); clearInterval(tick); clearInterval(left); };
}

// ---------- page d'une enchère, en direct ----------
export async function auctionPage(main, [idStr]) {
  const id = Number(idStr);
  let data = null;
  let wasLeader = false;
  let busy = false;

  function quickBids(a) {
    const m = a.minBid;
    return [...new Set([m, Math.ceil(m * 1.1), Math.ceil(m * 1.25)])];
  }

  function render() {
    const a = data.auction;
    const c = state.cards[a.cardId];
    const mine = a.seller === state.user.name;
    const leader = a.bidder === state.user.name;
    const over = a.status !== 'open' || a.endsIn <= 0;
    main.innerHTML = `<div class="detail auction-page">
      <div><div class="detail-card">${cardHTML(c, { href: `#/carte/${c.id}`, size: 500 })}</div></div>
      <div>
        <a class="muted" href="#/marche/encheres">← ${t('market.auctions')}</a>
        <h1 class="h-display" style="margin-top:8px">${esc(cardName(c))}</h1>
        <p class="muted" style="margin:6px 0 0"><span style="color:var(--r${c.rarity})">${t(`rarity.${c.rarity}`)}</span> · ${t('auction.by', { name: who(a.seller) })}
          ${over ? '' : `· <span class="live"><i></i>${t('auction.live')}</span>`}</p>

        <div class="auction-board panel">
          <div><small>${a.bids ? t('auction.current') : t('auction.startAt')}</small><b class="big-price" id="price">${money(a.price)}</b>
            ${a.bidder ? `<span class="muted who-line">${avatarHTML(a.bidder, a.bidderAvatar, 'av av-xs')}${who(a.bidder)}</span>` : ''}</div>
          <div><small>${over ? t('auction.ended') : t('auction.endsIn')}</small><b class="big-timer${a.endsIn < 60000 && !over ? ' hot' : ''}" id="left">${over ? '—' : clock(a.endsIn)}</b>
            <span class="muted">${t('auction.bids', { n: a.bids })}</span></div>
        </div>

        ${over ? `<div class="empty">${a.bidder ? t('auction.sold', { n: money(a.price) }) : t('auction.unsold')}</div>`
          : mine ? ''
            : leader ? `<div class="lead-banner">🏆 ${t('auction.youLead')}</div>`
              : `<form class="bid-form panel" id="bid-form">
                  <div class="quick">${quickBids(a).map(v => `<button type="button" class="chip" data-quick="${v}">${money(v)}</button>`).join('')}</div>
                  <div class="sell-form">
                    <input class="input" type="number" name="amount" min="${a.minBid}" step="1" value="${a.minBid}" required aria-label="${t('auction.bid')}">
                    <button class="btn primary big-btn" type="submit">🔨 ${t('auction.bid')}</button>
                  </div>
                  <p class="dim">${t('auction.min', { n: money(a.minBid) })}</p>
                </form>`}

        <section class="section"><h2 class="h-display">${t('auction.history')}</h2>
          <div class="row-list" style="margin-top:12px">${data.bids.length ? data.bids.map((b, i) => `<div class="row-item${i === 0 ? ' top-bid' : ''}">
            <span class="who-cell">${avatarHTML(b.name, b.avatar)}<b>${who(b.name)}</b></span><span class="grow"></span>
            <span class="price">${money(b.amount)}</span><span class="dim">${ago(b.at)}</span></div>`).join('')
            : ''}</div>
        </section>
      </div>
    </div>`;
  }

  async function load(first) {
    let d;
    try { d = await api(`/auctions/${id}`); } catch (e) { if (first) throw e; return; }
    const before = data?.auction;
    data = d;
    data.receivedAt = Date.now();
    const a = d.auction;
    const leader = a.bidder === state.user.name;
    if (!first) {
      if (wasLeader && !leader && a.status === 'open') { toast(t('auction.outbid'), true); sfx.error(); api('/me').catch(() => {}); }
      if (before && before.bids !== a.bids) sfx.coin();
      if (before?.status === 'open' && a.status !== 'open' && leader) {
        toast(t('auction.won'));
        sfx.reveal(4);
        burst(4, main.querySelector('.detail-card'));
        api('/me').catch(() => {});
      }
    }
    wasLeader = leader;
    if (!busy && (first || !before || before.bids !== a.bids || before.status !== a.status)) render();
  }

  main.addEventListener('click', e => {
    const q = e.target.closest('[data-quick]');
    if (q) main.querySelector('[name=amount]').value = q.dataset.quick;
  });
  main.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const amount = Number(new FormData(e.target).get('amount'));
    try {
      await api(`/auctions/${id}/bid`, { method: 'POST', body: { amount } });
      toast(t('auction.placed'));
      sfx.coin();
    } catch (err) {
      toast(err.message, true);
      sfx.error();
    }
    busy = false;
    await load(false);
    render();
  });

  await load(true);
  // En direct : on interroge le serveur toutes les 2 s, et le compte à rebours avance chaque seconde
  const poll = setInterval(() => load(false), 2000);
  const tick = setInterval(() => {
    const el = main.querySelector('#left');
    if (!el || !data || data.auction.status !== 'open') return;
    const left = data.auction.endsIn - (Date.now() - data.receivedAt);
    el.textContent = left > 0 ? clock(left) : t('auction.ended');
    el.classList.toggle('hot', left > 0 && left < 60000);
    if (left <= 0) load(false);
  }, 1000);
  return () => { clearInterval(poll); clearInterval(tick); };
}
