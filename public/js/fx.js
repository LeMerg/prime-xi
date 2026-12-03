// Effets visuels : explosions de particules, secousse, rayons de lumière, inclinaison holographique des cartes.

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const PALETTES = {
  3: ['#b061ff', '#d9b3ff', '#ffffff'],
  4: ['#ffbf1f', '#ffe08a', '#ffffff', '#ff9f1a'],
  5: ['#ff4d5e', '#ffbf1f', '#ffe7c2', '#ffffff'],
  6: ['#f6e27a', '#fff6c9', '#c99a2e', '#ffffff', '#d7ff3e'],
};

let canvas = null;
let parts = [];
let raf = 0;

function ensureCanvas() {
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.className = 'fx-canvas';
  document.body.appendChild(canvas);
  const resize = () => {
    canvas.width = innerWidth * devicePixelRatio;
    canvas.height = innerHeight * devicePixelRatio;
  };
  resize();
  addEventListener('resize', resize);
  return canvas;
}

function loop() {
  const c = ensureCanvas();
  const g = c.getContext('2d');
  const dpr = devicePixelRatio;
  g.clearRect(0, 0, c.width, c.height);
  parts = parts.filter(p => p.life > 0);
  for (const p of parts) {
    p.vy += p.grav;
    p.vx *= 0.985;
    p.vy *= 0.985;
    p.x += p.vx;
    p.y += p.vy;
    p.rot += p.vr;
    p.life -= 1;
    const a = Math.min(1, p.life / 30);
    g.save();
    g.globalAlpha = a;
    g.translate(p.x * dpr, p.y * dpr);
    g.rotate(p.rot);
    g.fillStyle = p.color;
    if (p.shape === 'star') {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = (i % 2 ? p.size * 0.4 : p.size) * dpr;
        g.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
      }
      g.fill();
    } else {
      g.fillRect((-p.size / 2) * dpr, (-p.size / 4) * dpr, p.size * dpr, (p.size / 2) * dpr);
    }
    g.restore();
  }
  raf = parts.length ? requestAnimationFrame(loop) : 0;
  if (!parts.length) g.clearRect(0, 0, c.width, c.height);
}

// Explosion de confettis/étoiles depuis un élément (ou le centre de l'écran)
export function burst(rarity, el, amount) {
  if (reduced() || rarity < 3) return;
  const colors = PALETTES[rarity];
  const box = el?.getBoundingClientRect();
  const x = box ? box.left + box.width / 2 : innerWidth / 2;
  const y = box ? box.top + box.height / 2 : innerHeight / 2;
  const n = amount ?? { 3: 40, 4: 90, 5: 150, 6: 260 }[rarity];
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const speed = (rarity >= 5 ? 6 : 4) + Math.random() * (rarity >= 5 ? 12 : 8);
    parts.push({
      x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed - 3,
      grav: 0.18, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
      size: 4 + Math.random() * (rarity >= 5 ? 9 : 6), life: 70 + Math.random() * 60,
      color: colors[Math.floor(Math.random() * colors.length)], shape: Math.random() < 0.35 ? 'star' : 'rect',
    });
  }
  if (!raf) raf = requestAnimationFrame(loop);
}

// Pluie dorée continue (GOAT)
export function goldRain(ms = 2500) {
  if (reduced()) return;
  const end = performance.now() + ms;
  const tick = () => {
    for (let i = 0; i < 6; i++) {
      parts.push({
        x: Math.random() * innerWidth, y: -10, vx: (Math.random() - 0.5) * 1.5, vy: 2 + Math.random() * 3,
        grav: 0.05, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.2, size: 4 + Math.random() * 6,
        life: 160, color: PALETTES[6][Math.floor(Math.random() * 4)], shape: Math.random() < 0.5 ? 'star' : 'rect',
      });
    }
    if (!raf) raf = requestAnimationFrame(loop);
    if (performance.now() < end) setTimeout(tick, 60);
  };
  tick();
}

export function shake(strength = 1) {
  if (reduced()) return;
  const el = document.getElementById('main');
  el.style.setProperty('--shake', `${6 * strength}px`);
  el.classList.remove('shaking');
  void el.offsetWidth;
  el.classList.add('shaking');
  setTimeout(() => el.classList.remove('shaking'), 600);
}

// Halo coloré plein écran + rayons tournants derrière la carte
export function flash(rarity) {
  const color = { 3: 'rgba(176,97,255,.35)', 4: 'rgba(255,191,31,.45)', 5: 'rgba(255,77,94,.5)', 6: 'rgba(246,226,122,.8)' }[rarity];
  if (!color) return;
  const f = document.createElement('div');
  f.className = 'flash';
  f.style.background = `radial-gradient(circle, ${color}, transparent 70%)`;
  document.body.appendChild(f);
  setTimeout(() => f.remove(), 1300);
}

// Inclinaison 3D + reflet holographique qui suit la souris sur les cartes Épique et plus
export function initTilt() {
  if (reduced() || matchMedia('(hover: none)').matches) return;
  let current = null;
  document.addEventListener('pointermove', e => {
    const card = e.target.closest?.('.card.r3, .card.r4, .card.r5, .card.r6, .card.tilt');
    if (current && current !== card) {
      current.style.removeProperty('--rx');
      current.style.removeProperty('--ry');
      current.classList.remove('tilting');
    }
    current = card;
    if (!card || card.closest('.mini-row, .feed-item, .listing, .picker, .rate')) return;
    const b = card.getBoundingClientRect();
    const px = (e.clientX - b.left) / b.width;
    const py = (e.clientY - b.top) / b.height;
    card.classList.add('tilting');
    card.style.setProperty('--rx', `${(0.5 - py) * 14}deg`);
    card.style.setProperty('--ry', `${(px - 0.5) * 16}deg`);
    card.style.setProperty('--mx', `${px * 100}%`);
    card.style.setProperty('--my', `${py * 100}%`);
  }, { passive: true });
}
