// Podium des 3 premiers d'un classement : le 1er au centre et plus haut que tout le monde, le 2e à gauche, le 3e à droite.
// players : déjà triés ; stat(p) : ce qu'on affiche sous le pseudo (HTML) ; extra(p) : un badge en plus (facultatif)
import { state, avatarHTML, who } from './core.js';

export function podiumHTML(players, stat, extra = () => '') {
  const top = players.slice(0, 3);
  if (!top.length) return '';
  // Ordre à l'écran : 2e, 1er, 3e
  const order = [top[1], top[0], top[2]].map((p, k) => (p ? { p, place: [2, 1, 3][k] } : null)).filter(Boolean);
  return `<div class="podium">${order.map(({ p, place }) => `<div class="pod pod-${place}${p.name === state.user?.name ? ' me' : ''}">
      <div class="pod-who">
        ${place === 1 ? '<span class="pod-crown" aria-hidden="true">👑</span>' : ''}
        ${avatarHTML(p.name, p.avatar, 'av pod-av')}
        <b class="pod-name">${who(p.name)}</b>
        ${extra(p)}
        <span class="pod-stat">${stat(p)}</span>
      </div>
      <div class="pod-step"><span>${place}</span></div>
    </div>`).join('')}</div>`;
}
