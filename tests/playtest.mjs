// Автоматичний плейтест: бот проходить усі рівні в мобільному Chromium (емуляція iPhone).
// Перевіряє: (1) кожен рівень проходимий, (2) жоден обов'язковий проміжок не більший за стрибок,
// (3) немає помилок у консолі, (4) вага сторінки.
//
// Запуск:  node tests/playtest.mjs            (сам піднімає локальний сервер)
// Вихід 0 = усе гаразд, 1 = провал.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require(join(process.env.NODE_PATH || '/usr/lib/node_modules', 'playwright'));
}
const { chromium, devices } = playwright;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = join(ROOT, path.endsWith('/') ? path + 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;

const SPEED = 4;
let failed = false;
const fail = (msg) => {
  failed = true;
  console.log('  FAIL', msg);
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

let bytes = 0;
page.on('response', async (r) => {
  try {
    bytes += (await r.body()).length;
  } catch {}
});

await page.goto(`${base}/?debug&speed=${SPEED}`, { waitUntil: 'networkidle' });
console.log(`Payload: ${(bytes / 1024).toFixed(1)} KB (uncompressed)`);
if (bytes > 200 * 1024) fail('payload over 200 KB');

// Статична перевірка: обов'язковий шлях (без платформ, що ламаються) не має проміжків > 0.7 стрибка.
const metrics = await page.evaluate(async () => {
  const { CONFIG, LEVELS } = await import('./js/config.js');
  const { buildLevel } = await import('./js/level.js');
  const jumpH = (CONFIG.JUMP_V ** 2) / (2 * CONFIG.GRAVITY);
  return LEVELS.map((def, i) => {
    const lv = buildLevel(def);
    const ys = lv.platforms.filter((p) => p.type !== 'break').map((p) => p.y).sort((a, b) => b - a);
    let maxGap = 0;
    for (let k = 1; k < ys.length; k++) maxGap = Math.max(maxGap, ys[k - 1] - ys[k]);
    return { level: i + 1, jumpH, maxGap, platforms: lv.platforms.length, coins: lv.coins.length };
  });
});
for (const m of metrics) {
  console.log(`Level ${m.level}: ${m.platforms} platforms, ${m.coins} coins, max solid gap ${m.maxGap.toFixed(0)} px / jump ${m.jumpH.toFixed(0)} px`);
  if (m.maxGap > m.jumpH * 0.72) fail(`level ${m.level} has a gap of ${m.maxGap.toFixed(0)} px`);
}

// Бот: цілиться в найвищу надійну платформу, до якої дістане на цьому стрибку.
async function botPlay(levelIndex, timeoutMs) {
  await page.evaluate((i) => {
    window.__game.startLevel(i);
    window.__game.beginPlay();
  }, levelIndex);
  return page.evaluate(
    ({ timeoutMs }) =>
      new Promise((resolve) => {
        const g = window.__game;
        const W = 360;
        const G = 1950;
        const t0 = performance.now();
        let falls = 0;
        const tick = () => {
          const s = g.state;
          if (s === 'complete' || s === 'win') return resolve({ ok: true, falls, coins: g.coins, ms: performance.now() - t0 });
          if (s === 'fail') return resolve({ ok: false, falls: 1, reason: 'fell', y: g.player.y });
          if (performance.now() - t0 > timeoutMs) return resolve({ ok: false, reason: 'timeout', y: g.player.y });
          const p = g.player;
          const feet = p.y + p.h;
          const apex = p.vy < 0 ? feet - (p.vy * p.vy) / (2 * G) : feet;
          const solid = g.level.platforms.filter((pl) => pl.type !== 'break' && !pl.broken);
          // кандидати: вище ніг і нижче за апекс (з запасом)
          let target = null;
          for (const pl of solid) {
            if (pl.y < feet - 4 && pl.y > apex + 12 && (!target || pl.y < target.y)) target = pl;
          }
          if (!target) {
            // падаємо: найближча платформа під ногами
            for (const pl of solid) if (pl.y >= feet && (!target || pl.y < target.y)) target = pl;
          }
          if (target) {
            const tx = target.x + target.w / 2;
            let dx = tx - (p.x + p.w / 2);
            if (dx > W / 2) dx -= W;
            if (dx < -W / 2) dx += W;
            g.setAxis(Math.abs(dx) < 6 ? 0 : Math.sign(dx));
          } else g.setAxis(0);
          requestAnimationFrame(tick);
        };
        tick();
      }),
    { timeoutMs },
  );
}

for (let i = 0; i < metrics.length; i++) {
  let result = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    result = await botPlay(i, 60000);
    if (result.ok) break;
    console.log(`  level ${i + 1} attempt ${attempt}: ${result.reason} at y=${Math.round(result.y)}`);
  }
  if (result.ok) {
    console.log(`Level ${i + 1}: completed by bot in ~${((result.ms * SPEED) / 1000).toFixed(0)} s game time, coins ${result.coins}`);
  } else fail(`bot could not complete level ${i + 1}`);
  await page.waitForTimeout(800);
}

const finalState = await page.evaluate(() => window.__game.state);
if (finalState !== 'win') fail(`expected win screen after last level, got "${finalState}"`);
const code = await page.textContent('.prize-code').catch(() => null);
if (!code || !/^JG-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) fail(`prize code missing or malformed: ${code}`);
else console.log(`Prize screen OK, code ${code}`);

if (errors.length) fail('console errors: ' + errors.join(' | '));

await browser.close();
server.close();
console.log(failed ? '\nPLAYTEST FAILED' : '\nPLAYTEST PASSED');
process.exit(failed ? 1 : 0);
