import { t, fmt, money } from '../i18n.js';
import { state, api, cardHTML, esc, toast, store, rarityOdds, pct, avatarHTML, revealSecrets, who } from '../core.js';
import { FREE_PACKS, SHOP_PACKS, packName } from '../packs.js';
import { podiumHTML } from '../podium.js';

export async function rankingPage(main) {
  main.innerHTML = `<div class="page-head"><h1 class="h-display">${t('rank.title')}</h1></div>
    <div id="list" class="ranking"><div class="loading" style="min-height:120px"><div class="ball"></div></div></div>`;
  const { players } = await api('/leaderboard');
  // Les 3 premiers sur le podium, les autres dans la liste
  main.querySelector('#list').innerHTML = podiumHTML(players,
    p => `${fmt(p.uniq)} ${t('rank.cards')} · <span style="color:var(--r5)">${p.top} ${t('rank.top')}</span>`,
    p => (p.title && p.title !== 'rookie' ? `<span class="title-chip sm">${t(`title.${p.title}`)}</span>` : ''))
    + players.slice(3).map((p, k) => `<div class="rank-row${p.name === state.user.name ? ' me' : ''}">
      <span class="pos-n">${k + 4}</span><span class="who-cell">${avatarHTML(p.name, p.avatar, 'av av-rank')}<b>${who(p.name)}</b>${p.title && p.title !== 'rookie' ? `<span class="title-chip sm">${t(`title.${p.title}`)}</span>` : ''}</span>
      <span class="muted">${fmt(p.uniq)} ${t('rank.cards')}</span>
      <span class="badge" style="color:var(--r5)">${p.top} ${t('rank.top')}</span></div>`).join('');
}

// L'ancienne page « Profil » n'existe plus : on redirige vers son propre profil public
export async function profilePage() {
  location.hash = `#/joueur/${encodeURIComponent(state.user.name)}`;
}

export function startDiscord() {
  api('/auth/discord/start').then(d => { location.href = d.url; }, err => toast(err.message, true));
}

// Retour de Discord : on échange le code à usage unique contre une session
export async function loginPage(main, [code]) {
  main.innerHTML = '<div class="loading"><div class="ball"></div></div>';
  if (code === 'erreur') {
    toast(t('login.error'), true);
    location.hash = '#/';
    return;
  }
  try {
    const d = await api('/auth/exchange', { method: 'POST', body: { code } });
    state.token = d.token;
    store.set('pxi_token', d.token);
    await revealSecrets();
    toast(t('login.ok', { name: d.user.name }));
    store.set('pxi_onboarded', d.user.id);
    location.hash = `#/joueur/${encodeURIComponent(d.user.name)}`;
  } catch (err) {
    toast(err.message, true);
    location.hash = '#/';
  }
}

export async function ratesPage(main) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const c of state.cards) if (c) counts[c.rarity] += 1;
  const sample = r => state.cards.find(c => c && c.rarity === r && (r === 6 || c.img));
  // Part des cartes tirées dans un booster classique, par rareté
  const classic = state.config.packs.free.slots;
  const share = r => classic.reduce((s, slot) => s + slot[r], 0) / classic.length / 100;
  // Rareté minimale garantie à chaque emplacement du booster classique
  const floor = slot => slot.findIndex(p => p > 0);
  const slots = classic.map(floor);

  main.innerHTML = `<div class="page-head"><div class="kicker">${t('rates.title')}</div>
      <h1 class="h-display" style="margin-top:10px">${t('rarity.0')} → ${t('rarity.6')}</h1></div>

    <div class="rarity-list">${[0, 1, 2, 3, 4, 5, 6].map(r => `<article class="rarity-row" style="--rc:var(--r${r})">
      <div class="rarity-card">${sample(r) ? cardHTML(sample(r), { size: 220 }) : ''}</div>
      <div class="rarity-text">
        <h2>${t(`rarity.${r}`)}</h2>
        <p class="rarity-share">${t('rates.share', { p: pct(share(r)) })}</p>
        <p><b>${t(`rates.who.${r}`)}</b> · ${t(counts[r] === 1 ? 'rates.card' : 'rates.cards', { n: fmt(counts[r]) })}</p>
      </div>
    </article>`).join('')}</div>

    <section class="section panel rates-packs">
      <div class="kicker">${t('rates.byPack')}</div>
      <div class="table-scroll"><table class="odds-table">
        <thead><tr><th></th>${[0, 1, 2, 3, 4, 5, 6].map(r => `<th style="color:var(--r${r})">${t(`rarity.${r}`)}</th>`).join('')}</tr></thead>
        <tbody>${[...FREE_PACKS, ...SHOP_PACKS].map(id => `<tr><td><b>${esc(packName(id))}</b></td>${[0, 1, 2, 3, 4, 5, 6].map(r => {
          const p = rarityOdds(state.config.packs[id], r);
          return `<td${p ? '' : ' class="zero"'}>${pct(p)}</td>`;
        }).join('')}</tr>`).join('')}</tbody>
      </table></div>
    </section>

    <section class="section rates-grid">
      <div class="panel">
        <div class="kicker">${t('rates.compo')}</div>
        <h3 class="rates-h">${t('pack.cards', { n: classic.length })}</h3>
        <ol class="compo">${(() => {
          // Regroupe les emplacements consécutifs de même rareté minimale : « 1–3 Commune ou mieux »
          const groups = [];
          slots.forEach((r, i) => {
            const g = groups[groups.length - 1];
            if (g && g.r === r) g.to = i + 1; else groups.push({ r, from: i + 1, to: i + 1 });
          });
          return groups.map(g => `<li style="--rc:var(--r${g.r})"><span>${g.from === g.to ? g.from : `${g.from}–${g.to}`}</span>
            ${t('rates.orBetter', { r: t(`rarity.${g.r}`) })}</li>`).join('');
        })()}</ol>
      </div>
      <div class="panel">
        <div class="kicker">${t('rates.pityTitle')}</div>
        <h3 class="rates-h">${fmt(state.config.pity)}</h3>
        <p class="muted">${t('rates.pity', { n: state.config.pity })}</p>
      </div>
      <div class="panel">
        <div class="kicker">${t('rates.back')}</div>
        <div class="card-back mini-back"><span>XI</span></div>
      </div>
    </section>

    <section class="section">
      <div class="kicker">${t('rates.recycleTitle')}</div>
      <div class="recycle-grid">${[0, 1, 2, 3, 4, 5, 6].map(r => `<div style="--rc:var(--r${r})"><small>${t(`rarity.${r}`)}</small><b>${money(state.config.recycle[r])}</b></div>`).join('')}</div>
    </section>`;
}

export async function creditsPage(main) {
  main.innerHTML = `<div class="page-head"><h1 class="h-display">${t('credits.title')}</h1></div>
    <div class="panel" style="max-width:760px"><p style="margin:0">${t('credits.body')}</p>
    <p class="muted">Wikidata · <a href="https://www.wikidata.org/wiki/Wikidata:Licensing" target="_blank" rel="noopener">CC0</a> —
    Wikimedia Commons · <a href="https://commons.wikimedia.org/wiki/Commons:Licensing" target="_blank" rel="noopener">Licensing</a> —
    Drapeaux / flags · <a href="https://flagpedia.net" target="_blank" rel="noopener">Flagpedia</a></p></div>`;
}
