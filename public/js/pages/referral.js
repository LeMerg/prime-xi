// Parrainage : son lien, les paliers à débloquer selon le nombre de filleuls, et la liste des filleuls
import { t, fmt, money } from '../i18n.js';
import { api, esc, toast, avatarHTML, who, ago } from '../core.js';
import { sfx } from '../sfx.js';
import { burst } from '../fx.js';

export async function referralPage(main) {
  let r;
  let busy = false;

  function render() {
    const link = `${location.origin}/i/${r.code}`;
    const next = r.milestones.find(m => !m.done);
    const top = r.milestones[r.milestones.length - 1].n;
    main.innerHTML = `<section class="ref-hero">
        <div class="kicker">${t('ref.title')}</div>
        <h1 class="h-display">${t('ref.headline')}</h1>
        <div class="ref-link">
          <input class="input grow" id="ref-link" value="${esc(link)}" readonly aria-label="${t('ref.title')}">
          <button class="btn primary" id="ref-copy" type="button">📋 ${t('ref.copy')}</button>
          ${navigator.share ? `<button class="btn" id="ref-share" type="button">↗ ${t('ref.share')}</button>` : ''}
        </div>
      </section>

      <section class="ref-steps">
        <div class="panel"><span class="ref-num">1</span><h3>${t('ref.step1')}</h3></div>
        <div class="panel"><span class="ref-num">2</span><h3>${t('ref.step2')}</h3></div>
        <div class="panel"><span class="ref-num">3</span><h3>${t('ref.step3', { a: r.reward.referrer, b: r.reward.referee })}</h3></div>
      </section>

      <div class="stats">
        <div class="panel stat"><b>${fmt(r.validated)}</b><small>${t('ref.validated')}</small></div>
        <div class="panel stat"><b>${fmt(r.pending)}</b><small>${t('ref.pendingLbl')}</small></div>
        <div class="panel stat"><b>${fmt(r.validated * r.reward.referrer)} 🎴</b><small>${t('ref.earned')}</small></div>
      </div>

      <section class="section">
        <h2 class="h-display">${t('ref.tiers')}</h2>
        <div class="ref-track"><div class="ref-fill" style="width:${Math.min(100, (r.validated / top) * 100)}%"></div></div>
        <div class="ref-tiers">${r.milestones.map(m => `<div class="ref-tier ${m.claimed ? 'claimed' : m.done ? 'ready' : ''}${m === next ? ' next' : ''}">
          <span class="ref-goal">${m.n}</span><small>${t(m.n > 1 ? 'ref.friendsN' : 'ref.friends1', { n: m.n })}</small>
          <b>+${money(m.coins)}</b><b class="rw-pack">+${m.packs} 🎴</b>
          ${m.claimed ? `<span class="badge">✔</span>`
            : `<button class="btn small ${m.done ? 'primary' : ''}" data-tier="${m.n}" ${m.done ? '' : 'disabled'}>${t('mis.claim')}</button>`}
        </div>`).join('')}</div>
      </section>

      ${r.filleuls.length ? `<section class="section"><h2 class="h-display">${t('ref.list')}</h2>
        <div class="friend-grid">${r.filleuls.map(f => `<div class="friend-card">
          ${avatarHTML(f.name, f.avatar, 'av av-rank')}
          <div class="fc-main"><b>${who(f.name)}</b><small>${ago(f.since)}</small></div>
          <span class="badge ${f.validated ? 'ok' : f.refused ? 'bad' : ''}">${f.validated ? `✔ ${t('ref.ok')}` : f.refused ? `✕ ${t('ref.refused')}` : t('ref.wait')}</span>
        </div>`).join('')}</div></section>` : ''}`;
  }

  main.addEventListener('click', async e => {
    if (e.target.closest('#ref-copy')) {
      const v = main.querySelector('#ref-link').value;
      navigator.clipboard?.writeText(v).then(() => { sfx.click(); toast(t('ref.copied')); }, () => main.querySelector('#ref-link').select());
      return;
    }
    if (e.target.closest('#ref-share')) {
      navigator.share({ title: 'Prime XI', text: t('ref.shareText'), url: main.querySelector('#ref-link').value }).catch(() => {});
      return;
    }
    const tier = e.target.closest('[data-tier]');
    if (!tier || busy) return;
    busy = true;
    tier.disabled = true;
    try {
      const res = await api('/referrals/claim', { method: 'POST', body: { n: Number(tier.dataset.tier) } });
      sfx.coin();
      burst(5, tier, 50);
      toast(t('mis.gained', { c: money(res.coins), p: res.packs }));
      r = await api('/referrals');
      render();
    } catch (err) { toast(err.message, true); tier.disabled = false; }
    busy = false;
  });

  main.innerHTML = '<div class="loading"><div class="ball"></div></div>';
  r = await api('/referrals');
  render();
}
