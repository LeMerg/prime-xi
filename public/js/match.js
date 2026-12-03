// Côté navigateur : notes des cartes (mêmes calculs que le serveur, cf. match-core.js)
import { state } from './core.js';
import { t } from './i18n.js';
import { ratingTable, rankOf } from './match-core.js';

let table = null;
export function ratingOf(id) {
  if (!table) table = ratingTable(state.cards.filter(Boolean));
  return table.get(id);
}

// Ce dont le calcul d'équipe a besoin pour une carte
export function matchCard(id) {
  const c = state.cards[id];
  if (!c) return null;
  return { id, rating: ratingOf(id), pos: c.pos || null, club: c.club || null, flag: c.flag || null, qid: c.qid || `#${id}` };
}

// Badge de rang : écusson aux couleurs du rang + « Or II »
const ROMAN = ['', 'I', 'II', 'III'];
export function rankLabel(pts) {
  const r = rankOf(pts);
  return `${t(`rank.${r.tier}`)}${r.div ? ` ${ROMAN[r.div]}` : ''}`;
}
// tierOnly : le rang sans sa division (« Or » au lieu de « Or III »), pour la liste des rangs
export function rankBadge(pts, { big = false, tierOnly = false } = {}) {
  const r = rankOf(pts);
  const label = tierOnly ? t(`rank.${r.tier}`) : rankLabel(pts);
  const mark = r.tier === 'legend' || tierOnly ? '<path class="ic" d="M7 11l2.5 2.5L12 8l2.5 5.5L17 11l-1.2 6H8.2z"/>'
    : `<text x="12" y="17.5" text-anchor="middle">${r.div ? ROMAN[r.div] : ''}</text>`;
  return `<span class="rank-badge rank-${r.tier}${big ? ' big' : ''}" title="${label} · ${pts} pts">
    <svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 1l10 4v8c0 7-4.5 11.5-10 14C6.5 24.5 2 20 2 13V5z"/>${mark}</svg>
    <span>${label}</span></span>`;
}
