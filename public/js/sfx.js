// Effets sonores synthétisés avec la Web Audio API : aucun fichier audio, donc aucun droit à gérer.
import { store } from './core.js';

let ctx = null;
let master = null;
let muted = store.get('pxi_sound') === 'off';

function audio() {
  if (muted) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  store.set('pxi_sound', m ? 'off' : 'on');
}

function tone(freq, { at = 0, dur = 0.2, type = 'sine', vol = 0.3, to = null, attack = 0.005, filter = null } = {}) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o.connect(g);
  if (filter) {
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filter;
    node = g.connect(f);
  }
  node.connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise({ at = 0, dur = 0.3, vol = 0.25, from = 6000, to = 600, type = 'bandpass', q = 0.8 } = {}) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const len = Math.ceil(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

const NOTE = n => 440 * 2 ** ((n - 69) / 12); // numéro MIDI -> Hz

function chord(notes, opts) { notes.forEach(n => tone(NOTE(n), opts)); }

export const sfx = {
  click() { tone(900, { dur: 0.05, type: 'triangle', vol: 0.08 }); },
  hover() { tone(1400, { dur: 0.03, type: 'sine', vol: 0.03 }); },
  shake() { noise({ dur: 0.18, vol: 0.12, from: 2500, to: 1200 }); tone(110, { dur: 0.12, type: 'sine', vol: 0.15 }); },
  tear() {
    noise({ dur: 0.45, vol: 0.35, from: 7000, to: 900, q: 0.6 });
    tone(180, { dur: 0.25, type: 'triangle', vol: 0.12, to: 60 });
  },
  rip() { noise({ dur: 0.06, vol: 0.16, from: 6000 + Math.random() * 2000, to: 2500, q: 1.5 }); },
  whoosh(at = 0) { noise({ at, dur: 0.22, vol: 0.12, from: 800, to: 4000, q: 1.2 }); },
  // Feuille de papier qui tourne : froissement qui monte, puis petit claquement en retombant
  page() {
    noise({ dur: 0.45, vol: 0.07, from: 1800, to: 5200, q: 0.6 });
    noise({ at: 0.55, dur: 0.08, vol: 0.12, from: 2600, to: 900, q: 1 });
  },
  flip(at = 0) {
    noise({ at, dur: 0.07, vol: 0.18, from: 5000, to: 2000, q: 2 });
    tone(520, { at, dur: 0.06, type: 'triangle', vol: 0.06 });
  },
  // Son de révélation, de plus en plus grand selon la rareté
  reveal(r, at = 0) {
    const o = { at, type: 'triangle' };
    if (r <= 0) tone(NOTE(72), { ...o, dur: 0.18, vol: 0.08 });
    else if (r === 1) tone(NOTE(76), { ...o, dur: 0.2, vol: 0.1 });
    else if (r === 2) { tone(NOTE(76), { ...o, dur: 0.18, vol: 0.1 }); tone(NOTE(83), { ...o, at: at + 0.07, dur: 0.25, vol: 0.1 }); }
    else if (r === 3) {
      [72, 76, 79, 84].forEach((n, i) => tone(NOTE(n), { ...o, at: at + i * 0.06, dur: 0.35, vol: 0.12 }));
    } else if (r === 4) {
      [67, 72, 76, 79, 84, 88].forEach((n, i) => tone(NOTE(n), { at: at + i * 0.055, dur: 0.6, type: 'triangle', vol: 0.12 }));
      chord([60, 64, 67, 72], { at: at + 0.33, dur: 1.1, type: 'sawtooth', vol: 0.05, filter: 1800, attack: 0.04 });
      noise({ at: at + 0.3, dur: 0.8, vol: 0.06, from: 9000, to: 5000, type: 'highpass' });
    } else if (r === 5) {
      tone(55, { at, dur: 0.9, type: 'sine', vol: 0.45, to: 40 });             // timbale
      noise({ at, dur: 0.5, vol: 0.18, from: 300, to: 80, type: 'lowpass' });
      chord([55, 62, 67], { at: at + 0.05, dur: 0.35, type: 'sawtooth', vol: 0.07, filter: 2200, attack: 0.02 });
      chord([60, 67, 72, 76], { at: at + 0.4, dur: 1.6, type: 'sawtooth', vol: 0.07, filter: 2600, attack: 0.03 });
      [84, 88, 91, 96].forEach((n, i) => tone(NOTE(n), { at: at + 0.45 + i * 0.07, dur: 0.9, type: 'sine', vol: 0.06 }));
    } else {
      // GOAT : grondement, montée, accord majeur éclatant et cloches
      tone(40, { at, dur: 1.8, type: 'sine', vol: 0.5, to: 30 });
      noise({ at, dur: 1.2, vol: 0.2, from: 200, to: 3000, type: 'lowpass' });
      chord([48, 55, 60, 64, 67, 72], { at: at + 0.9, dur: 2.6, type: 'sawtooth', vol: 0.06, filter: 3000, attack: 0.08 });
      chord([72, 76, 79, 84], { at: at + 0.9, dur: 2.4, type: 'triangle', vol: 0.08, attack: 0.02 });
      [96, 100, 103, 108, 103, 108, 112].forEach((n, i) =>
        tone(NOTE(n), { at: at + 1 + i * 0.09, dur: 1.2, type: 'sine', vol: 0.05 }));
      noise({ at: at + 0.9, dur: 2, vol: 0.06, from: 10000, to: 6000, type: 'highpass' });
    }
  },
  coin() { tone(NOTE(88), { dur: 0.09, type: 'square', vol: 0.05 }); tone(NOTE(95), { at: 0.08, dur: 0.25, type: 'square', vol: 0.05 }); },
  error() { tone(220, { dur: 0.18, type: 'square', vol: 0.05, to: 160 }); },
};
