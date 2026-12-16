// Симуляція одного проходження рівня — БЕЗ малювання, звуку і DOM.
//
// Той самий файл працює і в браузері (гра), і на сервері (Supabase Edge Function перепрограє
// запис натискань і сам рахує бали — так бали неможливо підробити).
//
// Детермінізм: фіксований крок C.TICK, лише +, *, min/max/abs і Math.imul у генераторі рівня.
// Жодних Math.random / Math.exp / Math.sin тут не можна: у різних браузерах вони можуть
// давати різні останні біти, і сервер не повторить гру.
import { CONFIG as C, LEVELS } from './config.js';
import { buildLevel } from './level.js';

// 1 - Math.exp(-12 * C.TICK) для TICK = 1/120, записано числом заради детермінізму.
const CAM_LERP = 0.09516258196404048;
const DT = C.TICK;

// Межі висоти екрана (у логічних пікселях), які сервер приймає.
export const VIEW_H_MIN = 400;
export const VIEW_H_MAX = 1000;
// Найдовша спроба (тиків), яку сервер погодиться перепрограти: 5 хв.
export const MAX_TICKS = 120 * 60 * 5;

export function createSim(levelIndex, viewH) {
  const level = buildLevel(LEVELS[levelIndex]);
  return {
    levelIndex,
    level,
    viewH,
    tick: 0, // скільки кроків зроблено в стані playing
    status: 'ready', // ready | playing | fail | complete
    coins: 0,
    bestHeight: 0,
    camY: -viewH + 140,
    player: {
      x: C.VIEW_W / 2 - C.PLAYER_W / 2,
      y: -C.PLAYER_H,
      w: C.PLAYER_W,
      h: C.PLAYER_H,
      vx: 0,
      vy: 0,
      squash: 0,
      face: 1,
    },
    events: [], // jump | spring | break | coin | fail | complete — гра забирає їх для звуку
  };
}

export function begin(s) {
  if (s.status !== 'ready') return;
  s.status = 'playing';
  s.player.vy = -C.JUMP_V;
}

function overlapX(px, pw, x, w) {
  // з урахуванням "загортання" екрана по горизонталі
  for (const off of [0, C.VIEW_W, -C.VIEW_W]) {
    if (px + off + pw - C.FOOT_INSET > x && px + off + C.FOOT_INSET < x + w) return true;
  }
  return false;
}

// Один крок фізики. axis: -1 | 0 | 1.
export function step(s, axis) {
  const playing = s.status === 'playing';
  if (playing) s.tick++;
  const p = s.player;
  const level = s.level;

  // Горизонталь
  if (axis) {
    p.vx += axis * C.MOVE_ACCEL * DT;
    p.face = axis;
  } else {
    const f = C.MOVE_FRICTION * DT;
    p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
  }
  p.vx = Math.max(-C.MOVE_MAX, Math.min(C.MOVE_MAX, p.vx));

  // Вертикаль
  p.vy = Math.min(p.vy + C.GRAVITY * DT, C.MAX_FALL);
  const prevBottom = p.y + p.h;
  p.x += p.vx * DT;
  p.y += p.vy * DT;

  // Загортання: вийшов за лівий край — з'явився справа
  const cx = p.x + p.w / 2;
  if (cx < 0) p.x += C.VIEW_W;
  else if (cx > C.VIEW_W) p.x -= C.VIEW_W;

  // Платформи
  for (const pl of level.platforms) {
    if (pl.type === 'moving') {
      pl.x += pl.vx * DT;
      if (pl.x < 0) { pl.x = 0; pl.vx = Math.abs(pl.vx); }
      if (pl.x + pl.w > C.VIEW_W) { pl.x = C.VIEW_W - pl.w; pl.vx = -Math.abs(pl.vx); }
    }
    if (pl.broken) {
      pl.fall = (pl.fall || 0) + C.GRAVITY * DT;
      pl.y += pl.fall * DT;
    }
    if (pl.spring && pl.spring.t > 0) pl.spring.t -= DT;
  }

  // Приземлення — лише під час падіння і лише якщо ноги перетнули верх платформи цього кроку
  if (p.vy > 0) {
    const bottom = p.y + p.h;
    for (const pl of level.platforms) {
      if (pl.broken) continue;
      if (prevBottom <= pl.y && bottom >= pl.y && overlapX(p.x, p.w, pl.x, pl.w)) {
        land(s, pl);
        break;
      }
    }
  }

  // Монетки
  const pcx = p.x + p.w / 2;
  const pcy = p.y + p.h / 2;
  for (const c of level.coins) {
    if (c.taken) continue;
    const dx = Math.abs(pcx - c.x);
    const dy = Math.abs(pcy - c.y);
    if (dx < p.w / 2 + C.COIN_R - 4 && dy < p.h / 2 + C.COIN_R - 4) {
      c.taken = true;
      // монетки рахуються лише поки йде гра (після фінішу персонаж ще підстрибує)
      if (s.status === 'playing') s.coins++;
      s.events.push('coin');
    }
  }

  if (p.squash > 0) p.squash -= DT;

  // Камера: лише вгору ("храповик"), з експоненційним згладжуванням
  const target = Math.max(p.y - s.viewH * C.CAMERA_ANCHOR, level.finishY - s.viewH * 0.35);
  if (target < s.camY) s.camY += (target - s.camY) * CAM_LERP;

  const h = -p.y;
  if (h > s.bestHeight) s.bestHeight = h;

  if (s.status === 'playing' && p.y > s.camY + s.viewH + 40) {
    s.status = 'fail';
    s.events.push('fail');
  }
}

function land(s, pl) {
  const p = s.player;
  if (pl.type === 'break') {
    pl.broken = true;
    s.events.push('break');
    return; // від платформи, що ламається, не відскакуємо
  }
  p.y = pl.y - p.h;
  p.squash = 0.18;

  if (pl.type === 'finish') {
    p.vy = -C.JUMP_V * 0.6;
    if (s.status === 'playing') {
      s.status = 'complete';
      s.events.push('complete');
    }
    return;
  }

  const sp = pl.spring;
  if (sp && p.x + p.w - C.FOOT_INSET > pl.x + sp.ox && p.x + C.FOOT_INSET < pl.x + sp.ox + sp.w) {
    p.vy = -C.SPRING_V;
    sp.t = 0.25;
    s.events.push('spring');
  } else {
    p.vy = -C.JUMP_V;
    s.events.push('jump');
  }
}

export function progress(s) {
  return Math.max(0, Math.min(1, s.bestHeight / s.level.height));
}

// ---------- Запис і перепрогравання ----------
// Запис спроби: { lv, vh, ticks, inp: [[tick, axis], ...] } — лише моменти, коли напрям змінився.

export function createRecorder(levelIndex, viewH) {
  return { lv: levelIndex, vh: viewH, ticks: 0, inp: [], _last: 0 };
}

// Викликати ПЕРЕД step(), з тим самим axis.
export function record(rec, s, axis) {
  if (s.status !== 'playing') return;
  if (axis !== rec._last) {
    rec.inp.push([s.tick, axis]);
    rec._last = axis;
  }
}

export function finishRecord(rec, s) {
  rec.ticks = s.tick;
  return { lv: rec.lv, vh: rec.vh, ticks: rec.ticks, inp: rec.inp };
}

// Сервер: програє запис і повертає, чим закінчилось. Будь-яке невідповідність — помилка.
export function replay(att) {
  if (!att || typeof att !== 'object') throw new Error('bad attempt');
  const { lv, vh, ticks, inp } = att;
  if (!Number.isInteger(lv) || lv < 0 || lv >= LEVELS.length) throw new Error('bad level');
  if (typeof vh !== 'number' || !(vh >= VIEW_H_MIN && vh <= VIEW_H_MAX)) throw new Error('bad view');
  if (!Number.isInteger(ticks) || ticks < 1 || ticks > MAX_TICKS) throw new Error('bad ticks');
  if (!Array.isArray(inp) || inp.length > ticks + 1) throw new Error('bad inputs');
  let prevTick = -1;
  for (const e of inp) {
    if (!Array.isArray(e) || e.length !== 2) throw new Error('bad input');
    const [tk, ax] = e;
    if (!Number.isInteger(tk) || tk <= prevTick || tk >= ticks) throw new Error('bad input tick');
    if (ax !== -1 && ax !== 0 && ax !== 1) throw new Error('bad axis');
    prevTick = tk;
  }

  const s = createSim(lv, vh);
  begin(s);
  let i = 0;
  let axis = 0;
  while (s.status === 'playing' && s.tick < ticks) {
    while (i < inp.length && inp[i][0] <= s.tick) axis = inp[i++][1];
    step(s, axis);
  }
  return { lv, status: s.status, ticks: s.tick, coins: s.coins, coinsTotal: s.level.coins.length };
}
