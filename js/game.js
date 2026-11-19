import { CONFIG as C, LEVELS, SPRITES, COLORS } from './config.js';
import { buildLevel } from './level.js';
import { t, toggleLang, applyI18n } from './i18n.js';
import { sfx, unlockAudio, isMuted, toggleMuted } from './audio.js';
import { track, sourceParams } from './analytics.js';
import { renderPrize } from './prize.js';
import { store } from './storage.js';

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const hud = $('hud');
const hudLevel = $('hud-level');
const hudCoins = $('hud-coins');
const hudProgress = $('hud-progress-fill');

const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// ---------- Спрайти (необов'язкові) ----------
const images = {};
for (const [key, src] of Object.entries(SPRITES)) {
  if (!src) continue;
  const img = new Image();
  img.onload = () => (images[key] = img);
  img.src = src;
}

// ---------- Екрани (стек екранів: видимий лише один оверлей) ----------
const screens = ['menu', 'levels', 'ready', 'pause', 'fail', 'complete', 'win'];
function showScreen(name) {
  for (const s of screens) $(`screen-${s}`).hidden = s !== name;
  hud.hidden = !['ready', 'playing', 'pause'].includes(name) && name !== null;
}

// ---------- Прогрес ----------
let unlocked = Math.min(store.get('unlocked', 1), LEVELS.length);
const completed = new Set(store.get('completed', []));

// ---------- Стан гри ----------
let state = 'menu'; // menu | ready | playing | paused | fail | complete | win
let levelIndex = 0;
let level = null;
let player = null;
let camY = 0;
let viewH = 640;
let scale = 1;
let coinsTaken = 0;
let bestHeight = 0;
let shake = 0; // "травма" 0..1 (game-feel): зсув = travma²
let time = 0;

function resetLevel(i) {
  levelIndex = i;
  const def = LEVELS[i];
  level = buildLevel(def);
  player = {
    x: C.VIEW_W / 2 - C.PLAYER_W / 2,
    y: -C.PLAYER_H,
    w: C.PLAYER_W,
    h: C.PLAYER_H,
    vx: 0,
    vy: 0,
    squash: 0, // таймер анімації приземлення
    face: 1,
  };
  camY = -viewH + 140;
  coinsTaken = 0;
  bestHeight = 0;
  shake = 0;
  hudLevel.textContent = `${t('level')} ${i + 1}/${LEVELS.length}`;
  updateHud();
}

function startLevel(i) {
  resetLevel(i);
  state = 'ready';
  showScreen('ready');
  $('ready-hint-keys').hidden = matchMedia('(pointer: coarse)').matches;
  track('level_start', { level: i + 1 });
}

function beginPlay() {
  if (state !== 'ready') return;
  state = 'playing';
  showScreen(null);
  hud.hidden = false;
  player.vy = -C.JUMP_V;
}

function failLevel() {
  state = 'fail';
  sfx.fail();
  if (!reduceMotion) shake = 0.6;
  const p = Math.floor(progress() * 100);
  $('fail-text').textContent = t('failText', { p });
  track('level_fail', { level: levelIndex + 1, progress: p });
  setTimeout(() => state === 'fail' && showScreen('fail'), 350);
}

function completeLevel() {
  state = 'complete';
  sfx.complete();
  navigator.vibrate?.(30);
  completed.add(levelIndex + 1);
  store.set('completed', [...completed]);
  if (levelIndex + 2 > unlocked) {
    unlocked = Math.min(levelIndex + 2, LEVELS.length);
    store.set('unlocked', unlocked);
  }
  track('level_complete', { level: levelIndex + 1, coins: coinsTaken });

  if (levelIndex === LEVELS.length - 1) {
    track('game_complete', {});
    setTimeout(() => {
      state = 'win';
      renderPrize($('prize'));
      showScreen('win');
    }, 600);
  } else {
    $('complete-title').textContent = t('completeTitle', { n: levelIndex + 1 });
    $('complete-coins').textContent = t('coins', { c: coinsTaken });
    setTimeout(() => showScreen('complete'), 500);
  }
}

function progress() {
  return Math.max(0, Math.min(1, bestHeight / level.height));
}

function updateHud() {
  hudCoins.textContent = `● ${coinsTaken}`;
  hudProgress.style.transform = `scaleY(${progress()})`;
}

// ---------- Введення (дії, а не клавіші — input-systems) ----------
const pointers = new Map(); // pointerId -> -1 | 1
const keys = { left: false, right: false };

function sideOf(clientX) {
  const r = canvas.getBoundingClientRect();
  return clientX < r.left + r.width / 2 ? -1 : 1;
}
const DEBUG = new URLSearchParams(location.search).has('debug');
const TIME_SCALE = DEBUG ? Number(new URLSearchParams(location.search).get('speed')) || 1 : 1;
let botAxis = null; // керування ботом у тестах (?debug)

function moveAxis() {
  if (botAxis !== null) return botAxis;
  let dir = 0;
  for (const v of pointers.values()) dir = v; // останній дотик перемагає
  if (keys.left && !keys.right) dir = -1;
  if (keys.right && !keys.left) dir = 1;
  return dir;
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  pointers.delete(e.pointerId);
  pointers.set(e.pointerId, sideOf(e.clientX));
});
canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, sideOf(e.clientX));
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
  canvas.addEventListener(ev, (e) => pointers.delete(e.pointerId));
}
// Екран "Торкнись, щоб почати" лежить поверх canvas — запускаємо гру з нього і одразу ж беремо напрямок.
$('screen-ready').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockAudio();
  beginPlay();
  pointers.set(e.pointerId, sideOf(e.clientX));
});
window.addEventListener('pointerup', (e) => pointers.delete(e.pointerId));
window.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
window.addEventListener('keydown', (e) => {
  if (KEYMAP[e.code]) {
    keys[KEYMAP[e.code]] = true;
    if (state === 'ready') beginPlay();
    e.preventDefault();
  } else if ((e.code === 'Space' || e.code === 'Enter') && state === 'ready') {
    beginPlay();
  } else if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'playing') pause();
    else if (state === 'paused') resume();
  }
});
window.addEventListener('keyup', (e) => {
  if (KEYMAP[e.code]) keys[KEYMAP[e.code]] = false;
});

function pause() {
  if (state !== 'playing') return;
  state = 'paused';
  pointers.clear();
  showScreen('pause');
}
function resume() {
  if (state !== 'paused') return;
  state = 'playing';
  showScreen(null);
  hud.hidden = false;
  last = performance.now();
}
document.addEventListener('visibilitychange', () => document.hidden && pause());

// ---------- Фізика (фіксований крок) ----------
function overlapX(px, pw, x, w) {
  // з урахуванням "загортання" екрана по горизонталі
  for (const off of [0, C.VIEW_W, -C.VIEW_W]) {
    if (px + off + pw - C.FOOT_INSET > x && px + off + C.FOOT_INSET < x + w) return true;
  }
  return false;
}

function step(dt) {
  time += dt;
  const p = player;

  // Горизонталь
  const dir = moveAxis();
  if (dir) {
    p.vx += dir * C.MOVE_ACCEL * dt;
    p.face = dir;
  } else {
    const f = C.MOVE_FRICTION * dt;
    p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
  }
  p.vx = Math.max(-C.MOVE_MAX, Math.min(C.MOVE_MAX, p.vx));

  // Вертикаль
  p.vy = Math.min(p.vy + C.GRAVITY * dt, C.MAX_FALL);
  const prevBottom = p.y + p.h;
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  // Загортання: вийшов за лівий край — з'явився справа
  const cx = p.x + p.w / 2;
  if (cx < 0) p.x += C.VIEW_W;
  else if (cx > C.VIEW_W) p.x -= C.VIEW_W;

  // Платформи
  for (const pl of level.platforms) {
    if (pl.type === 'moving') {
      pl.x += pl.vx * dt;
      if (pl.x < 0) { pl.x = 0; pl.vx = Math.abs(pl.vx); }
      if (pl.x + pl.w > C.VIEW_W) { pl.x = C.VIEW_W - pl.w; pl.vx = -Math.abs(pl.vx); }
    }
    if (pl.broken) {
      pl.fall = (pl.fall || 0) + C.GRAVITY * dt;
      pl.y += pl.fall * dt;
    }
    if (pl.spring && pl.spring.t > 0) pl.spring.t -= dt;
  }

  // Приземлення — лише під час падіння і лише якщо ноги перетнули верх платформи цього кроку
  if (p.vy > 0) {
    const bottom = p.y + p.h;
    for (const pl of level.platforms) {
      if (pl.broken) continue;
      if (prevBottom <= pl.y && bottom >= pl.y && overlapX(p.x, p.w, pl.x, pl.w)) {
        land(pl);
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
      coinsTaken++;
      sfx.coin();
    }
  }

  if (p.squash > 0) p.squash -= dt;

  // Камера: лише вгору ("храповик"), з експоненційним згладжуванням (camera-systems)
  const target = Math.max(p.y - viewH * C.CAMERA_ANCHOR, level.finishY - viewH * 0.35);
  if (target < camY) camY += (target - camY) * (1 - Math.exp(-12 * dt));

  const h = -p.y;
  if (h > bestHeight) bestHeight = h;

  if (state === 'playing' && p.y > camY + viewH + 40) failLevel();
}

function land(pl) {
  const p = player;
  if (pl.type === 'break') {
    pl.broken = true;
    sfx.break();
    return; // від платформи, що ламається, не відскакуємо
  }
  p.y = pl.y - p.h;
  p.squash = 0.18;

  if (pl.type === 'finish') {
    p.vy = -C.JUMP_V * 0.6;
    if (state === 'playing') completeLevel();
    return;
  }

  const s = pl.spring;
  if (s && p.x + p.w - C.FOOT_INSET > pl.x + s.ox && p.x + C.FOOT_INSET < pl.x + s.ox + s.w) {
    p.vy = -C.SPRING_V;
    s.t = 0.25;
    sfx.spring();
    navigator.vibrate?.(15);
  } else {
    p.vy = -C.JUMP_V;
    sfx.jump();
  }
}

// ---------- Малювання ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPlatform(pl) {
  const spriteKey = { normal: 'platform', moving: 'platformMoving', break: 'platformBreak' }[pl.type];
  if (spriteKey && images[spriteKey]) {
    ctx.drawImage(images[spriteKey], pl.x, pl.y, pl.w, pl.h);
  } else if (pl.type === 'finish') {
    ctx.fillStyle = COLORS.finish;
    ctx.fillRect(pl.x, pl.y, pl.w, pl.h);
    // шаховий фініш
    ctx.fillStyle = '#fff';
    for (let i = 0; i < pl.w / 12; i++) if (i % 2) ctx.fillRect(i * 12, pl.y, 12, 6);
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🏁', C.VIEW_W / 2, pl.y - 10);
  } else if (pl.type === 'ground') {
    ctx.fillStyle = COLORS.ground;
    ctx.fillRect(pl.x, pl.y, pl.w, 400);
    ctx.fillStyle = COLORS.platform;
    ctx.fillRect(pl.x, pl.y, pl.w, 8);
  } else {
    ctx.save();
    if (pl.broken) {
      ctx.globalAlpha = 0.6;
    }
    ctx.fillStyle = COLORS[pl.type === 'moving' ? 'platformMoving' : pl.type === 'break' ? 'platformBreak' : 'platform'];
    roundRect(pl.x, pl.y, pl.w, pl.h, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    roundRect(pl.x + 4, pl.y + 2, pl.w - 8, 4, 2);
    ctx.fill();
    if (pl.type === 'break') {
      // тріщини — щоб відрізнялась не лише кольором (ui-ux: не лише колір)
      ctx.strokeStyle = 'rgba(60,30,10,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pl.x + pl.w * 0.3, pl.y);
      ctx.lineTo(pl.x + pl.w * 0.38, pl.y + pl.h * 0.5);
      ctx.lineTo(pl.x + pl.w * 0.3, pl.y + pl.h);
      ctx.moveTo(pl.x + pl.w * 0.68, pl.y);
      ctx.lineTo(pl.x + pl.w * 0.62, pl.y + pl.h * 0.6);
      ctx.stroke();
    }
    if (pl.type === 'moving') {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('◀ ▶', pl.x + pl.w / 2, pl.y + pl.h - 3);
    }
    ctx.restore();
  }

  if (pl.spring) {
    const s = pl.spring;
    const sx = pl.x + s.ox;
    const ext = s.t > 0 ? 16 : 8;
    if (images.spring) {
      ctx.drawImage(images.spring, sx, pl.y - ext, s.w, ext);
    } else {
      ctx.strokeStyle = COLORS.spring;
      ctx.lineWidth = 3;
      ctx.beginPath();
      const coils = 3;
      for (let i = 0; i <= coils * 2; i++) {
        const yy = pl.y - (ext * i) / (coils * 2);
        const xx = i % 2 ? sx + s.w : sx;
        i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
      }
      ctx.stroke();
      ctx.fillStyle = '#5f6b78';
      ctx.fillRect(sx - 2, pl.y - ext - 3, s.w + 4, 4);
    }
  }
}

function drawCoin(c) {
  const bob = Math.sin(time * 4 + c.x) * 3;
  if (images.coin) {
    ctx.drawImage(images.coin, c.x - C.COIN_R, c.y - C.COIN_R + bob, C.COIN_R * 2, C.COIN_R * 2);
    return;
  }
  ctx.fillStyle = COLORS.coinDark;
  ctx.beginPath();
  ctx.arc(c.x, c.y + bob + 1.5, C.COIN_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.coin;
  ctx.beginPath();
  ctx.arc(c.x, c.y + bob, C.COIN_R, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillRect(c.x - 2, c.y + bob - 6, 4, 12);
}

function drawPlayerAt(x) {
  const p = player;
  // Сквош/стрейч-"поп" після приземлення (game-feel): 0.18 с, з відскоком
  const k = p.squash > 0 ? p.squash / 0.18 : 0;
  const sq = Math.sin(k * Math.PI) * 0.22;
  const stretch = p.vy < -200 ? 0.06 : 0;
  const sx = 1 + sq - stretch;
  const sy = 1 - sq + stretch;

  ctx.save();
  ctx.translate(x + p.w / 2, p.y + p.h);
  ctx.scale(sx * p.face, sy);
  if (images.player) {
    ctx.drawImage(images.player, -p.w / 2, -p.h, p.w, p.h);
  } else {
    ctx.fillStyle = COLORS.playerDark;
    roundRect(-p.w / 2, -p.h + 2, p.w, p.h - 2, 12);
    ctx.fill();
    ctx.fillStyle = COLORS.player;
    roundRect(-p.w / 2, -p.h, p.w, p.h - 4, 12);
    ctx.fill();
    // очі дивляться в бік руху
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(2, -p.h + 14, 6, 0, Math.PI * 2);
    ctx.arc(14, -p.h + 14, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1b1b';
    ctx.beginPath();
    ctx.arc(4, -p.h + 15, 3, 0, Math.PI * 2);
    ctx.arc(16, -p.h + 15, 3, 0, Math.PI * 2);
    ctx.fill();
    // ніжки
    ctx.fillStyle = COLORS.playerDark;
    ctx.fillRect(-12, -4, 7, 4);
    ctx.fillRect(5, -4, 7, 4);
  }
  ctx.restore();
}

function render() {
  const dpr = canvas.width / canvas.clientWidth;
  const def = LEVELS[levelIndex];

  // Фон
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, def.sky[0]);
  g.addColorStop(1, def.sky[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Тряска камери — лише зсув, фізику не чіпає (game-feel)
  let ox = 0;
  let oy = 0;
  if (shake > 0) {
    const s = shake * shake;
    ox = (Math.sin(time * 47) + Math.sin(time * 71)) * 0.5 * 10 * s;
    oy = (Math.sin(time * 53) + Math.sin(time * 89)) * 0.5 * 7 * s;
  }

  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, ox * scale * dpr, (oy - camY) * scale * dpr);

  // Сітка "в клітинку" з паралаксом
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const step = 24;
  const top = Math.floor(camY / step) * step;
  for (let y = top; y < camY + viewH + step; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(C.VIEW_W, y);
  }
  for (let x = 0; x <= C.VIEW_W; x += step) {
    ctx.moveTo(x, camY);
    ctx.lineTo(x, camY + viewH);
  }
  ctx.stroke();

  const minY = camY - 60;
  const maxY = camY + viewH + 60;
  for (const pl of level.platforms) {
    if (pl.y > minY && pl.y < maxY) drawPlatform(pl);
  }
  for (const c of level.coins) {
    if (!c.taken && c.y > minY && c.y < maxY) drawCoin(c);
  }

  drawPlayerAt(player.x);
  // біля країв малюємо "копію", щоб загортання виглядало плавно
  if (player.x < 0) drawPlayerAt(player.x + C.VIEW_W);
  if (player.x + player.w > C.VIEW_W) drawPlayerAt(player.x - C.VIEW_W);
}

// ---------- Розмір екрана ----------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  scale = rect.width / C.VIEW_W;
  viewH = rect.height / scale;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

// ---------- Головний цикл ----------
let last = performance.now();
let acc = 0;
function frame(now) {
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0.1) dt = 0.1; // після згортання вкладки не "телепортуємось"
  dt *= TIME_SCALE;

  if (level && (state === 'playing' || state === 'fail' || state === 'complete')) {
    acc += dt;
    while (acc >= C.TICK) {
      step(C.TICK);
      acc -= C.TICK;
    }
    if (shake > 0) shake = Math.max(0, shake - 1.2 * dt);
    updateHud();
  } else if (level && state === 'ready') {
    time += dt;
  }
  if (level) render();
  requestAnimationFrame(frame);
}

// ---------- Меню ----------
// Іконки — SVG одним штрихом (тимчасові, до затвердження графіки)
const svg = (d) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  soundOn: svg('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>'),
  soundOff: svg('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
};
function renderLevelButtons() {
  const box = $('level-list');
  box.replaceChildren();
  LEVELS.forEach((_, i) => {
    const b = document.createElement('button');
    const n = i + 1;
    const locked = n > unlocked;
    b.className = 'btn level-btn' + (locked ? ' locked' : '');
    b.disabled = locked;
    b.innerHTML = `<span class="level-num">${n}</span><span class="level-state">${
      locked ? ICONS.lock : completed.has(n) ? ICONS.check : ''
    }</span>`;
    b.setAttribute('aria-label', `${t('level')} ${n}`);
    b.onclick = () => startLevel(i);
    box.append(b);
  });
}

function goMenu() {
  state = 'menu';
  pointers.clear();
  showScreen('menu');
}

function syncSoundButton() {
  $('btn-sound').innerHTML = (isMuted() ? ICONS.soundOff : ICONS.soundOn) + `<span>${t('sound')}</span>`;
  $('btn-sound').setAttribute('aria-pressed', String(!isMuted()));
}

$('btn-play').onclick = () => {
  unlockAudio();
  // продовжити з першого непройденого рівня
  let next = LEVELS.findIndex((_, i) => !completed.has(i + 1));
  if (next === -1) next = 0;
  startLevel(Math.min(next, unlocked - 1));
};
$('btn-levels').onclick = () => {
  renderLevelButtons();
  showScreen('levels');
};
$('btn-levels-back').onclick = goMenu;
$('btn-sound').onclick = () => {
  toggleMuted();
  syncSoundButton();
};
$('btn-lang').onclick = () => {
  toggleLang();
  syncSoundButton();
  if (level) hudLevel.textContent = `${t('level')} ${levelIndex + 1}/${LEVELS.length}`;
};
$('btn-pause').onclick = pause;
$('btn-resume').onclick = resume;
$('btn-restart').onclick = () => startLevel(levelIndex);
$('btn-pause-menu').onclick = goMenu;
$('btn-retry').onclick = () => startLevel(levelIndex);
$('btn-fail-menu').onclick = goMenu;
$('btn-next').onclick = () => startLevel(Math.min(levelIndex + 1, LEVELS.length - 1));
$('btn-win-again').onclick = () => startLevel(0);

// ---------- Старт ----------
applyI18n();
syncSoundButton();
resize();
resetLevel(0); // щоб за меню було видно рівень
showScreen('menu');
track('game_open', sourceParams());
requestAnimationFrame(frame);

// Для автоматичних перевірок / налагодження: ?debug у адресі
if (DEBUG) {
  window.__game = {
    setAxis(v) { botAxis = v; },
    get camY() { return camY; },
    get coins() { return coinsTaken; },
    get state() { return state; },
    get player() { return player; },
    get level() { return level; },
    startLevel,
    beginPlay,
    completeLevel,
  };
}
