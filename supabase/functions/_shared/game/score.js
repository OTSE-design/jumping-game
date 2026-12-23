// Бали і приз. Один файл для гри і для сервера: сервер рахує бали сам, з перепрограних спроб.
//
// Як набираються бали (максимум 500):
//   • пройти рівень:            20 + 30 + 50   = 100  → пройшов гру = мінімум 100 балів = приз є завжди
//   • кожна зірка:               4 бали × 100 зірок = 400
//   • швидкість (за кожен рівень): до 20 / 30 / 40 = 90 (повний бонус — дуже швидко, 0 — повільно)
//   Разом можна набрати більше 500, але зарахується максимум 500.
//
// Орієнтири (виміряно ботами на справжній фізиці, tests/bots.mjs):
//   бот, що летить найкоротшим шляхом (~43 зірки, найшвидше)   → ≈350 → 150 ₴
//   бот, що звертає за зірками (~66 зірок)                      → ≈430 → 200 ₴
//
// Приз = промокод Bolt Food за таблицею TIERS: 100–299 балів → 100 ₴, 300–399 → 150 ₴, 400+ → 200 ₴.
// Невдалі спроби не рахуються і не штрафуються: важить тільки та спроба, де рівень пройдено.
import { CONFIG as C } from './config.js';

export const SCORE = {
  levelBase: [20, 30, 50],
  coin: 4,
  speedBonus: [20, 30, 40],
  // секунди: швидше за fast — весь бонус, повільніше за slow — нуль, між ними — лінійно
  speedFast: [21, 32, 39],
  speedSlow: [42, 64, 80],
};

// points — від скількох балів, amount — приз (₴), minOrder — мінімальне замовлення в Bolt Food (умова Bolt).
export const TIERS = [
  { points: 100, amount: 100, minOrder: 400 },
  { points: 300, amount: 150, minOrder: 600 },
  { points: 400, amount: 200, minOrder: 800 },
];
export const MAX_POINTS = 500;

// Бали за одну пройдену спробу рівня.
export function levelPoints(lv, coins, ticks) {
  const sec = ticks * C.TICK;
  const fast = SCORE.speedFast[lv];
  const slow = SCORE.speedSlow[lv];
  const k = sec <= fast ? 1 : sec >= slow ? 0 : (slow - sec) / (slow - fast);
  const speed = Math.floor(SCORE.speedBonus[lv] * k);
  return { base: SCORE.levelBase[lv], coins: coins * SCORE.coin, speed, total: SCORE.levelBase[lv] + coins * SCORE.coin + speed };
}

// levels: масив з 3 результатів { lv, coins, ticks } (по одному на рівень, усі пройдені).
export function runPoints(levels) {
  let total = 0;
  for (const r of levels) total += levelPoints(r.lv, r.coins, r.ticks).total;
  return Math.min(total, MAX_POINTS);
}

// Найбільший приз, не більший за зароблений, серед сум, на які ще є коди (0 = немає).
export function bestAvailable(amounts, earned) {
  return Math.max(0, ...amounts.filter((a) => a <= earned));
}

export function amountFor(points) {
  let amount = 0;
  for (const t of TIERS) if (points >= t.points) amount = t.amount;
  return amount;
}
