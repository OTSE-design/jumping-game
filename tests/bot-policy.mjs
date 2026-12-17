// Спільний "мозок" тестових ботів: tests/bots.mjs (без браузера), tests/playtest.mjs і tests/live-e2e.mjs (у браузері).
// Функція самодостатня (без замикань): у браузер її передаємо як текст (chooseAxis.toString()).
//
// p — гравець {x,y,w,h,vy}; level — {platforms, coins}; C — CONFIG; mem — об'єкт, що живе між кроками ({});
// greedy — звертати за зірками. Повертає напрям -1 | 0 | 1.
// Ціль обирається лише якщо до неї ВСТИГНЕШ долетіти по горизонталі, і тримається, доки досяжна,
// інакше бот метається між цілями й падає.
export function chooseAxis(p, level, C, mem, greedy) {
  const W = C.VIEW_W;
  const wrapDx = (dx) => (dx > W / 2 ? dx - W : dx < -W / 2 ? dx + W : dx);
  const cx = p.x + p.w / 2;
  const feet = p.y + p.h;
  const apex = p.vy < 0 ? feet - (p.vy * p.vy) / (2 * C.GRAVITY) : feet;
  const JH = (C.JUMP_V * C.JUMP_V) / (2 * C.GRAVITY);
  const aim = (tx) => {
    const dx = wrapDx(tx - cx);
    return Math.abs(dx) < 5 ? 0 : Math.sign(dx);
  };
  // чи встигнемо опинитися над платформою, коли (падаючи) дійдемо до її висоти
  const reach = (pl) => {
    const tl = (-p.vy + Math.sqrt(Math.max(0, p.vy * p.vy + 2 * C.GRAVITY * (pl.y - feet)))) / C.GRAVITY;
    return Math.abs(wrapDx(pl.x + pl.w / 2 - cx)) - pl.w / 2 + 6 <= C.MOVE_MAX * tl * 0.8;
  };
  const solid = level.platforms.filter((pl) => pl.type !== 'break' && !pl.broken);
  const coins = level.coins.filter((c) => !c.taken);

  if (greedy && p.vy < 200) {
    // зірка в повітрі, до якої дотягнемось
    const t = p.vy < 0 ? Math.max(0.05, -p.vy / C.GRAVITY) : 0.3;
    let best = null;
    for (const c of coins) {
      if (c.y < apex - 10 || c.y > feet + 20) continue;
      if (Math.abs(wrapDx(c.x - cx)) > C.MOVE_MAX * (t + 0.35)) continue;
      if (!best || c.y > best.y) best = c;
    }
    if (best) return aim(best.x);
  }

  const above = (pl) => pl.y < feet - 4 && pl.y > apex + 12 && reach(pl);
  let target = mem.lock && solid.includes(mem.lock) && above(mem.lock) ? mem.lock : null;
  if (!target) {
    let score = -1e9;
    for (const pl of solid) {
      if (!above(pl)) continue;
      let sc = -pl.y;
      if (greedy) {
        const n = coins.filter((c) => c.y < pl.y && c.y > pl.y - JH && Math.abs(wrapDx(c.x - (pl.x + pl.w / 2))) < 40).length;
        sc += n * 400;
      }
      if (sc > score) {
        score = sc;
        target = pl;
      }
    }
    mem.lock = target;
  }
  if (!target) {
    for (const pl of solid) if (pl.y >= feet && reach(pl) && (!target || pl.y < target.y)) target = pl;
    if (!target) for (const pl of solid) if (pl.y >= feet && (!target || pl.y < target.y)) target = pl;
  }
  return target ? aim(target.x + target.w / 2) : 0;
}
