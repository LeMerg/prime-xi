// Recyclage des doublons : on choisit les raretés, on voit tout de suite ce que ça rapporte.
import { t, fmt, money } from './i18n.js';
import { state, api, toast } from './core.js';
import { sfx } from './sfx.js';
import { burst } from './fx.js';

const RARITIES = [0, 1, 2, 3, 4, 5]; // (le GOAT est unique : jamais de doublon)

// Doublons par rareté : on garde toujours un exemplaire de chaque carte
function duplicates() {
  const n = RARITIES.map(() => 0);
  for (const [id, qty] of state.owned) {
    const c = state.cards[id];
    if (c && qty > 1 && c.rarity <= 5) n[c.rarity] += qty - 1;
  }
  return n;
}

export function openRecycle(onDone) {
  const dups = duplicates();
  const price = state.config.recycle;
  // Par défaut : les raretés courantes (Commune à Rare), jamais les grosses cartes sans le vouloir
  const picked = new Set(RARITIES.filter(r => r <= 2 && dups[r]));
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';

  function paint() {
    const total = RARITIES.reduce((s, r) => s + (picked.has(r) ? dups[r] * price[r] : 0), 0);
    const count = RARITIES.reduce((s, r) => s + (picked.has(r) ? dups[r] : 0), 0);
    wrap.innerHTML = `<div class="modal recycle-box" role="dialog" aria-modal="true" aria-labelledby="rc-title">
      <h2 id="rc-title" class="h-display">♻ ${t('rec.title')}</h2>
      <p class="rec-keep">${t('rec.keep')}</p>
      <div class="rec-list">${RARITIES.map(r => `<label class="rec-row${dups[r] ? '' : ' none'}${picked.has(r) ? ' on' : ''}" style="--rc:var(--r${r})">
        <input type="checkbox" data-r="${r}" ${picked.has(r) ? 'checked' : ''} ${dups[r] ? '' : 'disabled'}>
        <span class="rec-name">${t(`rarity.${r}`)}</span>
        <span class="rec-calc">${fmt(dups[r])} × ${money(price[r])}</span>
        <b class="rec-sum">${money(dups[r] * price[r])}</b>
      </label>`).join('')}</div>
      <div class="rec-foot">
        <div class="rec-total"><span>${t('rec.total', { n: fmt(count) })}</span><b>+${money(total)}</b></div>
        <div class="row-actions confirm-actions">
          <button class="btn ghost" id="rc-cancel" type="button">${t('cancel')}</button>
          <button class="btn primary" id="rc-go" type="button" ${count ? '' : 'disabled'}>♻ ${t('rec.go')} · +${money(total)}</button>
        </div>
      </div></div>`;
  }

  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('modal-open');
  };
  const onKey = e => { if (e.key === 'Escape') close(); };

  wrap.addEventListener('change', e => {
    const box = e.target.closest('[data-r]');
    if (!box) return;
    const r = Number(box.dataset.r);
    if (box.checked) picked.add(r); else picked.delete(r);
    sfx.click();
    paint();
  });
  wrap.addEventListener('click', async e => {
    if (e.target === wrap || e.target.closest('#rc-cancel')) { close(); return; }
    const go = e.target.closest('#rc-go');
    if (!go) return;
    go.disabled = true;
    try {
      const r = await api('/recycle', { method: 'POST', body: { rarities: [...picked] } });
      sfx.coin();
      burst(4, go, 40);
      toast(t('col.recycled', { n: fmt(r.gain) }));
      close();
      onDone?.();
    } catch (err) { toast(err.message, true); go.disabled = false; }
  });

  paint();
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKey);
}
