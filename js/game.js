import { CONFIG as C, LEVELS, SPRITES, COLORS } from './config.js';
import { createSim, begin, step, progress, createRecorder, record, finishRecord, VIEW_H_MIN, VIEW_H_MAX } from './sim.js';
import { levelPoints, runPoints, SCORE } from './score.js';
import { drawPlatform, drawCoin, drawBackground, setArtImage } from './art.js';
import { t, applyI18n } from './i18n.js';
import { sfx, unlockAudio, isMuted, toggleMuted } from './audio.js';
import { track, sourceParams } from './analytics.js';
import { api } from './api.js';
import { renderWin, renderMyCode } from './prize.js';
import { store } from './storage.js';
import * as fx from './fx.js';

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
  img.onload = () => {
    // Растеризуємо один раз (SVG Болтіка — тисячі вузлів; малювати його щокадру дорого)
    const h = key === 'player' ? C.PLAYER_DRAW_H * 3 : img.height;
    const c = document.createElement('canvas');
    c.height = h;
    c.width = Math.round((img.width / img.height) * h);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    images[key] = c;
    setArtImage(key, c);
  };
  img.src = src;
}

// ---------- Екрани (стек екранів: видимий лише один оверлей) ----------
const screens = ['menu', 'levels', 'ready', 'pause', 'fail', 'complete', 'win', 'mycode'];
function showScreen(name) {
  for (const s of screens) $(`screen-${s}`).hidden = s !== name;
  hud.hidden = !['ready', 'playing', 'pause'].includes(name) && name !== null;
}

// ---------- Прогрес ----------
let unlocked = Math.min(store.get('unlocked', 1), LEVELS.length);
const completed = new Set(store.get('completed', []));

// ---------- Забіг на приз ----------
// Забіг = рівні 1→2→3 підряд. Для кожного рівня зберігаємо запис тієї спроби, де його пройдено.
// Сервер перепрограє ці записи і сам рахує бали. Невдалі спроби не зберігаються і не штрафуються.
// { id, token, next: 0..3, results: [запис рівня 1, 2, 3] }
let run = store.get('run', null);
function saveRun() {
  store.set('run', run);
}
async function newRun() {
  run = { id: null, token: null, next: 0, results: [] };
  saveRun();
  track('run_start', {});
  try {
    const r = await api.startRun();
    if (run && !run.id) {
      run.id = r.run_id;
      run.token = r.token;
      saveRun();
    }
  } catch (err) {
    // без мережі гра все одно працює; приз перевіримо, коли повернеться зв'язок.
    // Після кінця акції сервер не відкриває забіг — тоді скажемо саме це, а не "нема зв'язку".
    if (err?.code === 'campaign_over' && run && !run.id) {
      run.over = true;
      saveRun();
    }
  }
}

// ---------- Стан гри ----------
let state = 'menu'; // menu | ready | playing | paused | fail | complete | win
let levelIndex = 0;
let practice = false; // рівень з меню "Рівні", що не є наступним у забігу — без призу
let sim = null;
let rec = null;
let viewH = 640;
let scale = 1;
let shake = 0; // "травма" 0..1 (game-feel): зсув = травма²
let time = 0;
let combo = 0; // зірки підряд: кожна наступна звучить на півтону вище
let comboUntil = 0;

function simViewH() {
  return Math.round(Math.max(VIEW_H_MIN, Math.min(VIEW_H_MAX, viewH)));
}

function resetLevel(i) {
  levelIndex = i;
  sim = createSim(i, simViewH());
  rec = createRecorder(i, sim.viewH);
  shake = 0;
  combo = 0;
  fx.clear();
  hudLevel.textContent = `${t('level')} ${i + 1}/${LEVELS.length}`;
  updateHud();
}

function startLevel(i, opts = {}) {
  practice = !!opts.practice;
  resetLevel(i);
  state = 'ready';
  showScreen('ready');
  $('ready-hint-keys').hidden = matchMedia('(pointer: coarse)').matches;
  $('ready-tip').textContent = t('tip' + (levelIndex + 1));
  track('level_start', { level: i + 1 });
}

function beginPlay() {
  if (state !== 'ready') return;
  state = 'playing';
  showScreen(null);
  hud.hidden = false;
  begin(sim);
}

function failLevel() {
  state = 'fail';
  sfx.fail();
  if (!reduceMotion) shake = 0.6;
  const p = Math.floor(progress(sim) * 100);
  $('fail-text').textContent = t('failText', { p });
  track('level_fail', { level: levelIndex + 1, progress: p });
  setTimeout(() => state === 'fail' && showScreen('fail'), 350);
}

function completeLevel() {
  state = 'complete';
  sfx.complete();
  const fin = sim.level.platforms.find((pl) => pl.type === 'finish');
  if (fin) fx.confetti(fin.x + fin.w / 2, fin.y - 38);
  if (!reduceMotion) shake = Math.min(1, shake + 0.25);
  navigator.vibrate?.(30);
  completed.add(levelIndex + 1);
  store.set('completed', [...completed]);
  if (levelIndex + 2 > unlocked) {
    unlocked = Math.min(levelIndex + 2, LEVELS.length);
    store.set('unlocked', unlocked);
  }
  const attempt = finishRecord(rec, sim);
  const pts = levelPoints(levelIndex, sim.coins, attempt.ticks);
  track('level_complete', { level: levelIndex + 1, coins: sim.coins, points: pts.total });

  const inRun = !practice && run && run.next === levelIndex;
  if (inRun) {
    run.results[levelIndex] = { ...attempt, c: sim.coins }; // c — лише для підказки на екрані
    run.next = levelIndex + 1;
    saveRun();
  }

  if (inRun && levelIndex === LEVELS.length - 1) {
    const finished = run;
    run = null;
    saveRun();
    track('game_complete', {});
    setTimeout(() => {
      state = 'win';
      showScreen('win');
      renderWin($('prize'), finished);
    }, 600);
    return;
  }

  $('complete-title').textContent = t('completeTitle', { n: levelIndex + 1 });
  $('complete-points').textContent = t('levelPoints', { p: pts.total });
  // частини розбивки не рвемо посередині: кожна — у своєму span
  const detail = t('levelPointsDetail', { b: pts.base, n: pts.coins / SCORE.coin, k: SCORE.coin, c: pts.coins, s: pts.speed });
  $('complete-detail').replaceChildren(...detail.split(' · ').flatMap((part, i) => {
    const seg = document.createElement('span');
    seg.className = 'seg';
    seg.textContent = part;
    return i ? [' · ', seg] : [seg];
  }));
  $('complete-total').textContent = inRun ? t('runTotal', { p: runPoints(run.results.map((r) => ({ lv: r.lv, ticks: r.ticks, coins: r.c }))) }) : t('practiceNote');
  $('btn-next').hidden = levelIndex === LEVELS.length - 1;
  setTimeout(() => showScreen('complete'), 500);
}

function updateHud() {
  hudCoins.textContent = String(sim.coins);
  hudProgress.style.transform = `scaleY(${progress(sim)})`;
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
  if (e.target instanceof HTMLInputElement) return;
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

// ---------- Крок гри: фізика в sim.js, тут — звук, тряска і переходи між екранами ----------
function tick() {
  const axis = moveAxis();
  record(rec, sim, axis);
  step(sim, axis);
  const p = sim.player;
  const feetX = p.x + p.w / 2;
  const feetY = p.y + p.h;
  for (const ev of sim.events) {
    if (ev === 'jump') {
      sfx.jump();
      fx.puff(feetX, feetY);
    } else if (ev === 'spring') {
      sfx.spring();
      navigator.vibrate?.(15);
      fx.burst(feetX, feetY, { n: 10, colors: [2], speed: [140, 300], up: 60 });
      if (!reduceMotion) shake = Math.min(1, shake + 0.3);
    } else if (ev === 'break') {
      sfx.break();
      fx.puff(feetX, feetY, COLORS.furPink, 6);
    } else if (ev === 'coin') onCoin();
    else if (ev === 'fail' && state === 'playing') failLevel();
    else if (ev === 'complete' && state === 'playing') completeLevel();
  }
  sim.events.length = 0;
}

function onCoin() {
  // яку саме зірку взяли: sim подій з координатами не шле, тож шукаємо щойно взяту (лише для ефекту)
  const c = sim.level.coins.find((k) => k.taken && !k.fx);
  if (!c) return;
  c.fx = true;
  combo = time < comboUntil ? Math.min(combo + 1, 7) : 0;
  comboUntil = time + 1.4;
  sfx.coin(combo);
  fx.burst(c.x, c.y, { n: 7, colors: [0, 0, 1], speed: [90, 200] });
  if (state === 'playing') {
    fx.popText(c.x, c.y - 34, t('coinPop', { p: SCORE.coin }));
    bumpCoins();
  }
}

function bumpCoins() {
  hudCoins.classList.remove('bump');
  void hudCoins.offsetWidth; // перезапуск CSS-анімації
  hudCoins.classList.add('bump');
}

// ---------- Малювання (див. js/art.js) ----------
function drawPlayerAt(x) {
  const p = sim.player;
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
    // спрайт ширший за хітбокс (хутро), низ спрайта = низ хітбокса
    const ih = C.PLAYER_DRAW_H;
    const iw = (images.player.width / images.player.height) * ih;
    ctx.drawImage(images.player, -iw / 2, -ih + 3, iw, ih);
  } else {
    ctx.fillStyle = COLORS.fur;
    ctx.fillRect(-p.w / 2, -p.h, p.w, p.h);
  }
  ctx.restore();
}

function render() {
  const dpr = canvas.width / canvas.clientWidth;
  const camY = sim.camY;
  const level = sim.level;
  const player = sim.player;
  // Фон — чистий білий, як на референсі
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = COLORS.paper;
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

  drawBackground(ctx, camY, viewH, C.VIEW_W);

  const minY = camY - 60;
  const maxY = camY + viewH + 60;
  level.platforms.forEach((pl, i) => {
    if (pl.y > minY - 60 && pl.y < maxY) drawPlatform(ctx, pl, i);
  });
  for (const c of level.coins) {
    if (!c.taken && c.y > minY && c.y < maxY) drawCoin(ctx, c, time);
  }

  drawPlayerAt(player.x);
  fx.draw(ctx);
  // біля країв малюємо "копію", щоб загортання виглядало плавно
  // спрайт ширший за хітбокс — враховуємо його реальну ширину
  const half = images.player ? ((images.player.width / images.player.height) * C.PLAYER_DRAW_H) / 2 : player.w / 2;
  const cx = player.x + player.w / 2;
  if (cx - half < 0) drawPlayerAt(player.x + C.VIEW_W);
  if (cx + half > C.VIEW_W) drawPlayerAt(player.x - C.VIEW_W);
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
  time += dt;

  if (sim && (state === 'playing' || state === 'fail' || state === 'complete' || state === 'win')) {
    acc += dt;
    while (acc >= C.TICK) {
      tick();
      acc -= C.TICK;
    }
    if (shake > 0) shake = Math.max(0, shake - 1.2 * dt);
    updateHud();
  }
  fx.update(dt);
  if (sim) render();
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
    // Рівень, наступний у забігу, — частина забігу; інші — тренування без призу.
    b.onclick = () => startLevel(i, { practice: !(run && run.next === i) });
    box.append(b);
  });
}

// Чесно в меню: чи є ще коди. Без зв'язку або при помилці лишається звичайний підпис.
let statusAt = 0;
async function refreshStatus() {
  if (Date.now() - statusAt < 60000) return;
  statusAt = Date.now();
  try {
    const { over, amounts } = await api.status();
    document.querySelector('#screen-menu .sub').textContent = t(over ? 'menuOver' : amounts.length ? 'subtitle' : 'menuSoldOut');
  } catch {
    statusAt = 0;
  }
}

function goMenu() {
  refreshStatus();
  state = 'menu';
  pointers.clear();
  syncMenu();
  showScreen('menu');
}

function syncMenu() {
  $('btn-play').textContent = run && run.next > 0 ? t('continueRun', { n: run.next + 1 }) : t('play');
  $('btn-mycode').hidden = !api.hasSession() && !store.get('pendingClaim', null);
}

function syncSoundButton() {
  for (const b of document.querySelectorAll('.js-sound')) {
    b.innerHTML = (isMuted() ? ICONS.soundOff : ICONS.soundOn) + `<span>${t(isMuted() ? 'soundOff' : 'soundOn')}</span>`;
    b.setAttribute('aria-pressed', String(!isMuted()));
  }
}

$('btn-play').onclick = () => {
  unlockAudio();
  if (run && run.next > 0 && run.next < LEVELS.length) {
    startLevel(run.next);
  } else {
    newRun();
    startLevel(0);
  }
};
$('btn-levels').onclick = () => {
  renderLevelButtons();
  showScreen('levels');
};
$('btn-mycode').onclick = () => {
  showScreen('mycode');
  renderMyCode($('mycode'));
};
$('btn-mycode-back').onclick = goMenu;
$('btn-levels-back').onclick = goMenu;
for (const b of document.querySelectorAll('.js-sound')) {
  b.onclick = () => {
    toggleMuted();
    syncSoundButton();
  };
}
$('btn-pause').onclick = pause;
$('btn-resume').onclick = resume;
$('btn-restart').onclick = () => startLevel(levelIndex, { practice });
$('btn-pause-menu').onclick = goMenu;
$('btn-retry').onclick = () => startLevel(levelIndex, { practice });
$('btn-fail-menu').onclick = goMenu;
$('btn-next').onclick = () => startLevel(Math.min(levelIndex + 1, LEVELS.length - 1), {
  practice: !(run && run.next === levelIndex + 1),
});
$('btn-complete-menu').onclick = goMenu;
$('btn-win-again').onclick = () => {
  newRun();
  startLevel(0);
};

// ---------- Старт ----------
applyI18n();
syncSoundButton();
resize();
resetLevel(0); // щоб за меню було видно рівень
syncMenu();
showScreen('menu');
refreshStatus();
track('game_open', sourceParams());
requestAnimationFrame(frame);

// Для автоматичних перевірок / налагодження: ?debug у адресі
if (DEBUG) {
  window.__game = {
    setAxis(v) { botAxis = v; },
    get camY() { return sim.camY; },
    get coins() { return sim.coins; },
    get state() { return state; },
    get player() { return sim.player; },
    get level() { return sim.level; },
    get run() { return run; },
    startLevel,
    beginPlay,
    newRun,
    playRun() {
      newRun();
      startLevel(0);
    },
  };
}
