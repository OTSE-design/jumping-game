// Тимчасові звуки, синтезовані через WebAudio (нуль файлів для завантаження).
// Коли будуть фінальні звуки — замініть функції в sfx на відтворення файлів.
import { store } from './storage.js';

let ctx = null;
let muted = store.get('muted', false);

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Браузери дозволяють звук тільки після дотику — викликаємо на першому pointerdown.
export function unlockAudio() {
  ac();
}

export function isMuted() {
  return muted;
}

export function toggleMuted() {
  muted = !muted;
  store.set('muted', muted);
  return muted;
}

function tone(freq, dur, { type = 'square', vol = 0.06, to = null, delay = 0 } = {}) {
  if (muted) return;
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  // м'яка атака 6 мс: без "клацання" на початку звуку
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  // стрибок звучить кожні пів секунди: м'яка синусоїда, тихо і щоразу трохи інакше, щоб не набрид
  jump: () => {
    const k = 0.95 + Math.random() * 0.1;
    tone(400 * k, 0.11, { type: 'sine', to: 600 * k, vol: 0.05 });
  },
  spring: () => tone(320, 0.3, { type: 'triangle', to: 1300, vol: 0.08 }),
  break: () => tone(180, 0.18, { type: 'sawtooth', to: 60, vol: 0.05 }),
  // combo — скільки зірок поспіль: кожна наступна на півтону вище (до +7)
  coin: (combo = 0) => {
    const k = 2 ** (combo / 12);
    tone(988 * k, 0.07, { type: 'triangle', vol: 0.06 });
    tone(1319 * k, 0.12, { type: 'triangle', vol: 0.06, delay: 0.06 });
  },
  fail: () => tone(420, 0.45, { type: 'triangle', to: 110, vol: 0.07 }),
  complete: () => {
    [523, 659, 784, 1047].forEach((f, i) =>
      tone(f, 0.16, { type: 'triangle', vol: 0.07, delay: i * 0.1 }),
    );
  },
};
