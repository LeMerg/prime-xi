import { t, fmt, money, getLang } from '../i18n.js';
import {
  state, api, cardHTML, esc, clubName, cardNo, toast, ago, cardName, seasonLabel, isMystery, clock, who, confirmBox,
} from '../core.js';
import { nationName } from '../packs.js';
import { sfx } from '../sfx.js';
import { sellPanelHTML, bindSell, suggestedPrice } from '../sell.js';
import { timeLeft } from './market.js';

// Biographies : chargées par paquets de 500 cartes, seulement quand on ouvre une fiche
const bioCache = {};
async function loadBio(id) {
  const chunk = Math.floor(id / 500);
  if (!bioCache[chunk]) bioCache[chunk] = fetch(`/data/bios/${chunk}.json`).then(r => (r.ok ? r.json() : {})).catch(() => ({}));
  return (await bioCache[chunk])[id] || null;
}

function bioHTML(card, bio) {
  const fr = getLang() === 'fr';
  const parts = [];
  const intro = [card.pos && t(`pos.${card.pos}`), card.flag && nationName(card.flag), card.born && t('bio.born', { y: card.born })]
    .filter(Boolean).join(' · ');
  if (bio?.d) parts.push(`<p class="bio-lead">${esc(fr ? bio.d[0] : bio.d[1] || bio.d[0])}</p>`);
  if (intro) parts.push(`<p class="muted">${esc(intro)}</p>`);
  if (bio?.c?.length) {
    parts.push(`<h3 class="bio-h">${t('bio.career')}</h3><ol class="career">${bio.c.map(([nfr, nen, s, e]) => `<li>
      <span class="yrs">${s && e ? `${s}–${e}` : s ? t('bio.since', { y: s }) : e || '—'}</span>
      <b>${esc(fr ? nfr : nen || nfr)}</b></li>`).join('')}</ol>`);
  }
  if (card.season === '*') parts.push(`<p class="bio-note">${t('bio.careerCard')}</p>`);
  else if (card.season) parts.push(`<p class="bio-note">${t('bio.prime', { s: esc(card.season), c: esc(clubName(card.club)) })}</p>`);
  return parts.join('') || `<p class="muted">${esc(intro)}</p>`;
}

// Graphique de la valeur (prix moyen des ventes par jour), en SVG
function chartHTML(points) {
  if (!points.length) return '';
  const W = 640;
  const H = 200;
  const P = { l: 46, r: 12, t: 14, b: 26 };
  const vals = points.flatMap(p => [p.min, p.max]);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (lo === hi) { lo = Math.max(0, lo * 0.8); hi = hi * 1.2 + 1; }
  const x = i => P.l + (points.length === 1 ? (W - P.l - P.r) / 2 : (i / (points.length - 1)) * (W - P.l - P.r));
  const y = v => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.avg).toFixed(1)}`).join('');
  const area = `${line}L${x(points.length - 1).toFixed(1)},${H - P.b}L${x(0).toFixed(1)},${H - P.b}Z`;
  const band = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.max).toFixed(1)}`).join('')
    + [...points].reverse().map((p, i) => `L${x(points.length - 1 - i).toFixed(1)},${y(p.min).toFixed(1)}`).join('') + 'Z';
  const ticks = [lo, (lo + hi) / 2, hi];
  const fmtDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short' });
  const labelIdx = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('value.title')}">
    <defs><linearGradient id="vg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#d7ff3e" stop-opacity=".35"/><stop offset="1" stop-color="#d7ff3e" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map(v => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" class="grid-line"/><text x="${P.l - 8}" y="${y(v) + 4}" class="axis" text-anchor="end">${fmt(Math.round(v))}</text>`).join('')}
    <path d="${band}" class="band"/>
    <path d="${area}" fill="url(#vg)"/>
    <path d="${line}" class="line"/>
    ${points.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.avg)}" r="3.5" class="dot"><title>${fmtDay(p.day)} · ${money(p.avg)} · ${p.n}</title></circle>`).join('')}
    ${labelIdx.map(i => `<text x="${x(i)}" y="${H - 6}" class="axis" text-anchor="middle">${fmtDay(points[i].day)}</text>`).join('')}
  </svg>`;
}

export async function cardPage(main, [idStr]) {
  const card = state.cards[Number(idStr)];
  if (!card) { location.hash = '#/collection'; return; }
  const min = state.config.recycle[card.rarity];
  let range = 30;

  async function render() {
    const [info, bio] = await Promise.all([api(`/card/${card.id}`), isMystery(card) ? null : loadBio(card.id)]);
    const qty = state.owned.get(card.id) || 0;
    const v = info.value;
    const suggested = suggestedPrice(card, v);
    const facts = [
      [t('card.rarity'), `<span style="color:var(--r${card.rarity})">${t(`rarity.${card.rarity}`)}</span>`],
      [t('card.number'), cardNo(card.id)],
      card.season && [card.season === '*' ? t('card.version') : t('card.season'), esc(seasonLabel(card))],
      card.club && [t('card.club'), `<a href="#/collection/club/${encodeURIComponent(card.club)}">${esc(clubName(card.club))}</a>`],
      card.pos && [t('card.position'), t(`pos.${card.pos}`)],
      card.flag && [t('card.nation'), esc(nationName(card.flag))],
      card.born && [t('card.born'), card.born],
      card.rarity === 6 && [t('card.copies'), `${fmt(state.config.goatMinted)}/${fmt(state.config.goatCopies)}`],
    ].filter(Boolean);

    main.innerHTML = `<div class="detail">
      <div>
        <div class="detail-card">${cardHTML(card, { href: false, size: 500, qty })}</div>
        <p class="credit">${isMystery(card) ? '' : card.img ? `${t('card.photo')} ${esc(card.credit || '')}` : ''}</p>
      </div>
      <div>
        <a class="muted" href="javascript:history.back()">← ${t('back')}</a>
        <div class="title-row"><h1 class="h-display" style="margin-top:8px">${esc(cardName(card))}</h1>
          ${isMystery(card) ? '' : `<button class="fav-btn${state.favs.has(card.id) ? ' on' : ''}" id="fav" type="button"
            aria-pressed="${state.favs.has(card.id)}" title="${t(state.favs.has(card.id) ? 'fav.remove' : 'fav.add')}">${state.favs.has(card.id) ? '★' : '☆'}</button>`}</div>
        <p class="muted" style="margin:6px 0 0">${qty ? t('card.owned', { n: qty }) : t('card.notOwned')} · ${t('card.owners', { n: info.owners })}</p>
        <div class="facts">${facts.map(([k, val]) => `<div><small>${k}</small><b>${val}</b></div>`).join('')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${qty > 1 && card.rarity <= 4 ? `<button class="btn" id="recycle">♻ ${t('card.recycle', { n: qty - 1, m: fmt((qty - 1) * min) })}</button>` : ''}
          ${card.club ? `<a class="btn ghost" href="#/collection/club/${encodeURIComponent(card.club)}">${t('card.album')}</a>` : ''}
        </div>

        ${isMystery(card) ? '' : `<section class="section panel bio">
          <h2 class="h-display">${t('bio.title')}</h2>${bioHTML(card, bio)}</section>`}

        <section class="section">
          <div class="section-head"><h2 class="h-display">${t('value.title')}</h2>
            <div class="tabs" id="ranges">${[7, 30, 90, 365].map(d => `<button class="tab ${d === range ? 'on' : ''}" data-days="${d}">${t(`value.r${d}`)}</button>`).join('')}</div></div>
          <div class="value-stats">
            <div class="panel"><small>${t('value.median7')}</small><b>${v.median7 ? money(v.median7) : '—'}</b></div>
            <div class="panel"><small>${t('value.median30')}</small><b>${v.median30 ? money(v.median30) : '—'}</b></div>
            <div class="panel"><small>${t('value.sales30')}</small><b>${fmt(v.sales30)}</b></div>
          </div>
          <div class="panel chart-box" id="chart"><div class="loading" style="min-height:120px"><div class="ball"></div></div></div>
        </section>

        ${qty ? `<section class="section panel sell-section"><h2 class="h-display">💰 ${t('card.sell')}</h2>
          ${sellPanelHTML(card, suggested)}</section>` : ''}

        ${info.auctions.length ? `<section class="section"><h2 class="h-display">${t('auction.title')} <span class="live"><i></i>${t('auction.live')}</span></h2>
          <div class="row-list" style="margin-top:12px">${info.auctions.map(a => `<a class="row-item auction-row" href="#/enchere/${a.id}">
            <span class="price">${money(a.price)}</span><span class="grow muted">${t('auction.bids', { n: a.bids })} · ${t('auction.by', { name: who(a.seller) })}</span>
            <span class="badge timer" data-ends="${Date.now() + a.endsIn}">${clock(a.endsIn)}</span></a>`).join('')}</div></section>` : ''}

        ${info.listings.length ? `<section class="section"><h2 class="h-display">${t('card.listings')}</h2>
          <div class="row-list" style="margin-top:12px">${info.listings.map(l => `<div class="row-item">
            <span class="price">${money(l.price)}</span><span class="grow muted">${t('market.by', { name: who(l.seller) })}</span>
            ${l.expires_at ? `<span class="mkt-time">⏳ ${timeLeft(l.expires_at)}</span>` : ''}
            ${l.seller === state.user.name ? `<button class="btn small ghost" data-cancel="${l.id}">✕ ${t('market.cancel')}</button>`
              : `<button class="btn small primary" data-buy="${l.id}" data-price="${l.price}" ${state.user.coins < l.price ? 'disabled' : ''}>${t('card.buy')}</button>`}
          </div>`).join('')}</div>
        </section>` : ''}

        ${info.sales.length ? `<section class="section"><h2 class="h-display">${t('card.sales')}</h2>
          <div class="row-list" style="margin-top:12px">${info.sales.map(s => `<div class="row-item">
            <span class="price">${money(s.price)}</span><span class="grow dim">${s.kind === 'auction' ? t('auction.title') : t('market.title')} · ${ago(s.at)}</span></div>`).join('')}</div></section>` : ''}
      </div>
    </div>`;
    loadChart();
    const sp = main.querySelector('.sell-panel');
    if (sp) bindSell(sp, card, r => { if (r.auction) location.hash = `#/enchere/${r.auction}`; else render(); });
  }

  async function loadChart() {
    const box = main.querySelector('#chart');
    if (!box) return;
    const { points } = await api(`/card/${card.id}/history?days=${range}`);
    box.innerHTML = chartHTML(points);
    box.style.display = points.length ? '' : 'none';
  }

  main.addEventListener('click', async e => {
    const fav = e.target.closest('#fav');
    if (fav) {
      // Favori : on est prévenu quand ce joueur arrive sur le marché
      const on = !state.favs.has(card.id);
      try {
        await api(`/favorites/${card.id}`, { method: on ? 'PUT' : 'DELETE' });
        if (on) state.favs.add(card.id); else state.favs.delete(card.id);
        fav.classList.toggle('on', on);
        fav.textContent = on ? '★' : '☆';
        fav.setAttribute('aria-pressed', on);
        fav.title = t(on ? 'fav.remove' : 'fav.add');
        sfx.click();
        toast(t(on ? 'fav.added' : 'fav.removed'));
      } catch (err) { toast(err.message, true); }
      return;
    }
    const tab = e.target.closest('[data-days]');
    if (tab) {
      range = Number(tab.dataset.days);
      main.querySelectorAll('[data-days]').forEach(b => b.classList.toggle('on', b === tab));
      loadChart();
      return;
    }
    const buy = e.target.closest('[data-buy]');
    try {
      if (e.target.closest('#recycle')) {
        const r = await api('/recycle', { method: 'POST', body: { cardId: card.id } });
        toast(t('col.recycled', { n: fmt(r.gain) }));
        sfx.coin();
        await render();
      } else if (e.target.closest('[data-cancel]')) {
        await api('/market/cancel', { method: 'POST', body: { listingId: Number(e.target.closest('[data-cancel]').dataset.cancel) } });
        toast(t('market.cancelled'));
        sfx.click();
        await render();
      } else if (buy) {
        if (!(await confirmBox(t('market.confirmBuy', { card: esc(cardName(card)), n: fmt(Number(buy.dataset.price)) }), { ok: t('card.buy') }))) return;
        await api('/market/buy', { method: 'POST', body: { listingId: Number(buy.dataset.buy) } });
        toast(t('market.bought'));
        sfx.coin();
        await render();
      }
    } catch (err) { toast(err.message, true); await render(); }
  });
  // Compte à rebours des enchères listées sur la fiche
  const timer = setInterval(() => {
    main.querySelectorAll('.timer[data-ends]').forEach(el => { el.textContent = clock(Math.max(0, Number(el.dataset.ends) - Date.now())); });
  }, 1000);
  await render();
  return () => clearInterval(timer);
}
