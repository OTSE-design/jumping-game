// Баланс балів: два боти грають на справжній фізиці (sim.js), без браузера, за секунди.
//   FAST   — летить найкоротшим шляхом, зірки бере лише по дорозі;
//   GREEDY — звертає за зірками.
// Запуск: node tests/bots.mjs. Після зміни рівнів/фізики/балів дивіться, щоб 500 лишалось важким:
// GREEDY має бути помітно нижче 500, обидва боти мають пройти всі рівні (вихід 1, якщо ні).
const R = new URL('../js/', import.meta.url).href;
const { CONFIG: C, LEVELS } = await import(R + 'config.js');
const { createSim, begin, step } = await import(R + 'sim.js');
const { levelPoints, runPoints } = await import(R + 'score.js');
const { chooseAxis } = await import('./bot-policy.mjs');
function play(li, greedy) {
  const s = createSim(li, 700);
  begin(s);
  const mem = {};
  let ticks = 0;
  while (s.status === 'playing' && ticks < 120 * 300) {
    step(s, chooseAxis(s.player, s.level, C, mem, greedy));
    s.events.length = 0;
    ticks++;
  }
  return { ok: s.status === 'complete', coins: s.coins, total: s.level.coins.length, ticks, sec: ticks / 120 };
}
let failed = false;
for (const greedy of [false, true]) {
  const res = LEVELS.map((_, i) => play(i, greedy));
  const pts = res.map((r, i) => levelPoints(i, r.coins, r.ticks));
  const total = runPoints(res.map((r, i) => ({ lv: i, ticks: r.ticks, coins: r.coins })));
  if (res.some((r) => !r.ok)) failed = true;
  console.log(greedy ? 'GREEDY' : 'FAST  ', res.map((r, i) => `L${i + 1} ${r.ok ? 'ok' : 'FAIL'} ${r.coins}/${r.total}★ ${r.sec.toFixed(1)}s ${pts[i].total}p`).join(' | '), '→', total);
}
process.exit(failed ? 1 : 0);
