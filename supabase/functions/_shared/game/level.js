// Генерація рівня. Детермінована (seed), тож рівень однаковий для всіх гравців.
//
// Правила зі скілу level-design:
//  - обов'язкові проміжки ≤ ~0.7 від реальної висоти стрибка (gapMax у config.js);
//  - перші ~450 px — "навчальна" зона лише зі звичайними платформами;
//  - пилкоподібний темп: після кожних ~8 платформ — коротка "зона відпочинку" з малими проміжками;
//  - платформи, що ламаються, — лише ДОДАТКОВІ (обманки) між основними, основний шлях завжди надійний;
//  - нову механіку (рухома платформа) вперше показуємо з запасною платформою поруч.
import { CONFIG as C } from './config.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEACH_ZONE = 450;
const REST_EVERY = 8;
const REST_LEN = 3;

export function buildLevel(def) {
  const rnd = mulberry32(def.seed);
  const range = (a, b) => a + rnd() * (b - a);
  const W = C.VIEW_W;
  const PW = C.PLATFORM_W;

  const platforms = [];
  const coins = [];

  // Земля на всю ширину — на старті впасти неможливо.
  platforms.push({ x: 0, y: 0, w: W, h: 24, type: 'ground' });

  let y = 0;
  let prevX = W / 2 - PW / 2;
  let count = 0;
  let movingShown = false;

  // Цикл іде, доки до фінішу більше за gapMax, — тож і останній стрибок на фініш не довший за gapMax.
  while (y > -def.height + def.gapMax) {
    count++;
    const resting = count % (REST_EVERY + REST_LEN) >= REST_EVERY;
    const teaching = -y < TEACH_ZONE;
    const gapMax = resting ? def.gapMin + 10 : def.gapMax;
    const gap = range(def.gapMin, Math.max(def.gapMin, gapMax));
    const prevY = y;
    y -= gap;

    // Наступна платформа не надто далеко по горизонталі (зручніше на телефоні).
    let x = prevX + range(-150, 150);
    x = Math.max(0, Math.min(W - PW, x));

    const canSpecial = !teaching && !resting;
    const isMoving = canSpecial && rnd() < def.movingChance;
    const pl = { x, y, w: PW, h: C.PLATFORM_H, type: isMoving ? 'moving' : 'normal' };
    if (isMoving) {
      pl.vx = (rnd() < 0.5 ? -1 : 1) * def.movingSpeed;
      if (!movingShown) {
        // Перша рухома платформа — з нерухомою "страховкою" трохи нижче з іншого боку.
        movingShown = true;
        const sx = x < W / 2 ? W - PW - 20 : 20;
        platforms.push({ x: sx, y: y + gap * 0.45, w: PW, h: C.PLATFORM_H, type: 'normal' });
      }
    }
    if (!isMoving && !teaching && rnd() < def.springChance) {
      pl.spring = { ox: range(8, PW - 26), w: 18, t: 0 };
    }
    platforms.push(pl);
    prevX = x;

    // Обманка: платформа, що ламається, між основними, далеко від основної по горизонталі.
    if (canSpecial && rnd() < def.breakChance) {
      let bx = x + (rnd() < 0.5 ? -1 : 1) * range(110, 180);
      if (bx < 0 || bx > W - PW) bx = x > W / 2 ? range(0, x - PW - 30) : range(x + PW + 30, W - PW);
      bx = Math.max(0, Math.min(W - PW, bx));
      platforms.push({ x: bx, y: prevY - gap * 0.5, w: PW, h: C.PLATFORM_H, type: 'break' });
    }

    if (rnd() < def.coinChance) {
      const cy = prevY - gap * range(0.35, 0.75);
      coins.push({ x: range(30, W - 30), y: cy, taken: false });
    }
  }

  const finishY = -def.height;
  platforms.push({ x: 0, y: finishY, w: W, h: 22, type: 'finish' });

  return { platforms, coins, finishY, height: def.height };
}
