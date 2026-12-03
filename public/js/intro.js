// Présentation du jeu à la première visite : quelques diapos, puis on joue.
import { t } from './i18n.js';
import { state, store } from './core.js';
import { sfx } from './sfx.js';

const SLIDES = ['start', 'packs', 'rarity', 'albums', 'market', 'friends'];

export const needsIntro = () => store.get('pxi_intro') !== '1';

export function showIntro(onDone) {
  let k = 0;
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  const rarities = () => `<div class="intro-rar">${[0, 1, 2, 3, 4, 5, 6].map(r =>
    `<span style="--rc:var(--r${r})">${t(`rarity.${r}`)}</span>`).join('')}</div>`;

  function paint() {
    const id = SLIDES[k];
    const last = k === SLIDES.length - 1;
    wrap.innerHTML = `<div class="modal intro" role="dialog" aria-modal="true" aria-labelledby="in-title">
      <div class="intro-ico">${t(`intro.${id}.ico`)}</div>
      <h2 id="in-title" class="h-display">${t(`intro.${id}.title`, { n: state.config.stockMax })}</h2>
      <div class="intro-body">${t(`intro.${id}.body`, { n: state.config.stockMax, pity: state.config.pity })}</div>
      ${id === 'rarity' ? rarities() : ''}
      <div class="intro-dots">${SLIDES.map((_, i) => `<i class="${i === k ? 'on' : ''}"></i>`).join('')}</div>
      <div class="row-actions intro-actions">
        ${k ? `<button class="btn ghost" id="in-prev" type="button">‹ ${t('intro.prev')}</button>` : `<button class="btn ghost" id="in-skip" type="button">${t('intro.skip')}</button>`}
        <button class="btn primary big-btn" id="in-next" type="button">${last ? t('intro.go') : `${t('intro.next')} ›`}</button>
      </div>
    </div>`;
  }

  const close = () => {
    store.set('pxi_intro', '1');
    wrap.remove();
    document.body.classList.remove('modal-open');
    document.removeEventListener('keydown', onKey);
    onDone?.();
  };
  const go = dir => {
    const n = k + dir;
    if (n >= SLIDES.length) { sfx.coin(); close(); return; }
    if (n < 0) return;
    k = n;
    sfx.click();
    paint();
  };
  const onKey = e => {
    if (e.key === 'ArrowRight' || e.key === 'Enter') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  };

  paint();
  document.body.appendChild(wrap);
  document.body.classList.add('modal-open');
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', e => {
    if (e.target.closest('#in-next')) go(1);
    else if (e.target.closest('#in-prev')) go(-1);
    else if (e.target.closest('#in-skip')) close();
  });
  // Glisser pour changer de diapo (téléphone)
  let x0 = null;
  wrap.addEventListener('pointerdown', e => { x0 = e.clientX; });
  wrap.addEventListener('pointerup', e => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
  });
}
