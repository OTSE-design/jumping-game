// Перевірка "сервер перепрограє гру": без браузера, на тому самому sim.js.
// Запуск: node tests/replay.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { LEVELS } from '../js/config.js';
import { createSim, begin, step, createRecorder, record, finishRecord, replay } from '../js/sim.js';
import { runPoints, amountFor, levelPoints } from '../js/score.js';

// 0. Серверна копія логіки гри збігається з браузерною (інакше сервер рахуватиме інакше)
for (const f of ['config', 'level', 'sim', 'score']) {
  assert.equal(
    readFileSync(`supabase/functions/_shared/game/${f}.js`, 'utf8'),
    readFileSync(`js/${f}.js`, 'utf8'),
    `supabase/functions/_shared/game/${f}.js застарів — запустіть tools/sync-shared.sh`,
  );
}

// Простий бот (як у playtest): летить до найвищої досяжної надійної платформи.
function botAxis(s) {
  const p = s.player;
  const feet = p.y + p.h;
  const apex = p.vy < 0 ? feet - (p.vy * p.vy) / (2 * 1950) : feet;
  const solid = s.level.platforms.filter((pl) => pl.type !== 'break' && !pl.broken);
  let target = null;
  for (const pl of solid) if (pl.y < feet - 4 && pl.y > apex + 12 && (!target || pl.y < target.y)) target = pl;
  if (!target) for (const pl of solid) if (pl.y >= feet && (!target || pl.y < target.y)) target = pl;
  if (!target) return 0;
  let dx = target.x + target.w / 2 - (p.x + p.w / 2);
  if (dx > 180) dx -= 360;
  if (dx < -180) dx += 360;
  return Math.abs(dx) < 6 ? 0 : Math.sign(dx);
}

function play(lv, vh) {
  const s = createSim(lv, vh);
  const rec = createRecorder(lv, vh);
  begin(s);
  while (s.status === 'playing' && s.tick < 120 * 120) {
    const a = botAxis(s);
    record(rec, s, a);
    step(s, a);
  }
  return { s, att: finishRecord(rec, s) };
}

const attempts = [];
for (let lv = 0; lv < LEVELS.length; lv++) {
  const { s, att } = play(lv, 780);
  assert.equal(s.status, 'complete', `bot failed level ${lv + 1}`);
  // 1. перепрогравання дає рівно той самий результат
  const r = replay(att);
  assert.deepEqual([r.status, r.ticks, r.coins], ['complete', att.ticks, s.coins]);
  attempts.push({ att, coins: s.coins });
  console.log(`L${lv + 1}: ${s.coins}/${r.coinsTotal} stars, ${(att.ticks / 120).toFixed(1)} s, ${att.inp.length} input changes, ${levelPoints(lv, s.coins, att.ticks).total} pts`);
}
const pts = runPoints(attempts.map(({ att, coins }) => ({ lv: att.lv, ticks: att.ticks, coins })));
console.log(`bot run: ${pts} points → ${amountFor(pts)} UAH; payload ${JSON.stringify(attempts.map((a) => a.att)).length} bytes`);

// 2. інший розмір екрана — інша камера, але запис з одного розміру не "підходить" під інший без перевірки
const a0 = attempts[0].att;
{
  const r = replay({ ...a0, vh: 400 });
  assert.ok(r.status === 'complete' || r.status === 'fail');
}

// 3. підробки відхиляються
const bad = (att, why) => {
  let r;
  try {
    r = replay(att);
  } catch {
    return; // невалідний формат — відхилено
  }
  assert.ok(r.status !== 'complete' || r.ticks !== att.ticks, why);
};
bad({ ...a0, inp: [] }, 'без натискань рівень не пройти');
bad({ ...a0, ticks: a0.ticks - 30 }, 'не можна "скоротити" час');
bad({ ...a0, ticks: a0.ticks + 30 }, 'зайві тики не збігаються з фінішем');
bad({ ...a0, lv: 2 }, 'запис рівня 1 не проходить рівень 3');
bad({ ...a0, inp: a0.inp.map(([t, ax]) => [t + 25, ax]) }, 'зсунуті натискання не проходять рівень так само');
bad({ ...a0, vh: 5000 }, 'неможливий розмір екрана');
bad({ ...a0, inp: [[0, 2]] }, 'неможливий напрям');
bad({ ...a0, inp: [[5, 1], [5, -1]] }, 'дублікати тиків');
bad({ ...a0, ticks: 1e9 }, 'занадто довга спроба');

// 4. бали: пройшов = мінімум 100; максимум 500
assert.equal(amountFor(runPoints([0, 1, 2].map((lv) => ({ lv, coins: 0, ticks: 120 * 600 })))), 100);
assert.equal(runPoints([0, 1, 2].map((lv) => ({ lv, coins: 35, ticks: 1 }))), 500); // стеля 500 тримається
assert.equal(runPoints([0, 1, 2].map((lv) => ({ lv, coins: 20, ticks: 1 }))), 430); // 60 зірок і макс. швидкість — ще не 500
assert.equal(amountFor(99), 0);
assert.equal(amountFor(199), 100);
assert.equal(amountFor(500), 500);

console.log('REPLAY OK');
