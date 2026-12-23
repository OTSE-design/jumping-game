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
import { chooseAxis } from './bot-policy.mjs';

const require = createRequire(import.meta.url);
let playwright;
try {
  playwright = require('playwright');
} catch {
  playwright = require(join(process.env.NODE_PATH || '/usr/lib/node_modules', 'playwright'));
}
const { chromium, devices } = playwright;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { BACKEND, PRIZE } = await import('../js/config.js');
const { replay } = await import('../js/sim.js');
const { runPoints, amountFor } = await import('../js/score.js');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };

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
const mock = { runs: new Map(), finish: null, claims: 0, events: [], news: [] };
// NEWS_OPTIN=1 — перевірити галочку розсилки так, ніби її вже увімкнули в config.js
const NEWS = process.env.NEWS_OPTIN === '1';
// CAMPAIGN_OVER=1 — акція скінчилась: сервер не відкриває забіг, гра має сказати саме це
const OVER = process.env.CAMPAIGN_OVER === '1';
if (NEWS) {
  await page.route('**/js/config.js', async (route) => {
    const res = await route.fetch();
    const src = (await res.text()).replace('newsOptIn: false', 'newsOptIn: true');
    if (!src.includes('newsOptIn: true')) throw new Error('newsOptIn flag not found in config.js');
    return route.fulfill({ response: res, body: src });
  });
}
// NO_CODES=1 — унікальні коди скінчились: телефон не просимо, показуємо BOLT1K
// AMOUNTS=200 — лишились коди тільки цих сум (через кому)
const AMOUNTS = process.env.NO_CODES === '1' ? [] : (process.env.AMOUNTS || '100,150,200').split(',').map(Number);
const EMPTY = !AMOUNTS.some((a) => a <= 150); // бот набирає 300–399 балів → 150 ₴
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
      if (OVER) return reply(400, { error: 'campaign_over' });
      const id = crypto.randomUUID();
      mock.runs.set(id, { token: 'tok-' + id });
      return reply(200, { run_id: id, token: 'tok-' + id });
    }
    if (body.action === 'status') return reply(200, { over: OVER, amounts: AMOUNTS });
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
        return reply(200, { points, amount: amountFor(points), prize: Math.max(0, ...AMOUNTS.filter((a) => a <= amountFor(points))), amounts: AMOUNTS, levels: results });
      } catch (e) {
        mock.finish = { error: e.message };
        return reply(422, { error: 'run_rejected' });
      }
    }
    if (body.action === 'claim') {
      if (req.headers().authorization !== 'Bearer user-jwt') return reply(401, { error: 'no_session' });
      mock.claims++;
      mock.news.push(body.news);
      return reply(200, { code: 'BOLTIK000000', amount: mock.finish.amount, already: false });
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
{
  const sub = await page.textContent('#screen-menu .sub');
  const want = OVER ? /завершилась/ : AMOUNTS.length ? /отримай промокод/ : /розібрали.*без реєстрації/;
  if (!want.test(sub)) fail(`menu says "${sub}"`);
  else console.log(`Menu: ${sub}`);
  if (process.env.SHOT_MENU) await page.screenshot({ path: process.env.SHOT_MENU });
}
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
    async ({ timeoutMs, src }) => {
      const CFG = (await import('./js/config.js')).CONFIG;
      const choose = new Function('return ' + src)();
      const mem = {};
      return new Promise((resolve) => {
        const g = window.__game;
        const t0 = performance.now();
        let falls = 0;
        const tick = () => {
          const s = g.state;
          if (s === 'complete' || s === 'win') return resolve({ ok: true, falls, coins: g.coins, ms: performance.now() - t0 });
          if (s === 'fail') return resolve({ ok: false, falls: 1, reason: 'fell', y: g.player.y });
          if (performance.now() - t0 > timeoutMs) return resolve({ ok: false, reason: 'timeout', y: g.player.y });
          g.setAxis(choose(g.player, g.level, CFG, mem, false));
          requestAnimationFrame(tick);
        };
        tick();
      });
    },
    { timeoutMs, src: chooseAxis.toString() },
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
if (OVER) {
  await page.waitForFunction(() => /завершилась|over/i.test(document.querySelector('#prize')?.textContent || ''), null, { timeout: 10000 })
    .then(() => console.log('Campaign over message OK'))
    .catch(async () => fail(`campaign over: win screen says "${await page.textContent('#prize')}"`));
  await browser.close();
  server.close();
  console.log(failed ? '\nPLAYTEST FAILED' : '\nPLAYTEST PASSED');
  process.exit(failed ? 1 : 0);
}
await page.waitForSelector(EMPTY ? '#prize .prize-card-bolt' : '#prize input[type=tel]', { timeout: 10000 }).catch(() => {});
for (let i = 0; i < 50 && !mock.finish; i++) await page.waitForTimeout(100);
if (!mock.finish || mock.finish.error) fail(`server replay rejected the browser recording: ${mock.finish?.error}`);
else {
  const r = mock.finish;
  console.log(`Server replay: ${r.results.map((x) => `L${x.lv + 1} ${x.coins} stars ${(x.ticks / 120).toFixed(1)} s`).join(', ')} → ${r.points} points → ${r.amount} UAH`);
  for (const x of r.results) if (x.coins !== x.clientCoins) fail(`level ${x.lv + 1}: server counted ${x.coins} stars, browser ${x.clientCoins}`);
  const shown = await page.textContent('#win-points');
  if (!shown.includes(String(r.points))) fail(`win screen shows "${shown}", expected ${r.points} points`);
}

if (!EMPTY) {
  const offer = await page.textContent('#prize .prize-offer').catch(() => '');
  if (!offer.includes(String(mock.finish?.amount))) fail(`offer "${offer}" does not show ${mock.finish?.amount}`);
  if (mock.claims) fail('code claimed before the player asked for it');
  if (process.env.SHOT_PHONE && !NEWS) await page.screenshot({ path: process.env.SHOT_PHONE });
// Галочка розсилки: вимкнена в config — її немає; увімкнена — не позначена, доки гравець не обере
const optin = await page.$('#prize .prize-optin input');
if (!NEWS && optin) fail('newsletter checkbox is shown while PRIZE.newsOptIn is false');
if (NEWS) {
  if (!optin) fail('newsletter checkbox missing with NEWS_OPTIN=1');
  else if (await optin.isChecked()) fail('newsletter checkbox must start unchecked');
  else {
    if (process.env.SHOT_PHONE) await page.screenshot({ path: process.env.SHOT_PHONE });
    await optin.check();
  }
}

// Вхід за телефоном (тестовий номер) і код
await page.fill('#prize input[type=tel]', '+380 00 000 00 01');
await page.click('#prize button[type=submit]');
await page.waitForSelector('#prize input[autocomplete=one-time-code]', { timeout: 5000 });
if (!/до 5 хвилин/.test(await page.textContent('#prize'))) fail('no hint about the SMS delay');
if (process.env.SHOT_OTP) await page.screenshot({ path: process.env.SHOT_OTP });
await page.fill('#prize input[autocomplete=one-time-code]', '000000');
await page.click('#prize button[type=submit]');
await page.waitForFunction(() => /код|code/i.test(document.querySelector('#prize .prize-msg')?.textContent || ''), null, { timeout: 5000 });
await page.fill('#prize input[autocomplete=one-time-code]', '123456');
await page.click('#prize button[type=submit]');
const code = await page.waitForSelector('#prize .prize-code', { timeout: 5000 }).then((e) => e.textContent()).catch(() => null);
if (code !== 'BOLTIK000000') fail(`prize code missing: ${code}`);
else console.log(`Prize screen OK: ${(await page.textContent('#prize .prize-card')).slice(0, 120)}`);
if (!/31 березня/.test(await page.textContent('#prize .prize-date'))) fail('wrong expiry date');
if (await page.evaluate(() => localStorage.length && JSON.stringify(localStorage).includes('tok-') && /pendingClaim\W+\{/.test(JSON.stringify(localStorage)))) fail('pendingClaim not cleared');
  if (mock.news.some((n) => n !== (NEWS ? true : undefined))) fail(`claim news flag wrong: ${JSON.stringify(mock.news)}`);
} else {
  if (await page.$('#prize input')) fail('phone is requested although no codes are left');
  if (mock.claims) fail('claim was called although no codes are left');
  const said = await page.textContent('#prize .prize-msg');
  if (AMOUNTS.length ? !/ще є на 200 ₴ — набери від 400/.test(said) : !/вже розібрали/.test(said)) fail(`sold-out text: "${said}"`);
  // відкладений приз + «Мій код»: кодів уже немає — телефон не просимо
  await page.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.endsWith('device')).replace(/device$/, 'pendingClaim');
    localStorage.setItem(k, JSON.stringify({ id: 'x', token: 'y', points: 350, amount: 150 }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.click('#btn-mycode');
  await page.waitForSelector('#mycode .prize-card-bolt', { timeout: 5000 }).catch(() => fail('my code: no shared card'));
  if (await page.$('#mycode input')) fail('my code: phone requested although no codes are left');
}
const bolt = await page.$eval('#prize .prize-card-bolt .prize-code, #mycode .prize-card-bolt .prize-code', (e) => e.textContent).catch(() => null);
const boltLink = await page.$eval('#prize a.btn-big, #mycode a.btn-big', (e) => e.href).catch(() => null);
if (bolt !== PRIZE.bolt.code || !boltLink || !boltLink.startsWith('https://boltfood.sng.link/')) {
  fail(`Bolt offer card wrong: code ${bolt}, link ${boltLink}`);
} else console.log(`Bolt offer card OK: ${bolt} + link`);
if (!mock.events.includes('visit') || !mock.events.includes('play') || !mock.events.includes('finish')) fail(`analytics events missing: ${mock.events}`);
await page.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
if (process.env.SHOT2) await page.$eval('#prize .prize-card-bolt', (e) => e.scrollIntoView({ block: 'center' })).then(() => page.screenshot({ path: process.env.SHOT2 })).catch(() => {});

// 4xx від імітації сервера (навмисно неправильний SMS-код) браузер пише в консоль — це очікувано
const realErrors = errors.filter((e) => !/Failed to load resource: the server responded with a status of 4\d\d/.test(e));
if (realErrors.length) fail('console errors: ' + realErrors.join(' | '));

await browser.close();
server.close();
console.log(failed ? '\nPLAYTEST FAILED' : '\nPLAYTEST PASSED');
process.exit(failed ? 1 : 0);
