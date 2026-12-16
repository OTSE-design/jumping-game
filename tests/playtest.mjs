// Автоматичний плейтест: бот проходить усі рівні в мобільному Chromium (емуляція iPhone).
// Перевіряє: (1) кожен рівень проходимий, (2) жоден обов'язковий проміжок не більший за стрибок,
// (3) немає помилок у консолі, (4) вага сторінки, (5) весь шлях до коду: сервер (імітація) ПЕРЕПРОГРАЄ
// записані в браузері натискання тим самим sim.js і отримує той самий результат, далі вхід за SMS і код.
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
const { BACKEND } = await import('../js/config.js');
const { replay } = await import('../js/sim.js');
const { runPoints, amountFor } = await import('../js/score.js');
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

// ---------- Імітація сервера Supabase (та сама логіка перевірки, що в supabase/functions/game) ----------
const mock = { runs: new Map(), finish: null, claims: 0, events: [] };
await page.route(BACKEND.url + '/**', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  const reply = (status, data) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  if (url.pathname === '/rest/v1/events') {
    mock.events.push(body.name);
    return reply(201, {});
  }
  if (url.pathname === '/auth/v1/otp') return body.phone === '+380000000001' ? reply(200, {}) : reply(400, { error_code: 'sms_send_failed' });
  if (url.pathname === '/auth/v1/verify') {
    if (body.token !== '123456') return reply(403, { error_code: 'otp_expired' });
    return reply(200, { access_token: 'user-jwt', refresh_token: 'r', expires_at: Math.floor(Date.now() / 1000) + 3600, user: { phone: '380000000001' } });
  }
  if (url.pathname === '/functions/v1/game') {
    if (body.action === 'start') {
      const id = crypto.randomUUID();
      mock.runs.set(id, { token: 'tok-' + id });
      return reply(200, { run_id: id, token: 'tok-' + id });
    }
    if (body.action === 'finish') {
      const run = mock.runs.get(body.run_id);
      if (!run || run.token !== body.token) return reply(404, { error: 'run_missing' });
      try {
        const results = body.attempts.map((a, i) => {
          if (a.lv !== i) throw new Error('order');
          const r = replay({ lv: a.lv, vh: a.vh, ticks: a.ticks, inp: a.inp });
          if (r.status !== 'complete' || r.ticks !== a.ticks) throw new Error(`level ${i + 1}: ${r.status} at ${r.ticks}/${a.ticks}`);
          return { lv: r.lv, coins: r.coins, ticks: r.ticks, clientCoins: a.c };
        });
        const points = runPoints(results);
        mock.finish = { results, points, amount: amountFor(points) };
        return reply(200, { points, amount: amountFor(points), levels: results });
      } catch (e) {
        mock.finish = { error: e.message };
        return reply(422, { error: 'run_rejected' });
      }
    }
    if (body.action === 'claim') {
      if (req.headers().authorization !== 'Bearer user-jwt') return reply(401, { error: 'no_session' });
      mock.claims++;
      return reply(200, { code: 'JG-TEST-2026', amount: mock.finish.amount, expires_at: '2027-01-06T21:59:59Z', kept_better: false });
    }
  }
  return reply(404, { error: 'unmocked ' + url.pathname });
});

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
async function botPlay(levelIndex, timeoutMs, first) {
  await page.evaluate(({ i, first }) => {
    if (first) window.__game.playRun();
    else window.__game.startLevel(i);
    window.__game.beginPlay();
  }, { i: levelIndex, first });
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
    result = await botPlay(i, 60000, i === 0 && attempt === 1);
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

// Сервер перепрограв запис браузера і отримав ті самі зірки
await page.waitForSelector('#prize input[type=tel]', { timeout: 10000 }).catch(() => {});
if (!mock.finish || mock.finish.error) fail(`server replay rejected the browser recording: ${mock.finish?.error}`);
else {
  const r = mock.finish;
  console.log(`Server replay: ${r.results.map((x) => `L${x.lv + 1} ${x.coins} stars ${(x.ticks / 120).toFixed(1)} s`).join(', ')} → ${r.points} points → ${r.amount} UAH`);
  for (const x of r.results) if (x.coins !== x.clientCoins) fail(`level ${x.lv + 1}: server counted ${x.coins} stars, browser ${x.clientCoins}`);
  const shown = await page.textContent('#win-points');
  if (!shown.includes(String(r.points))) fail(`win screen shows "${shown}", expected ${r.points} points`);
}

// Вхід за телефоном (тестовий номер) і код
await page.fill('#prize input[type=tel]', '+380 00 000 00 01');
await page.click('#prize button[type=submit]');
await page.waitForSelector('#prize input[autocomplete=one-time-code]', { timeout: 5000 });
await page.fill('#prize input[autocomplete=one-time-code]', '000000');
await page.click('#prize button[type=submit]');
await page.waitForFunction(() => /код|code/i.test(document.querySelector('#prize .prize-msg')?.textContent || ''), null, { timeout: 5000 });
await page.fill('#prize input[autocomplete=one-time-code]', '123456');
await page.click('#prize button[type=submit]');
const code = await page.waitForSelector('#prize .prize-code', { timeout: 5000 }).then((e) => e.textContent()).catch(() => null);
if (code !== 'JG-TEST-2026') fail(`prize code missing: ${code}`);
else console.log(`Prize screen OK, code ${code}, QR ${(await page.$('#prize .prize-qr svg')) ? 'rendered' : 'MISSING'}`);
if (!(await page.$('#prize .prize-qr svg'))) fail('QR missing');
if (!mock.events.includes('visit') || !mock.events.includes('play') || !mock.events.includes('finish')) fail(`analytics events missing: ${mock.events}`);
await page.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});

// 4xx від імітації сервера (навмисно неправильний SMS-код) браузер пише в консоль — це очікувано
const realErrors = errors.filter((e) => !/Failed to load resource: the server responded with a status of 4\d\d/.test(e));
if (realErrors.length) fail('console errors: ' + realErrors.join(' | '));

await browser.close();
server.close();
console.log(failed ? '\nPLAYTEST FAILED' : '\nPLAYTEST PASSED');
process.exit(failed ? 1 : 0);
