// Matchs : classé (rang, saison, classement) et amicaux, l'historique, et le match en direct minute par minute.
import { t, fmt, money, getLang } from '../i18n.js';
import { state, api, esc, toast, avatarHTML, who, ago, cardName, store } from '../core.js';
import { sfx } from '../sfx.js';
import { flash } from '../fx.js';
import { rankOf, RANKS, FORMATIONS, DEFAULT_FORMATION, rng } from '../match-core.js';
import { buildTimeline, pitchSVG, paintPitch } from '../pitch.js';
import { rankBadge, rankLabel } from '../match.js';
import { podiumHTML } from '../podium.js';
import { challenge } from '../live.js';

// Lance un match et ouvre le direct (aussi utilisé depuis un profil). opponent : pseudo, ou null = match classé
let launching = false;
async function launch(path, body) {
  if (launching) return;
  launching = true;
  try {
    const r = await api(path, { method: 'POST', body });
    // (points avant / après d'un match classé : le direct s'en sert pour annoncer une montée de rang)
    if (r.after !== undefined) store.set('pxi_ranked_last', JSON.stringify({ id: r.match.id, before: r.before, after: r.after }));
    location.hash = `#/match/${r.match.id}`;
  } catch (err) {
    sfx.error();
    toast(err.message, true);
    if (err.code === 'team_incomplete') location.hash = '#/equipe';
  }
  launching = false;
}
export const playMatch = opponent => launch('/match', { opponent });
export const playBot = () => launch('/match', { bot: true }); // non classé contre l'IA
export const playRanked = () => launch('/match/ranked', {});

// Résultat du point de vue du joueur connecté : V / N / D (ou rien s'il ne joue pas)
function outcome(m, homeName, awayName) {
  const me = state.user?.name;
  const side = me === homeName ? 0 : me === awayName ? 1 : -1;
  if (side < 0) return null;
  const [a, b] = side === 0 ? m.score : [m.score[1], m.score[0]];
  return a > b ? 'win' : a === b ? 'draw' : 'loss';
}

// Tous les rangs : écusson, points nécessaires, récompense de fin de semaine (le rang actuel en surbrillance)
const ROMAN = ['', 'I', 'II', 'III'];
function tierFloors(k) {
  // Points d'entrée des divisions III, II, I d'un rang (Légende : une seule marche)
  const min = RANKS[k][1];
  if (k === RANKS.length - 1) return [[0, min]];
  const size = (RANKS[k + 1][1] - min) / 3;
  return [3, 2, 1].map((div, j) => [div, Math.round(min + j * size)]);
}

function ladderHTML(pts) {
  const cur = rankOf(pts).index;
  return `<div class="rank-ladder">${RANKS.map(([tier, min], k) => `<button type="button" class="rung rank-${tier}${k === cur ? ' on' : k < cur ? ' done' : ''}" data-ranks>
      ${rankBadge(min, { tierOnly: true })}<small>${t('ranks.from', { n: fmt(min) })}</small>
      <span class="rung-reward">${rewardLabel(state.config.ranked.seasonRewards[tier])}</span>
      ${k === cur ? `<em>${t('ranks.you')}</em>` : ''}</button>`).join('')}</div>`;
}

function openRanks(pts) {
  const me = rankOf(pts);
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ranks-modal" role="dialog" aria-modal="true" aria-label="${t('ranks.title')}">
    <button class="chat-close sell-close" type="button" data-close aria-label="${t('close')}">✕</button>
    <div class="kicker">🏆 ${t('ranks.kicker')}</div>
    <h2 class="h-display">${t('ranks.title')}</h2>
    <p class="muted ranks-intro">${t('ranks.intro')}</p>
    <div class="ranks-list">${RANKS.map(([tier], k) => `<div class="rank-tier rank-${tier}${k === me.index ? ' on' : ''}">
      <div class="rt-head">${rankBadge(RANKS[k][1], { big: true, tierOnly: true })}
        <div class="rt-reward"><small>${t('ranks.reward')}</small><b>${rewardLabel(state.config.ranked.seasonRewards[tier])}</b></div></div>
      <div class="rt-divs">${tierFloors(k).map(([div, floor]) => {
        const here = k === me.index && div === me.div;
        return `<span class="rt-div${here ? ' here' : ''}">${div ? ROMAN[div] : '★'} · ${t('ranks.from', { n: fmt(floor) })}${here ? ` · <b>${t('ranks.you')}</b>` : ''}</span>`;
      }).join('')}</div>
    </div>`).join('')}</div>
  </div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  wrap.querySelector('.rank-tier.on')?.scrollIntoView({ block: 'center' });
  const close = () => { wrap.remove(); document.body.classList.remove('modal-open'); };
  wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-close]')) close(); });
}

// Temps avant la fin de la semaine classée : « 3 j » ou « 5 h »
const leftLabel = ends => {
  const h = Math.max(1, Math.ceil((ends - Date.now()) / 3600000));
  return h >= 24 ? t('ranked.days', { n: Math.ceil(h / 24) }) : t('ranked.hours', { n: h });
};
const dayLabel = ms => new Date(ms).toLocaleDateString(getLang() === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// Récompense d'un rang : « 300 € + 1 booster », ou rien en Bronze
const rewardLabel = ([coins, packs, prestige]) => [coins && money(coins), packs && t('ranked.packs', { n: packs }), prestige && t('ranked.prestige', { n: prestige })]
  .filter(Boolean).join(' + ') || t('ranked.noReward');
const minutesLeft = at => Math.max(1, Math.ceil((at - Date.now()) / 60000));
// Adversaire IA : un robot à la place de la photo, et pas de lien vers un profil
const BOT_AV = '<span class="av av-rank bot-av" aria-hidden="true">🤖</span>';

export async function matchesPage(main) {
  const [rk, opp, hist] = await Promise.all([api('/ranked'), api('/match/opponents'), api('/matches')]);
  const r = rankOf(rk.pts);
  const canPlay = rk.hasTeam && (rk.vsBot ? rk.botLeft > 0 : rk.humanLeft > 0);
  const gain = rk.vsBot ? state.config.ranked.botReward : state.config.ranked.reward;
  const progress = r.next === null ? 100 : ((rk.pts - r.floor) / (r.next - r.floor)) * 100;
  const rewards = state.config.ranked.seasonRewards[r.tier];

  main.innerHTML = `<div class="page-head"><div class="kicker">${t('ranked.week', { a: dayLabel(rk.ends - 7 * 86400000), b: dayLabel(rk.ends - 86400000) })}</div><h1 class="h-display">${t('match.title')}</h1></div>

    ${rk.last && rk.last.season !== rk.season && rk.last.at > Date.now() - 7 * 86400000 ? `<section class="panel season-done">
      ${rankBadge(rk.last.pts)}<p>${t('ranked.lastSeason', { r: rankLabel(rk.last.pts) })}
        <b>${[rk.last.coins && money(rk.last.coins), rk.last.packs && t('ranked.packs', { n: rk.last.packs }), rk.last.prestige && t('ranked.prestige', { n: rk.last.prestige })].filter(Boolean).join(' · ')}</b></p>
    </section>` : ''}

    <section class="panel ranked-panel rank-${r.tier}">
      <button type="button" class="rp-badge" data-ranks title="${t('ranks.see')}">${rankBadge(rk.pts, { big: true })}<small>${t('ranks.see')} ›</small></button>
      <div class="rp-main">
        <div class="rp-pts"><b>${fmt(rk.pts)}</b> ${t('ranked.pts')}${rk.pos ? ` · <span>#${fmt(rk.pos)}</span>` : ''}</div>
        <div class="tbar rp-bar"><i style="width:${Math.max(3, progress)}%"></i></div>
        <small class="dim">${r.next === null ? t('ranked.top') : t('ranked.next', { n: r.next - rk.pts, r: rankLabel(r.next) })}</small>
        <p class="rp-info">${t('ranked.today', { n: rk.humanLeft, max: rk.perDay })} · ${t('ranked.botLeft', { n: rk.botLeft, max: state.config.ranked.botMatches })}
          · ${t('ranked.ends', { n: leftLabel(rk.ends) })}
          · ${t('ranked.reward', { r: rewardLabel(rewards) })}</p>
      </div>
      <div class="rp-play">
        ${rk.vsBot ? `<span class="vs-bot-tag">🤖 ${t('ranked.vsBot')}</span>` : ''}
        <button class="btn primary big-btn" type="button" id="ranked" ${canPlay ? '' : 'disabled'}>${rk.vsBot ? `🤖 ${t('ranked.playBot')}` : `⚔️ ${t('ranked.play')}`}</button>
        <small class="dim">${rk.vsBot && rk.botLeft <= 0 && rk.botNext ? t('ranked.botNext', { n: minutesLeft(rk.botNext) })
          : t('ranked.gain', { w: money(gain.win), d: money(gain.draw), l: money(gain.loss) })}</small>
        <!-- Deux boutons bien visibles : classé au-dessus, non classé (illimité, contre l'IA) en dessous -->
        <button class="btn big-btn unranked-btn" type="button" id="play-unranked" ${opp.ovr === null ? 'disabled' : ''}>🎮 ${t('unranked.play')}</button>
        <small class="dim">${t('unranked.under', { n: money(opp.earned), max: money(opp.cap) })} · <button type="button" class="link-btn" data-goto="friendly">${t('unranked.orFriend')} ›</button></small>
      </div>
    </section>

    <section class="section ranks-section">
      <div class="section-head"><h2 class="h-display">🏆 ${t('ranks.weekRewards')}</h2>
        <button type="button" class="btn small ghost" data-ranks>${t('ranks.all')} ›</button></div>
      ${ladderHTML(rk.pts)}
    </section>

    <section class="panel my-team-bar">
      ${opp.ovr !== null ? `<div class="team-ovr small"><b>${opp.ovr}</b><span>${t('team.overall')}</span></div>
        <p>${t('match.myTeam')}</p>` : `<p>${t('match.noTeam')}</p>`}
      <a class="btn ${opp.ovr !== null ? '' : 'primary'}" href="#/equipe">${t(opp.ovr !== null ? 'match.editTeam' : 'match.createTeam')}</a>
    </section>

    <div class="tabs match-tabs">
      <button class="tab on" type="button" data-tab="board">🏆 ${t('ranked.board')}</button>
      <button class="tab" type="button" data-tab="friendly">🎮 ${t('unranked.tab')}</button>
      <button class="tab" type="button" data-tab="history">🕘 ${t('match.history')}</button>
    </div>

    <section class="section" data-pane="board">
      ${rk.top.length ? `${podiumHTML(rk.top, p => `${fmt(p.pts)} ${t('ranked.pts')}`, p => rankBadge(p.pts))}
        <div class="row-list">${rk.top.slice(3).map((p, k) => `<div class="board-row${p.name === state.user?.name ? ' me' : ''}">
        <span class="br-pos">${k + 4}</span>${avatarHTML(p.name, p.avatar, 'av av-rank')}
        <b class="br-name">${who(p.name)}</b>${rankBadge(p.pts)}<span class="br-pts">${fmt(p.pts)}</span></div>`).join('')}</div>`
        : `<p class="muted">${t('ranked.empty')}</p>`}
    </section>

    <section class="section" data-pane="friendly" hidden>
      <div class="panel unranked-box">
        <div class="ub-main"><b>🎮 ${t('unranked.title')}</b>
          <p class="muted">${t('unranked.desc', { w: money(state.config.unranked.reward.win), l: money(state.config.unranked.reward.loss) })}</p>
          <div class="ub-earned"><span>${t('unranked.earned', { n: money(opp.earned), max: money(opp.cap) })}</span>
            <div class="tbar"><i style="width:${Math.min(100, (opp.earned / opp.cap) * 100)}%"></i></div>
            ${opp.earned >= opp.cap ? `<small class="dim">${t('unranked.capped')}</small>` : ''}</div></div>
        <button class="btn primary big-btn" type="button" id="play-bot" ${opp.ovr === null ? 'disabled' : ''}>🤖 ${t('unranked.vsBot')}</button>
      </div>
      <h3 class="unranked-h">🤝 ${t('unranked.friends')}</h3>
      ${opp.opponents.length ? `<div class="opp-grid">${opp.opponents.map(o => `<div class="opp-card">
        ${avatarHTML(o.name, o.avatar, 'av av-rank')}
        <div class="fc-main"><b>${who(o.name)}</b>${o.title && o.title !== 'rookie' ? `<small>${t(`title.${o.title}`)}</small>` : ''}</div>
        <span class="opp-ovr">${o.ovr ?? '—'}</span>
        <button class="btn small primary" type="button" data-play="${esc(o.name)}" ${opp.ovr === null ? 'disabled' : ''}>⚽ ${t('match.play')}</button>
        <button class="btn small" type="button" data-live="${esc(o.name)}" title="${t('live.challenge')}" ${opp.ovr === null ? 'disabled' : ''}>📡</button>
      </div>`).join('')}</div>` : `<p class="muted">${t('unranked.noFriends')} <a href="#/amis">${t('unranked.addFriends')} ›</a></p>`}
    </section>

    <section class="section" data-pane="history" hidden>
      ${hist.matches.length ? `<div class="row-list">${hist.matches.map(m => {
        const o = outcome(m, m.home, m.away);
        const mine = m.home === state.user?.name;
        return `<a class="match-row ${o || ''}" href="#/match/${m.id}">
          <span class="res">${o ? t(`match.res.${o}`) : ''}</span>
          <span class="mr-team">${esc(m.home)}</span><b class="mr-score">${m.score[0]} – ${m.score[1]}</b><span class="mr-team away">${m.bot ? '🤖 ' : ''}${esc(m.away)}</span>
          <small class="dim">${m.kind === 'ranked' ? `<span class="mr-kind">${t('ranked.short')}${mine && m.pts !== null ? ` ${m.pts > 0 ? '+' : ''}${m.pts}` : ''}</span> · `
            : `<span class="mr-kind un">${m.kind === 'live' ? `📡 ${t('live.short')}` : t('unranked.short')}</span> · `}${ago(m.at)}</small></a>`;
      }).join('')}</div>` : `<p class="muted">${t('match.noHistory')}</p>`}
    </section>`;

  main.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      main.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b === tab));
      main.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
      return;
    }
    if (e.target.closest('#ranked')) { sfx.click(); playRanked(); return; }
    if (e.target.closest('#play-bot, #play-unranked')) { sfx.click(); playBot(); return; }
    const go = e.target.closest('[data-goto]');
    if (go) { main.querySelector(`[data-tab="${go.dataset.goto}"]`).click(); main.querySelector('.match-tabs').scrollIntoView({ behavior: 'smooth' }); return; }
    if (e.target.closest('[data-ranks]')) { sfx.click(); openRanks(rk.pts); return; }
    const lv = e.target.closest('[data-live]');
    if (lv) { challenge(lv.dataset.live); return; }
    const b = e.target.closest('[data-play]');
    if (b) { sfx.click(); playMatch(b.dataset.play); }
  });
}

// ---------- le match en direct ----------
// Le terrain vu du dessus (pitch.js) : les pions bougent, le ballon circule, chaque action se construit jusqu'au tir.
// Sur les côtés, les compositions avec la note de chaque joueur, qui évolue pendant le match.
const MATCH_MS = 60000; // durée du direct pour 90 minutes
const SHOT_S = 0.9;     // (le résultat d'une action tombe à la fin du tir, cf. pitch.js)

export async function matchViewPage(main, id) {
  const { match: m } = await api(`/match/${id}`);
  const teams = [m.home, m.away];
  const playerName = (side, slot) => {
    const card = state.cards[teams[side].s[slot]];
    return card ? esc(cardName(card)) : t('match.sub');
  };
  const line = e => {
    const n = playerName(e.side, e.p);
    if (e.type === 'goal') return `⚽ <b>${t('match.ev.goal', { n })}</b>${e.a !== undefined ? ` <small>${t('match.ev.assist', { n: playerName(e.side, e.a) })}</small>` : ''}`;
    if (e.type === 'save') return `🧤 ${t('match.ev.save', { k: playerName(1 - e.side, e.k), n })}`;
    return `💨 ${t('match.ev.miss', { n })}`;
  };
  const o = outcome(m, m.home.name, m.away.name);
  const tl = buildTimeline({ home: m.home, away: m.away, events: m.events, seed: m.id * 7919 + 13, duration: MATCH_MS });
  const nums = [0, 1].map(side => teams[side].s.map((_, slot) => slot + 1)); // (numéro de maillot = place dans la formation)
  const posOf = side => FORMATIONS[teams[side].f] || FORMATIONS[DEFAULT_FORMATION];

  // Notes des joueurs : 6,0 au coup d'envoi (± un peu de forme du jour), puis selon ce qu'ils font
  const form = rng(m.id * 131 + 7);
  const base = [0, 1].map(side => teams[side].s.map(() => 6 + Math.round((form() - 0.4) * 7) / 10));
  const rating = [0, 1].map(side => [...base[side]]);
  function rate(e) {
    const gk = s => posOf(s).indexOf('GK');
    const bump = (side, slot, v) => { if (slot >= 0) rating[side][slot] = Math.max(3, Math.min(10, rating[side][slot] + v)); };
    if (e.type === 'goal') {
      bump(e.side, e.p, 1.2);
      if (e.a !== undefined) bump(e.side, e.a, 0.7);
      bump(1 - e.side, gk(1 - e.side), -0.4);
      posOf(1 - e.side).forEach((p, i) => { if (p === 'DF') bump(1 - e.side, i, -0.15); });
    } else if (e.type === 'save') {
      bump(1 - e.side, gk(1 - e.side), 0.4);
    } else bump(e.side, e.p, -0.1);
  }
  const lineup = side => `<ol class="lineup lu-${side}">${teams[side].s.map((id, slot) => `<li data-side="${side}" data-slot="${slot}">
      <span class="lu-n">${nums[side][slot]}</span><span class="lu-name">${playerName(side, slot)}</span><b class="lu-r"></b></li>`).join('')}</ol>`;

  main.innerHTML = `<div class="match-live wide">
    <div class="scoreboard">
      <div class="sb-team">${avatarHTML(m.home.name, m.home.avatar, 'av av-rank')}<b>${who(m.home.name)}</b><span class="opp-ovr">${m.home.ovr}</span></div>
      <div class="sb-mid"><div class="sb-kind">${m.kind === 'ranked' ? `⚔️ ${t('ranked.short')}` : m.kind === 'live' ? `📡 ${t('live.short')}` : `🎮 ${t('unranked.short')}`}</div><div class="sb-score"><span id="s0">0</span> – <span id="s1">0</span></div><div class="sb-clock" id="clock">0'</div></div>
      <div class="sb-team">${m.away.bot ? `${BOT_AV}<b>${esc(m.away.name)}</b>` : `${avatarHTML(m.away.name, m.away.avatar, 'av av-rank')}<b>${who(m.away.name)}</b>`}<span class="opp-ovr">${m.away.ovr}</span></div>
    </div>
    ${m.away.bot ? `<div class="vs-bot-banner">🤖 ${m.away.tier ? t('match.vsBotTier', { r: t(`rank.${m.away.tier}`) }) : t('match.vsBot')}</div>` : ''}
    <div class="ml-grid">
      <div class="ml-side">${lineup(0)}</div>
      <div class="ml-pitch">${pitchSVG(tl, nums)}<div class="goal-pop" id="goal-pop"></div></div>
      <div class="ml-side">${lineup(1)}</div>
    </div>
    <div class="sb-bar"><i id="progress"></i></div>
    <div class="row-actions match-actions">
      <button class="btn" type="button" id="skip">⏭ ${t('match.skip')}</button>
    </div>
    <ol class="match-feed" id="feed"></ol>
  </div>`;

  const svg = main.querySelector('.pitch-svg');
  const feed = main.querySelector('#feed');
  const pop = main.querySelector('#goal-pop');
  const score = [0, 1].map(() => 0);
  let shown = 0;
  let halftime = false;
  let done = false;
  // Match en direct : les deux joueurs se calent sur l'heure du serveur et le même coup d'envoi.
  // Sinon : le match démarre à l'ouverture de la page.
  const live = m.kind === 'live' && m.startAt;
  const offset = live ? m.now - Date.now() : 0;
  const t0 = performance.now();
  const elapsed = () => (live ? (Date.now() + offset - m.startAt) / 1000 : (performance.now() - t0) / 1000);

  function paintRatings() {
    main.querySelectorAll('.lineup li').forEach(li => {
      const v = rating[li.dataset.side][li.dataset.slot];
      const b = li.querySelector('.lu-r');
      b.textContent = v.toFixed(1).replace('.', getLang() === 'fr' ? ',' : '.');
      b.className = `lu-r ${v >= 7.5 ? 'top' : v >= 6.5 ? 'good' : v < 5.5 ? 'low' : ''}`;
    });
  }
  paintRatings();

  function push(e, live) {
    const li = document.createElement('li');
    li.className = `ev ev-${e.type} side-${e.side}`;
    li.innerHTML = `<span class="ev-min">${e.min}'</span><span class="ev-txt">${line(e)}</span>`;
    feed.prepend(li);
    rate(e);
    paintRatings();
    const row = main.querySelector(`.lineup li[data-side="${e.side}"][data-slot="${e.p}"]`);
    if (row && live) { row.classList.remove('lu-flash'); void row.offsetWidth; row.classList.add('lu-flash'); }
    if (e.type === 'goal') {
      score[e.side] += 1;
      main.querySelector(`#s${e.side}`).textContent = score[e.side];
      main.querySelector('.scoreboard').classList.remove('goal-0', 'goal-1');
      void main.offsetWidth; // (relance l'animation du but)
      main.querySelector('.scoreboard').classList.add(`goal-${e.side}`);
      if (live) {
        pop.innerHTML = `<b>${t('match.goalPop')}</b><span>${playerName(e.side, e.p)}</span>`;
        pop.className = `goal-pop show side-${e.side}`;
        svg.querySelector(`.goal-net.goal-${1 - e.side}`)?.classList.add('shake');
        setTimeout(() => { pop.className = 'goal-pop'; svg.querySelectorAll('.goal-net').forEach(n => n.classList.remove('shake')); }, 1700);
      }
      sfx.reveal(4);
    } else if (live) sfx.click();
  }
  function marker(text) {
    const li = document.createElement('li');
    li.className = 'ev ev-mark';
    li.textContent = text;
    feed.prepend(li);
  }

  function finish() {
    if (done) return;
    done = true;
    while (shown < m.events.length) push(m.events[shown++], false);
    paintPitch(svg, tl, tl.T - 0.01);
    main.querySelector('#clock').textContent = t('match.ft');
    main.querySelector('#progress').style.width = '100%';
    marker(`${t('match.ft')} · ${m.score[0]} – ${m.score[1]}`);
    if (o === 'win') { flash(4); sfx.reveal(5); }
    const ranked = m.kind === 'ranked';
    const awaySide = m.kind === 'live' && state.user?.name === m.away.name;
    const mine = state.user?.name === m.home.name || awaySide;
    const reward = awaySide ? m.awayReward : m.reward;
    let rankLine = '';
    if (ranked && mine) {
      // (montée ou descente de rang : connue grâce aux points avant / après gardés au lancement du match)
      let move = '';
      try {
        const last = JSON.parse(store.get('pxi_ranked_last') || 'null');
        if (last && last.id === m.id) {
          const a = rankOf(last.before); const b = rankOf(last.after);
          if (rankLabel(last.before) !== rankLabel(last.after)) {
            move = `<div class="rank-move ${b.index > a.index || (b.index === a.index && b.div < a.div) ? 'up' : 'down'}">${rankBadge(last.after, { big: true })}
              <b>${t(b.index > a.index || (b.index === a.index && b.div < a.div) ? 'ranked.promoted' : 'ranked.demoted', { r: rankLabel(last.after) })}</b></div>`;
          }
        }
      } catch { /* rien à annoncer */ }
      rankLine = `<div class="ranked-result"><span class="${m.pts >= 0 ? 'up' : 'down'}">${m.pts > 0 ? '+' : ''}${m.pts} ${t('ranked.pts')}</span>
        <span>+${money(m.reward)}</span></div>${move}`;
    } else if (mine && reward !== null && reward !== undefined) {
      // Non classé et direct : ce que le match a rapporté (0 € une fois les 200 € de la journée atteints)
      rankLine = `<div class="ranked-result"><span class="up">+${money(reward)}</span></div>
        ${reward === 0 ? `<small class="dim">${t('unranked.capped')}</small>` : ''}`;
    }
    // (les € gagnés apparaissent dans la barre du haut au coup de sifflet final, pas avant)
    if (mine && reward) api('/me').catch(() => {});
    main.querySelector('.match-actions').innerHTML = `${o ? `<div class="match-result ${o}">${t(`match.result.${o}`)}</div>` : ''}${rankLine}
      ${mine ? `<button class="btn primary" type="button" id="again">${ranked ? `⚔️ ${t('ranked.again')}` : m.kind === 'live' ? `📡 ${t('live.rematch')}` : `🔁 ${t('match.again')}`}</button>` : ''}
      <a class="btn" href="#/matchs">${t('match.back')}</a>`;
  }

  // Une image toutes les ~33 ms : le terrain, le chrono, et les actions dont le tir vient de partir
  function frame() {
    if (done || !main.isConnected) return;
    const s = elapsed();
    if (s < 0) {
      // compte à rebours avant le coup d'envoi (les deux joueurs voient le même)
      paintPitch(svg, tl, 0);
      pop.innerHTML = `<b>${Math.ceil(-s)}</b><span>${t('live.kickoff')}</span>`;
      pop.className = 'goal-pop show countdown';
      setTimeout(frame, 100);
      return;
    }
    if (pop.classList.contains('countdown')) pop.className = 'goal-pop';
    paintPitch(svg, tl, Math.min(s, tl.T - 0.01));
    const minute = Math.min(90, Math.floor((s / tl.T) * 90));
    main.querySelector('#clock').textContent = `${minute}'`;
    main.querySelector('#progress').style.width = `${(minute / 90) * 100}%`;
    if (!halftime && minute >= 45) { halftime = true; marker(`${t('match.ht')} · ${score[0]} – ${score[1]}`); }
    while (shown < m.events.length && s >= tl.chances[shown].t + SHOT_S) push(m.events[shown++], true);
    if (s >= tl.T) finish();
    else setTimeout(frame, 33);
  }
  frame();

  main.addEventListener('click', e => {
    if (e.target.closest('#skip')) { finish(); return; }
    if (e.target.closest('#again')) {
      if (m.kind === 'ranked') playRanked();
      else if (m.kind === 'live') challenge(state.user?.name === m.home.name ? m.away.name : m.home.name);
      else if (m.away.bot) playBot();
      else playMatch(m.away.name);
    }
  });
}
