// Генерація рівня. Детермінована (seed), тож рівень однаковий для всіх гравців.
// Цей файл один для гри і для сервера (npm run sync): сервер перебудовує той самий рівень.
//
// Правила зі скілу level-design:
//  - обов'язкові проміжки основного шляху ≤ ~0.7 від реальної висоти стрибка (gapMax у config.js);
//  - перші ~450 px — "навчальна" зона лише зі звичайними платформами;
//  - пилкоподібний темп: після кожних ~8 рядів — коротка "зона відпочинку" з малими проміжками;
//  - платформи, що ламаються, — лише ДОДАТКОВІ (обманки), основний шлях завжди надійний;
//  - нову механіку (рухома платформа) вперше показуємо з запасною платформою поруч.
//
// Розкладка "рядами": на кожній висоті — основна платформа шляху і ще 0–2 додаткові по ширині екрана,
// тож видно вибір, а не один ланцюжок. Основний шлях іде зигзагом.
//
// Зірки — лише там, куди реально дострибнути:
//  - над платформою, у межах висоти стрибка (стрибай з неї рівно вгору);
//  - над додатковими платформами (за ними треба звернути — це і робить 500 балів важкими);
//  - стовпчиком над пружиною (злітаєш крізь них).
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
const SIDE_GAP = 22; // мінімальний горизонтальний зазор між платформами одного ряду

export function buildLevel(def) {
  const rnd = mulberry32(def.seed);
  const range = (a, b) => a + rnd() * (b - a);
  const W = C.VIEW_W;
  const PW = C.PLATFORM_W;
  const JUMP_H = (C.JUMP_V * C.JUMP_V) / (2 * C.GRAVITY);
  const SPRING_H = (C.SPRING_V * C.SPRING_V) / (2 * C.GRAVITY);

  const platforms = [];
  const coins = [];
  const coinAbove = (pl, lo, hi) => {
    coins.push({ x: pl.x + PW / 2 + range(-10, 10), y: pl.y - JUMP_H * range(lo, hi), taken: false });
  };

  // Земля на всю ширину — на старті впасти неможливо.
  platforms.push({ x: 0, y: 0, w: W, h: 24, type: 'ground' });

  let y = 0;
  let prevX = W / 2 - PW / 2;
  let dir = rnd() < 0.5 ? -1 : 1;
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

    // Основний шлях — зигзаг: зсув 60–160 px, напрям іноді змінюється, від країв відбивається.
    if (rnd() < 0.35) dir = -dir;
    let x = prevX + dir * range(60, 160);
    if (x < 0 || x > W - PW) {
      dir = -dir;
      x = prevX + dir * range(60, 160);
    }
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
    let spring = false;
    if (!isMoving && !teaching && rnd() < def.springChance) {
      pl.spring = { ox: range(8, PW - 26), w: 18, t: 0 };
      spring = true;
    }
    platforms.push(pl);
    prevX = x;

    // Зірки основного шляху
    if (spring && rnd() < 0.8) {
      // стовпчик над пружиною: летиш крізь нього
      const sx = x + pl.spring.ox + pl.spring.w / 2;
      for (const k of [0.3, 0.5, 0.7]) coins.push({ x: sx, y: y - SPRING_H * k, taken: false });
    } else if (!isMoving && rnd() < def.coinChance) {
      coinAbove(pl, 0.5, 0.85);
    }

    // Додаткові платформи в цьому ряду (не в навчальній зоні)
    if (teaching) continue;
    const extras = rnd() < def.extraChance ? (rnd() < 0.35 ? 2 : 1) : 0;
    const taken = [[x, x + PW]];
    for (let e = 0; e < extras; e++) {
      // вільні проміжки по ширині
      let ex = -1;
      for (let tries = 0; tries < 6 && ex < 0; tries++) {
        const cand = range(0, W - PW);
        if (taken.every(([a, b]) => cand + PW + SIDE_GAP <= a || cand >= b + SIDE_GAP)) ex = cand;
      }
      if (ex < 0) break;
      taken.push([ex, ex + PW]);
      const ey = y + range(-0.25, 0.25) * gap;
      const isBreak = canSpecial && rnd() < def.breakChance;
      const isMov = !isBreak && canSpecial && rnd() < def.movingChance * 0.5;
      const xp = { x: ex, y: ey, w: PW, h: C.PLATFORM_H, type: isBreak ? 'break' : isMov ? 'moving' : 'normal' };
      if (isMov) xp.vx = (rnd() < 0.5 ? -1 : 1) * def.movingSpeed * 0.7;
      platforms.push(xp);
      // зірка-нагорода: над звичайною боковою — у межах стрибка з неї; на ламкій — просто на ній
      // (береш, коли проламуєшся: ризик), бо від ламкої не відскакуєш
      if (!isMov && rnd() < def.sideCoinChance) {
        if (isBreak) coins.push({ x: ex + PW / 2, y: ey - 18, taken: false });
        else coinAbove(xp, 0.35, 0.7);
      }
    }
  }

  const finishY = -def.height;
  platforms.push({ x: 0, y: finishY, w: W, h: 22, type: 'finish' });

  return { platforms, coins, finishY, height: def.height };
}
