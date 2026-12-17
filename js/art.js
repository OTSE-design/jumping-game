// Процедурна графіка в стилі референсу: "пухнасте" зелене хутро, чорні лінії від руки,
// зірки кольоровим олівцем на білому. Кожен елемент малюється ОДИН раз у кеш (offscreen canvas)
// у 3× роздільності, а в грі лише копіюється — це дешево навіть на слабких телефонах.
import { COLORS } from './config.js';

const RES = 3; // роздільність кешу відносно логічних пікселів
const cache = new Map();

// Офіційні растрові елементи (зірки з Figma); поки не завантажились — малюємо процедурні
const IMG = {};
export function setArtImage(key, img) {
  IMG[key] = img;
}
export const artImage = (key) => IMG[key];
function drawImg(ctx, img, cx, cy, h) {
  const w = (img.width / img.height) * h;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sprite(key, w, h, pad, draw) {
  let s = cache.get(key);
  if (s) return s;
  const c = document.createElement('canvas');
  c.width = Math.ceil((w + pad * 2) * RES);
  c.height = Math.ceil((h + pad * 2) * RES);
  const g = c.getContext('2d');
  g.scale(RES, RES);
  g.translate(pad, pad);
  draw(g);
  s = { canvas: c, pad, w, h };
  cache.set(key, s);
  return s;
}

function blit(ctx, s, x, y, sx = 1, sy = 1) {
  const W = s.w + s.pad * 2;
  const H = s.h + s.pad * 2;
  if (sx === 1 && sy === 1) {
    ctx.drawImage(s.canvas, x - s.pad, y - s.pad, W, H);
  } else {
    // масштаб відносно низу по центру (щоб "пружина" стискалась донизу)
    const cx = x + s.w / 2;
    const by = y + s.h;
    ctx.drawImage(s.canvas, cx - (W * sx) / 2, by - (s.h + s.pad) * sy, W * sx, H * sy);
  }
}

// ---------- Примітиви ----------

// Контур капсули як щільний ламаний контур
function capsule(w, h, step = 3) {
  const r = h / 2;
  const pts = [];
  const straight = Math.max(0, w - h);
  for (let x = r; x <= r + straight; x += step) pts.push([x, 0]);
  for (let a = -Math.PI / 2; a <= Math.PI / 2; a += step / r) pts.push([r + straight + Math.cos(a) * r, r + Math.sin(a) * r]);
  for (let x = r + straight; x >= r; x -= step) pts.push([x, h]);
  for (let a = Math.PI / 2; a <= (Math.PI * 3) / 2; a += step / r) pts.push([r + Math.cos(a) * r, r + Math.sin(a) * r]);
  return pts;
}

// Хутро: з кожного відрізка контуру росте тонкий "волосок" назовні
function fur(g, pts, color, rnd, len = [3, 7]) {
  g.fillStyle = color;
  g.beginPath();
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const d = Math.hypot(dx, dy) || 1;
    // зовнішня нормаль (контур іде за годинниковою стрілкою в екранних координатах)
    const nx = dy / d;
    const ny = -dx / d;
    const L = len[0] + rnd() * (len[1] - len[0]);
    const lean = (rnd() - 0.5) * 0.9;
    const mx = (x0 + x1) / 2 + nx * L + (dx / d) * lean * L;
    const my = (y0 + y1) / 2 + ny * L + (dy / d) * lean * L;
    if (i === 0) g.moveTo(x0, y0);
    g.lineTo(mx, my);
    g.lineTo(x1, y1);
  }
  g.closePath();
  g.fill();
}

// Лінія від руки: трохи тремтить, круглі кінці
export function inkLine(g, pts, rnd, width = 2.2, color = COLORS.ink) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([x, y], i) => {
    const jx = x + (rnd() - 0.5) * 0.7;
    const jy = y + (rnd() - 0.5) * 0.7;
    i ? g.lineTo(jx, jy) : g.moveTo(jx, jy);
  });
  g.stroke();
}

// Зірка з нерівними променями + текстура кольорового олівця
function starPath(g, cx, cy, n, ro, ri, rnd, rot = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = (i % 2 ? ri : ro) * (0.88 + rnd() * 0.24);
    const a = rot + (i * Math.PI) / n + (rnd() - 0.5) * 0.12;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
}

function pencilFill(g, color, size, rnd) {
  g.fillStyle = color;
  g.fill();
  g.save();
  g.clip();
  g.lineWidth = 0.6;
  for (let i = 0; i < size * 3; i++) {
    const x = rnd() * size * 2 - size / 2;
    const y = rnd() * size * 2 - size / 2;
    g.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.08)';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + size * 0.35, y - size * 0.35);
    g.stroke();
  }
  g.restore();
}

export function starSprite({ key, size, points = 5, inner = 0.45, color, outline = null, seed = 1 }) {
  return sprite(`star:${key}`, size, size, 4, (g) => {
    const rnd = rng(seed);
    const c = size / 2;
    if (outline) {
      // контур зі зсувом, як синя обводка червоної зірки на референсі
      g.save();
      starPath(g, c + 1.5, c - 1, points, c * 1.08, c * inner * 1.1, rng(seed + 7));
      g.strokeStyle = outline;
      g.lineWidth = 1.4;
      g.lineJoin = 'miter';
      g.stroke();
      g.restore();
    }
    starPath(g, c, c, points, c, c * inner, rnd);
    pencilFill(g, color, size, rnd);
  });
}

// Клаптик хутра для частинок (js/fx.js)
export function furBall(color) {
  return sprite(`furball:${color}`, 8, 8, 5, (g) => {
    const pts = [];
    for (let a = 0; a < Math.PI * 2; a += 0.5) pts.push([4 + Math.cos(a) * 4, 4 + Math.sin(a) * 4]);
    fur(g, pts, color, rng(color.length * 13), [2, 4]);
  });
}

// ---------- Ігрові елементи ----------

const VARIANTS = 4;

export function drawPlatform(ctx, pl, idx) {
  const v = idx % VARIANTS;
  if (pl.type === 'ground') {
    const s = sprite(`ground:${pl.w}`, pl.w, 40, 10, (g) => {
      const rnd = rng(77);
      const pts = capsule(pl.w + 40, 60, 3).map(([x, y]) => [x - 20, y]);
      fur(g, pts, COLORS.fur, rnd, [4, 9]);
      inkLine(g, [[60, 22], [64, 30]], rnd, 2.2);
      inkLine(g, [[67, 20], [71, 28]], rnd, 2.2);
      inkLine(g, [[250, 26], [262, 30], [272, 26]], rnd, 2.2);
    });
    blit(ctx, s, pl.x, pl.y);
    ctx.fillStyle = COLORS.fur;
    ctx.fillRect(pl.x - 20, pl.y + 38, pl.w + 40, 600);
    return;
  }

  if (pl.type === 'finish') {
    const s = sprite(`finish:${pl.w}`, pl.w, 22, 10, (g) => {
      const rnd = rng(99);
      fur(g, capsule(pl.w + 30, 22, 3).map(([x, y]) => [x - 15, y]), COLORS.fur, rnd, [4, 8]);
    });
    blit(ctx, s, pl.x, pl.y);
    if (IMG.starRed) drawImg(ctx, IMG.starRed, pl.x + pl.w / 2, pl.y - 42, 80);
    else blit(ctx, starSprite({ key: 'finish-red', size: 64, points: 8, inner: 0.5, color: COLORS.starRed, outline: COLORS.starBlue, seed: 5 }), pl.x + pl.w / 2 - 32, pl.y - 70);
    // супутні зірки — рожева й синя (не жовта: жовта = монетка)
    blit(ctx, starSprite({ key: 'finish-pink', size: 30, points: 6, inner: 0.42, color: COLORS.starPink, seed: 6 }), pl.x + pl.w / 2 - 84, pl.y - 40);
    blit(ctx, starSprite({ key: 'finish-blue', size: 24, points: 8, inner: 0.42, color: COLORS.starBlue, seed: 8 }), pl.x + pl.w / 2 + 58, pl.y - 48);
    return;
  }

  const color = pl.type === 'break' ? COLORS.furPink : COLORS.fur;
  const s = sprite(`pl:${pl.type}:${pl.w}:${v}`, pl.w, pl.h, 10, (g) => {
    const rnd = rng(1000 + v * 31 + (pl.type === 'break' ? 500 : 0));
    fur(g, capsule(pl.w, pl.h, 3), color, rnd);
    if (pl.type === 'break') {
      // тріщина — щоб відрізнялась не лише кольором
      inkLine(g, [[pl.w * 0.42, -2], [pl.w * 0.5, pl.h * 0.45], [pl.w * 0.44, pl.h * 0.7], [pl.w * 0.52, pl.h + 2]], rnd, 2);
    } else {
      // штрихи, як "кісточки" на персонажі
      const x = 12 + rnd() * (pl.w - 30);
      inkLine(g, [[x, 3], [x + 3, pl.h - 4]], rnd, 1.8);
      inkLine(g, [[x + 6, 3], [x + 9, pl.h - 4]], rnd, 1.8);
    }
  });

  if (pl.broken) {
    // розколюється по тріщині: дві половини розходяться й крутяться, падаючи (лише малювання)
    const k = Math.min(1, (pl.fall || 0) / 900);
    const W = s.w + s.pad * 2;
    const H = s.h + s.pad * 2;
    const cut = s.pad + pl.w * 0.47; // x тріщини в спрайті (логічні пікселі)
    ctx.save();
    ctx.globalAlpha = 1 - k * 0.7;
    for (const side of [-1, 1]) {
      const sx0 = side < 0 ? 0 : cut;
      const sw = side < 0 ? cut : W - cut;
      ctx.save();
      ctx.translate(pl.x - s.pad + cut + side * k * 16, pl.y - s.pad + H / 2);
      ctx.rotate(side * k * 0.6);
      ctx.drawImage(s.canvas, sx0 * RES, 0, sw * RES, H * RES, side < 0 ? -cut : 0, -H / 2, sw, H);
      ctx.restore();
    }
    ctx.restore();
  } else {
    blit(ctx, s, pl.x, pl.y);
  }

  if (pl.type === 'moving') {
    // лінії руху з обох боків
    const m = sprite('motion', 14, 14, 3, (g) => {
      const rnd = rng(3);
      inkLine(g, [[2, 1], [7, 6], [2, 12]], rnd, 1.8);
      inkLine(g, [[8, 3], [11, 7], [8, 11]], rnd, 1.6);
    });
    const dir = Math.sign(pl.vx) || 1;
    ctx.save();
    if (dir > 0) {
      ctx.translate(pl.x - 2, pl.y);
      ctx.scale(-1, 1);
      blit(ctx, m, 0, 0);
    } else {
      blit(ctx, m, pl.x + pl.w + 2, pl.y);
    }
    ctx.restore();
  }

  if (pl.spring) {
    const sp = pl.spring;
    const st = starSprite({ key: 'spring', size: 26, points: 8, inner: 0.42, color: COLORS.starBlue, seed: 11 });
    const squash = sp.t > 0 ? 1.25 : 1;
    blit(ctx, st, pl.x + sp.ox + sp.w / 2 - 13, pl.y - 22, 1 / squash, squash);
  }
}

export function drawCoin(ctx, c, time) {
  const bob = Math.sin(time * 4 + c.x) * 3;
  ctx.save();
  ctx.translate(c.x, c.y + bob);
  ctx.rotate(Math.sin(time * 2 + c.y) * 0.25);
  if (IMG.star) {
    drawImg(ctx, IMG.star, 0, 0, 28); // офіційна зірка, трохи більша — блідіша за процедурну
  } else {
    blit(ctx, starSprite({ key: 'coin', size: 24, points: 5, inner: 0.5, color: COLORS.starYellow, seed: 21 }), -12, -12);
  }
  ctx.restore();
}

// Розсип дрібних зірок на фоні (паралакс 0.5) — з того ж світу, що й персонаж.
// Без жовтого: жовта зірка = та, яку збирають, фон не має бути на неї схожим.
const DECOR = [COLORS.starPink, COLORS.starBlue];
export function drawBackground(ctx, camY, viewH, W) {
  const band = 260;
  const par = 0.5;
  const top = camY * par;
  const first = Math.floor(top / band) - 1;
  const last = Math.floor((top + viewH) / band) + 1;
  ctx.save();
  ctx.globalAlpha = 0.3;
  for (let b = first; b <= last; b++) {
    const rnd = rng(5000 + b * 13);
    for (let k = 0; k < 2; k++) {
      const x = 20 + rnd() * (W - 40);
      const y = b * band + rnd() * band - top + camY;
      const ci = Math.floor(rnd() * DECOR.length);
      const s = starSprite({ key: `bg${ci}`, size: 11, points: ci === 1 ? 8 : 6, inner: 0.4, color: DECOR[ci], seed: 40 + ci });
      blit(ctx, s, x, y);
    }
  }
  ctx.restore();
}
