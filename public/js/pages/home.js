import { t, money, fmt } from '../i18n.js';
import { state, api, cardHTML, esc, rarityOdds, pct, ago, cardName, nextPackIn, clock, avatarHTML, store, who } from '../core.js';
import { FREE_PACKS, SHOP_PACKS, PACK_TAGS, packHTML, packCost, packMax, packName, packSize, packChoices, packCoins, packGifts } from '../packs.js';

// Chance d'obtenir au moins une carte de chaque rareté, de Commune à GOAT (0 % affiché aussi)
function oddsBar(pack) {
  return [0, 1, 2, 3, 4, 5, 6].map(r => {
    const p = rarityOdds(pack, r);
    return `<span style="--rc:var(--r${r})"${p ? '' : ' class="zero"'}><i></i>${t(`rarity.${r}`)} <b>${pct(p)}</b></span>`;
  }).join('');
}

function packTile(id) {
  const pack = state.config.packs[id];
  const max = packMax(id);
  const tag = PACK_TAGS[id];
  const many = packChoices(id).filter(n => n > 1).pop(); // plus grand lot qu'on peut se payer (3, 5 ou 10)
  return `<article class="shop-tile t-${id}${max ? '' : ' locked'}">
    ${tag ? `<span class="shop-tag tag-${tag}">${t(`pack.tag.${tag}`)}</span>` : ''}
    <a class="shop-stage" href="#/ouvrir/${id}" aria-label="${esc(packName(id))}">${packHTML(id)}</a>
    <div class="shop-info">
      <div class="shop-name"><h3>${esc(packName(id))}</h3><span class="shop-size">${t('pack.cards', { n: packSize(id) })}</span></div>
      ${packGifts(id) ? `<span class="shop-gift">${t('pack.gifted', { n: packGifts(id) })}</span>` : ''}
      <p>${t(`pack.${id}.desc`)}</p>
      <div class="odds">${oddsBar(pack)}</div>
    </div>
    <div class="pack-actions">
      <a class="btn ${max ? 'primary' : ''}" href="#/ouvrir/${id}">${t('pack.open')} <span class="sub">${packCost(id)}</span></a>
      ${many ? `<a class="btn ghost" href="#/ouvrir/${id}?n=${many}">×${many}${packCoins(id, many) ? ` <span class="sub">${money(packCoins(id, many))}</span>` : ''}</a>` : ''}
    </div>
  </article>`;
}

export async function homePage(main) {
  const u = state.user;
  const historics = state.cards.filter(c => c && c.rarity === 5);
  const pick = () => historics[Math.floor(Math.random() * historics.length)];
  const a = pick();
  let b = pick();
  while (b === a && historics.length > 1) b = pick();
  const show = [a, state.cards[1], b].filter(Boolean);
  let tab = store.get('pxi_shop') || (u.stock > 0 || u.dailyAvailable ? 'free' : 'shop');

  main.innerHTML = `
    <section class="hero">
      <div class="hero-beams" aria-hidden="true"></div>
      <div class="hero-text">
        <div class="kicker">${u.dailyAvailable ? t('home.kicker') : t('home.kicker2')}</div>
        <h1 class="h-display">${t('home.title')}</h1>
        <p>${t('home.sub')}</p>
        <div class="actions">
          ${u.dailyAvailable
            ? `<a class="btn primary big-btn" href="#/ouvrir/daily">${t('home.openDaily')}</a>`
            : `<a class="btn primary big-btn" href="#/ouvrir/free">${t('pack.open')} · ${t('pack.free')}</a>`}
          <a class="btn" href="#/raretes">${t('foot.rates')}</a>
        </div>
      </div>
      <div class="hero-cards">${show.map((c, i) => cardHTML(c, { href: i === 1 ? '#/raretes' : undefined })).join('')}
        <div class="hero-spot"></div></div>
    </section>

    <div class="today">
      <a class="panel tone-lime" href="#/ouvrir/free"><span class="ico">⚽</span><div><b>${u.stock}/${u.stockMax}</b><small>${t('stock.title')}${nextPackIn() !== null ? `<br>${t('pack.nextIn')} <b class="countdown" data-countdown>${clock(nextPackIn())}</b>` : ''}</small></div></a>
      <a class="panel tone-gold" href="#/ouvrir/daily"><span class="ico">📅</span><div><b>${u.dailyAvailable ? t('home.ready') : '✓'}</b><small>${u.dailyAvailable ? t('pack.daily') : t('pack.dailyDone')}</small></div></a>
      <a class="panel tone-red" href="#/raretes"><span class="ico">🏛️</span><div><b>${state.config.pity - u.pity}</b><small>${t('pack.pity', { n: state.config.pity - u.pity })}</small></div></a>
      <a class="panel tone-violet" href="#/marche"><span class="ico">💶</span><div><b>${money(u.coins)}</b><small>${t('coins.title')}</small></div></a>
    </div>

    <section class="section shop" id="boosters">
      <div class="section-head">
        <h2 class="h-display">${t('shop.title')}</h2>
        <div class="tabs shop-tabs" role="tablist">
          <button class="tab ${tab === 'free' ? 'on' : ''}" data-shop="free" role="tab">🎁 ${t('shop.free')}</button>
          <button class="tab ${tab === 'shop' ? 'on' : ''}" data-shop="shop" role="tab">🛒 ${t('shop.shop')}</button>
        </div>
      </div>
      <div id="shop-body"></div>
    </section>

    <section class="section">
      <div class="steps">
        ${[1, 2, 3].map(i => `<div class="panel"><div class="num">0${i}</div><h3>${t(`home.step${i}`)}</h3><p>${t(`home.step${i}.d`)}</p></div>`).join('')}
      </div>
    </section>

    <section class="section two-col">
      <div>
        <div class="section-head"><h2 class="h-display">${t('home.feed')}</h2><span class="live"><i></i>${t('home.live')}</span></div>
        <div id="feed"><div class="loading" style="min-height:120px"><div class="ball"></div></div></div>
      </div>
      <div>
        <div class="section-head"><h2 class="h-display">${t('home.top')}</h2><a class="muted" href="#/classement">${t('home.fullRanking')} →</a></div>
        <div id="top" class="ranking"></div>
      </div>
    </section>`;

  function renderShop() {
    const ids = tab === 'free' ? FREE_PACKS : SHOP_PACKS;
    main.querySelector('#shop-body').innerHTML = `${tab === 'shop' ? `<p class="muted shop-sub"><b class="coins-inline">${money(u.coins)}</b></p>` : ''}
      <div class="shop-grid ${tab}">${ids.map(packTile).join('')}</div>`;
  }
  renderShop();
  main.querySelector('.shop-tabs').addEventListener('click', e => {
    const btn = e.target.closest('[data-shop]');
    if (!btn) return;
    tab = btn.dataset.shop;
    store.set('pxi_shop', tab);
    main.querySelectorAll('[data-shop]').forEach(x => x.classList.toggle('on', x === btn));
    renderShop();
  });

  const [feed, board] = await Promise.all([api('/feed'), api('/leaderboard')]);
  const feedEl = main.querySelector('#feed');
  if (!feedEl) return;
  feedEl.innerHTML = feed.pulls.length
    ? `<div class="feed">${feed.pulls.map(p => {
      const c = state.cards[p.card_id];
      if (!c) return '';
      return `<a class="feed-item fr${c.rarity}" href="#/carte/${c.id}">${cardHTML(c, { href: false, size: 120 })}
        <div><small style="color:var(--r${c.rarity})">${t(`rarity.${c.rarity}`)}</small><b>${esc(cardName(c))}</b>
        <small class="who-line">${avatarHTML(p.name, p.avatar, 'av av-xs')}${esc(p.name)} · ${ago(p.at)}</small></div></a>`;
    }).join('')}</div>`
    : '';
  main.querySelector('#top').innerHTML = board.players.length
    ? board.players.slice(0, 5).map((p, i) => `<div class="rank-row${p.name === u.name ? ' me' : ''}">
        <span class="pos-n">${i + 1}</span><span class="who-cell">${avatarHTML(p.name, p.avatar)}<b>${who(p.name)}</b></span><span class="muted">${fmt(p.uniq)} ${t('rank.cards')}</span><span></span></div>`).join('')
    : '';
}
