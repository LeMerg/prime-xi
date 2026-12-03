// Mettre une carte en vente : prix fixe ou enchère, prix au curseur (dans la fourchette autorisée), durée 1 h / 12 h / 24 h.
// Utilisé sur la fiche d'une carte et dans la fenêtre « Vendre » du marché.
import { t, fmt, money } from './i18n.js';
import { state, api, cardHTML, esc, toast, cardName } from './core.js';
import { sfx } from './sfx.js';

// Prix proposé : la valeur récente de la carte si elle s'est déjà vendue, sinon deux fois sa valeur de recyclage
export function suggestedPrice(card, value) {
  return value?.median7 || value?.median30 || state.config.recycle[card.rarity] * 2;
}

export function sellPanelHTML(card, suggested) {
  const [pmin, pmax] = state.config.marketRange[card.rarity];
  // (pas de maximum pour Historique et GOAT : le curseur va jusqu'à 4 fois le prix conseillé)
  const top = pmax ?? Math.max(pmin * 4, Math.round(suggested * 4));
  const clamp = v => Math.min(pmax ?? 1e6, Math.max(pmin, Math.round(v)));
  const hours = state.config.saleHours;
  return `<form class="sell-panel" data-card="${card.id}" data-min="${pmin}" data-max="${pmax ?? ''}" data-top="${top}"
      data-suggest="${clamp(suggested)}" data-hours="${hours[hours.length - 1]}" data-mode="sale">
    <div class="seg" role="tablist">
      <button type="button" class="on" data-mode-btn="sale">💰 ${t('sell.fixed')}</button>
      <button type="button" data-mode-btn="auction">🔨 ${t('sell.auction')}</button>
    </div>
    <label class="sp-label" for="sp-price-${card.id}"><span data-label>${t('sell.price')}</span>
      <small>${pmax ? t('sell.range', { a: fmt(pmin), b: money(pmax) }) : t('sell.rangeMin', { a: money(pmin) })}</small></label>
    <div class="price-stepper">
      <button type="button" data-step="-1" aria-label="−">−</button>
      <input class="input" id="sp-price-${card.id}" name="price" type="number" inputmode="numeric" min="${pmin}" ${pmax ? `max="${pmax}"` : ''} step="1" value="${clamp(suggested)}" required>
      <span class="cur">€</span>
      <button type="button" data-step="1" aria-label="+">+</button>
    </div>
    <input class="price-slider" type="range" min="${pmin}" max="${top}" step="1" value="${clamp(suggested)}" aria-label="${t('sell.price')}">
    <div class="price-chips">
      <button type="button" class="chip" data-set="${pmin}">${t('sell.min')} · ${fmt(pmin)}</button>
      <button type="button" class="chip on" data-set="${clamp(suggested)}">✨ ${t('sell.suggested')} · ${fmt(clamp(suggested))}</button>
      ${pmax ? `<button type="button" class="chip" data-set="${pmax}">${t('sell.max')} · ${fmt(pmax)}</button>` : ''}
    </div>
    <label class="sp-label">${t('sell.duration')}</label>
    <div class="seg dur">${hours.map(h => `<button type="button" class="${h === hours[hours.length - 1] ? 'on' : ''}" data-hours-btn="${h}">${t('sell.h', { n: h })}</button>`).join('')}</div>
    <p class="sp-summary" data-summary></p>
    <button class="btn primary big-btn sp-submit" type="submit" data-submit></button>
  </form>`;
}

// Branche une fenêtre de vente : onDone(résultat) après une mise en vente réussie
export function bindSell(form, card, onDone) {
  const pmin = Number(form.dataset.min);
  const pmax = form.dataset.max ? Number(form.dataset.max) : null;
  const input = form.querySelector('[name=price]');
  const slider = form.querySelector('.price-slider');
  let busy = false;

  const clamp = v => Math.min(pmax ?? 1e6, Math.max(pmin, Math.round(Number(v) || pmin)));
  function paint() {
    const mode = form.dataset.mode;
    const price = clamp(input.value);
    const h = Number(form.dataset.hours);
    form.querySelector('[data-label]').textContent = t(mode === 'sale' ? 'sell.price' : 'sell.start');
    form.querySelector('[data-summary]').innerHTML = mode === 'sale'
      ? t('sell.sumSale', { n: `<b>${money(price)}</b>`, h })
      : t('sell.sumAuction', { n: `<b>${money(price)}</b>`, h });
    form.querySelector('[data-submit]').textContent = mode === 'sale' ? `${t('sell.go')} · ${money(price)}` : `🔨 ${t('sell.goAuction')}`;
    if (Number(slider.value) !== price) slider.value = Math.min(Number(slider.max), price);
    form.querySelectorAll('[data-set]').forEach(b => b.classList.toggle('on', Number(b.dataset.set) === price));
  }

  form.addEventListener('click', e => {
    const m = e.target.closest('[data-mode-btn]');
    if (m) {
      form.dataset.mode = m.dataset.modeBtn;
      form.querySelectorAll('[data-mode-btn]').forEach(b => b.classList.toggle('on', b === m));
      // (une enchère démarre plus bas que le prix conseillé)
      input.value = clamp(Number(form.dataset.suggest) * (form.dataset.mode === 'auction' ? 0.6 : 1));
      sfx.click();
      paint();
      return;
    }
    const hb = e.target.closest('[data-hours-btn]');
    if (hb) {
      form.dataset.hours = hb.dataset.hoursBtn;
      form.querySelectorAll('[data-hours-btn]').forEach(b => b.classList.toggle('on', b === hb));
      sfx.click();
      paint();
      return;
    }
    const st = e.target.closest('[data-step]');
    if (st) {
      const v = clamp(input.value);
      input.value = clamp(v + Number(st.dataset.step) * Math.max(1, Math.round(v * 0.05)));
      paint();
      return;
    }
    const set = e.target.closest('[data-set]');
    if (set) { input.value = set.dataset.set; paint(); }
  });
  slider.addEventListener('input', () => { input.value = slider.value; paint(); });
  input.addEventListener('input', paint);
  input.addEventListener('change', () => { input.value = clamp(input.value); paint(); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const price = clamp(input.value);
    const hours = Number(form.dataset.hours);
    try {
      if (form.dataset.mode === 'auction') {
        const r = await api('/auctions', { method: 'POST', body: { cardId: card.id, startPrice: price, hours } });
        toast(t('auction.created'));
        sfx.coin();
        onDone?.({ auction: r.id });
      } else {
        await api('/market/list', { method: 'POST', body: { cardId: card.id, price, hours } });
        toast(t('card.listed'));
        sfx.coin();
        onDone?.({ listed: true });
      }
    } catch (err) { sfx.error(); toast(err.message, true); }
    busy = false;
  });
  paint();
}

// Fenêtre de vente (onglet « Vendre » du marché) : la carte, sa valeur, et le formulaire
export async function openSellModal(card, onDone) {
  const info = await api(`/card/${card.id}`).catch(() => ({ value: null }));
  const qty = state.owned.get(card.id) || 0;
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal sell-modal" role="dialog" aria-modal="true" aria-label="${t('card.sell')}">
    <button class="chat-close sell-close" type="button" data-close aria-label="${t('close')}">✕</button>
    <div class="sell-modal-card">${cardHTML(card, { href: false, size: 330, qty })}
      <div><h3>${esc(cardName(card))}</h3>
        <p class="muted">${t('card.owned', { n: qty })}${info.value?.median30 ? ` · ${t('sell.value', { n: money(info.value.median30) })}` : ''}</p>
        <a class="muted" href="#/carte/${card.id}" data-close>${t('sell.seeCard')} →</a></div>
    </div>
    ${sellPanelHTML(card, suggestedPrice(card, info.value))}
  </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  const close = () => { wrap.remove(); document.body.classList.remove('modal-open'); };
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
  bindSell(wrap.querySelector('.sell-panel'), card, r => {
    close();
    if (r.auction) location.hash = `#/enchere/${r.auction}`;
    else onDone?.();
  });
}
