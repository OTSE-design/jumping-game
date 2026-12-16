// Бали і знижка. Один файл для гри і для сервера: сервер рахує бали сам, з перепрограних спроб.
//
// Як набираються бали (максимум 500):
//   • пройти рівень:            20 + 30 + 50   = 100  → пройшов гру = мінімум 100 балів = 100 ₴
//   • кожна зірка:               8 балів × 50 зірок = 400
//   • швидкість (за кожен рівень): до 10 / 20 / 30 = 60 (повний бонус — дуже швидко, 0 — повільно)
//   Разом можна набрати більше 500, але зарахується максимум 500.
//
// Орієнтири (бот, що летить найкоротшим шляхом і збирає ~18 зірок, — ≈300 балів → 200 ₴):
//   просто пройшов, мало зірок            → 100–199 → 100 ₴  (легко)
//   ~20 зірок і впевнено                   → 200–299 → 200 ₴
//   ~30 зірок                              → 300+    → 300 ₴
//   майже всі зірки й швидко              → 500     → 500 ₴  (дуже важко, але можливо)
//
// Знижка = бали, округлені вниз до сотні: 0–99 → нічого, 100–199 → 100 ₴ … 500 → 500 ₴.
// Невдалі спроби не рахуються і не штрафуються: важить тільки та спроба, де рівень пройдено.
import { CONFIG as C } from './config.js';

export const SCORE = {
  levelBase: [20, 30, 50],
  coin: 8,
  speedBonus: [10, 20, 30],
  // секунди: швидше за fast — весь бонус, повільніше за slow — нуль, між ними — лінійно
  speedFast: [15, 23, 38],
  speedSlow: [30, 45, 75],
};

export const TIERS = [100, 200, 300, 400, 500];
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

export function amountFor(points) {
  let amount = 0;
  for (const t of TIERS) if (points >= t) amount = t;
  return amount;
}
