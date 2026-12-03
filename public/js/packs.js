// Visuel des boosters (sachets à bords crantés, reflet métallisé) et infos de prix/disponibilité.
import { t, getLang } from './i18n.js';
import { state, flagUrl } from './core.js';

export const FREE_PACKS = ['daily', 'free'];
export const SHOP_PACKS = ['mini', 'nation', 'premium', 'coffret', 'legend', 'prestige'];
export const PACK_ORDER = [...FREE_PACKS, ...SHOP_PACKS];

// Petite étiquette sur certains boosters de la boutique
export const PACK_TAGS = { nation: 'new', coffret: 'best', prestige: 'top' };

const ICONS = {
  daily: '<path d="M6 8h20v18H6z M6 13h20 M11 5v6 M21 5v6" />',
  free: '<circle cx="16" cy="16" r="10"/><path d="M16 9l4 3-1.5 5h-5L12 12z M16 9V6 M20 12l3.5-1.5 M18.5 17l2 3.5 M13.5 17l-2 3.5 M12 12l-3.5-1.5"/>',
  mini: '<rect x="9" y="7" width="14" height="19" rx="2"/><path d="M13 12h6 M13 16h6"/>',
  nation: '<path d="M8 27V6 M8 7h15l-3 5 3 5H8"/>',
  premium: '<path d="M16 5l3.2 6.6 7.3 1-5.3 5.1 1.3 7.2L16 21.5l-6.5 3.4 1.3-7.2-5.3-5.1 7.3-1z"/>',
  coffret: '<path d="M5 12h22v14H5z M5 12l3-6h16l3 6 M16 12v14 M12 6l4 6 4-6"/>',
  legend: '<path d="M6 22l2-12 5 5 3-8 3 8 5-5 2 12z M6 25h20"/>',
  prestige: '<path d="M16 4l9 5v8c0 6-4 10-9 11-5-1-9-5-9-11V9z M12 16l3 3 6-6"/>',
};

export function nationName(code) {
  if (!code) return '';
  if (code.startsWith('gb-')) return { 'gb-eng': getLang() === 'fr' ? 'Angleterre' : 'England' }[code] || code;
  try { return new Intl.DisplayNames([getLang()], { type: 'region' }).of(code.toUpperCase()); } catch { return code; }
}

export function packTitle(id) {
  return t(`pack.short.${id}`);
}

export function packName(id) {
  if (id === 'nation') return `${t('pack.nation')} · ${nationName(state.config.nationOfDay)}`;
  return t(`pack.${id}`);
}

export const packSize = id => state.config.packs[id].slots.length;

// Le sachet lui-même. size : 'tile' (vignette) | 'big' (écran d'ouverture)
export function packHTML(id, { size = 'tile', extra = '' } = {}) {
  const day = new Date().getDate();
  const n = packSize(id);
  const flag = id === 'nation' ? state.config.nationOfDay : null;
  return `<div class="booster b-${id} ${size} ${extra}" data-pack="${id}">
    <div class="b-body">
      <div class="b-sheen"></div>
      <div class="b-lines"></div>
      <div class="b-head"><span class="b-mark">XI</span><span class="b-brand">PRIME</span></div>
      <div class="b-emblem">
        ${flag ? `<img class="b-flag" src="${flagUrl(flag).replace('w40', 'w160')}" alt="">`
          : `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${ICONS[id]}</svg>`}
        ${id === 'daily' ? `<b class="b-day">${day}</b>` : ''}
      </div>
      <div class="b-title">${packTitle(id)}</div>
      <div class="b-sub">${t('pack.cards', { n })}</div>
      <div class="b-stripes"><i></i><i></i><i></i></div>
      <div class="b-tear"></div>
    </div>
  </div>`;
}

export function packCost(id, count = 1) {
  const u = state.user;
  if (id === 'free') {
    // Réserve gratuite d'abord, complétée en € si on veut en ouvrir plus
    const paid = Math.max(0, count - u.stock);
    return paid ? t('pack.cost.mixed', { f: count - paid, n: state.config.classicPrice * paid })
      : t('pack.cost.free', { n: u.stock, max: u.stockMax });
  }
  if (id === 'daily') return t('pack.cost.daily');
  const paid = packCoins(id, count);
  return paid ? t('pack.cost.coins', { n: paid }) : t('pack.cost.gift');
}

// Boosters de ce type offerts (ex. le Prestige offert à tout le monde), utilisés avant de payer
export const packGifts = id => state.user?.gifts?.[id] || 0;

// Ce que l'ouverture va coûter en € (0 si tout vient de la réserve gratuite)
export function packCoins(id, count = 1) {
  const u = state.user;
  if (id === 'daily') return 0;
  if (id === 'free') return Math.max(0, count - u.stock) * state.config.classicPrice;
  return state.config.packs[id].cost * Math.max(0, count - packGifts(id));
}

// Combien de boosters de ce type on peut ouvrir maintenant (max 10)
export function packMax(id) {
  const u = state.user;
  if (id === 'free') return Math.min(10, u.stock + Math.floor(u.coins / state.config.classicPrice));
  if (id === 'daily') return u.dailyAvailable ? 1 : 0;
  return Math.min(10, packGifts(id) + Math.floor(u.coins / state.config.packs[id].cost));
}

export const packAvailable = id => packMax(id) > 0;

// Quantités proposées à l'ouverture : seulement celles qu'on peut se payer
export const COUNTS = [1, 3, 5, 10];
export const packChoices = id => (id === 'daily' ? [1] : COUNTS.filter(n => n <= packMax(id)));
