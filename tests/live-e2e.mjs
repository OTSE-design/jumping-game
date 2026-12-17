// Наскрізна перевірка ЖИВОГО сервера в браузері, як у гостя з Instagram:
// телефон (iPhone, браузер Instagram) → гра 3 рівні в реальному часі → вхід тестовим номером → код + QR →
// сторінка персоналу: вхід, перевірка коду, погашення, повторна перевірка показує «використано».
//
// Запуск:  QA_EMAIL=... QA_PASS=... node tests/live-e2e.mjs [адреса сайту]
//   без адреси збирає dist/ і піднімає локальний сервер (сервер гри — живий Supabase з js/config.js);
//   з адресою (напр. https://stryby.pages.dev) перевіряє опублікований сайт.
// Потрібно: тестовий номер 380000000001 / 123456 у налаштуваннях входу і акаунт персоналу (QA_EMAIL / QA_PASS).
// Гра йде в реальному часі (~1.5 хв): сервер не приймає гру, пройдену швидше, ніж вона триває.
// УВАГА: погашає код тестового номера по-справжньому.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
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

const { QA_EMAIL, QA_PASS } = process.env;
if (!QA_EMAIL || !QA_PASS) {
  console.log('Set QA_EMAIL and QA_PASS (staff test account).');
  process.exit(2);
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
let base = process.argv[2]?.replace(/\/$/, '');
let server = null;
if (!base) {
  execFileSync('bash', [join(ROOT, 'tools/build.sh')], { stdio: 'ignore' });
  const DIST = join(ROOT, 'dist');
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(DIST, path.endsWith('/') ? path + 'index.html' : path);
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
}

let failed = false;
const fail = (msg) => {
  failed = true;
  console.log('  FAIL', msg);
};
const SHOTS = process.env.SHOTS; // тека для скріншотів (необов'язково)
const shot = async (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });

const IG_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.0.0 (iPhone14,5; iOS 18_1; uk_UA; uk; scale=3.00; 1170x2532; 0)';
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], userAgent: IG_UA, locale: 'uk-UA' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('dialog', (d) => d.accept());

console.log(`Site: ${base}`);
await page.goto(`${base}/?debug&utm_source=instagram&utm_campaign=qa`, { waitUntil: 'networkidle' });
await shot(page, '1-menu');

async function botPlay(levelIndex, first) {
  await page.evaluate(({ i, first }) => {
    if (first) window.__game.playRun();
    else window.__game.startLevel(i);
    window.__game.beginPlay();
  }, { i: levelIndex, first });
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const g = window.__game;
        const t0 = performance.now();
        const tick = () => {
          const s = g.state;
          if (s === 'complete' || s === 'win') return resolve({ ok: true, ms: performance.now() - t0 });
          if (s === 'fail') return resolve({ ok: false, reason: 'fell' });
          if (performance.now() - t0 > 120000) return resolve({ ok: false, reason: 'timeout' });
          const p = g.player;
          const feet = p.y + p.h;
          const apex = p.vy < 0 ? feet - (p.vy * p.vy) / (2 * 1950) : feet;
          const solid = g.level.platforms.filter((pl) => pl.type !== 'break' && !pl.broken);
          let target = null;
          for (const pl of solid) if (pl.y < feet - 4 && pl.y > apex + 12 && (!target || pl.y < target.y)) target = pl;
          if (!target) for (const pl of solid) if (pl.y >= feet && (!target || pl.y < target.y)) target = pl;
          if (target) {
            let dx = target.x + target.w / 2 - (p.x + p.w / 2);
            if (dx > 180) dx -= 360;
            if (dx < -180) dx += 360;
            g.setAxis(Math.abs(dx) < 6 ? 0 : Math.sign(dx));
          } else g.setAxis(0);
          requestAnimationFrame(tick);
        };
        tick();
      }),
  );
}

// Рівні йдуть одним забігом: якщо бот впаде, сервер почне новий запис з рівня 1.
let won = false;
for (let attempt = 1; attempt <= 3 && !won; attempt++) {
  let ok = true;
  for (let i = 0; i < 3; i++) {
    const r = await botPlay(i, i === 0);
    if (!r.ok) {
      console.log(`  attempt ${attempt}: level ${i + 1} ${r.reason}`);
      ok = false;
      break;
    }
    console.log(`Level ${i + 1}: ${(r.ms / 1000).toFixed(1)} s`);
    await page.waitForTimeout(800);
  }
  won = ok && (await page.evaluate(() => window.__game.state)) === 'win';
}
if (!won) fail('bot did not win');

// Живий сервер перепрограє запис і повертає бали
const tel = await page.waitForSelector('#prize input[type=tel]', { timeout: 20000 }).catch(() => null);
if (!tel) fail('phone field did not appear (server finish failed?)');
const points = await page.textContent('#win-points').catch(() => '?');
console.log(`Server points: ${points}`);
await shot(page, '2-win');

await page.fill('#prize input[type=tel]', '+380 00 000 00 01');
await page.click('#prize button[type=submit]');
await page.waitForSelector('#prize input[autocomplete=one-time-code]', { timeout: 15000 });
await page.fill('#prize input[autocomplete=one-time-code]', '123456');
await page.click('#prize button[type=submit]');
const codeEl = await page.waitForSelector('#prize .prize-code', { timeout: 20000 }).catch(() => null);
const msg = await page.textContent('#prize .prize-msg').catch(() => '');
const code = codeEl ? (await codeEl.textContent()).trim() : null;
if (!code) fail(`no code shown (message: "${msg}")`);
else console.log(`Code: ${code}, QR ${(await page.$('#prize .prize-qr svg')) ? 'rendered' : 'MISSING'}`);
if (!(await page.$('#prize .prize-qr svg'))) fail('QR missing');
await shot(page, '3-code');

// Персонал
if (code) {
  const staff = await ctx.newPage();
  staff.on('pageerror', (e) => errors.push('staff: ' + e.message));
  staff.on('dialog', (d) => d.accept());
  await staff.goto(`${base}/staff/`, { waitUntil: 'networkidle' });
  await staff.fill('#login-email', QA_EMAIL);
  await staff.fill('#login-pass', QA_PASS);
  await staff.click('#form-login button[type=submit]');
  await staff.waitForSelector('#view-app:not([hidden])', { timeout: 15000 }).catch(() => fail('staff login failed'));
  await staff.fill('#code-input', code);
  await staff.click('#form-code button[type=submit]');
  await staff.waitForSelector('#code-result button.btn-main', { timeout: 15000 }).catch(() => fail('code not shown as active'));
  await shot(staff, '4-staff-active');
  await staff.click('#code-result button.btn-main');
  await staff.waitForTimeout(3000);
  await staff.fill('#code-input', code);
  await staff.click('#form-code button[type=submit]');
  await staff.waitForTimeout(3000);
  const card = (await staff.textContent('#code-result')) || '';
  if ((await staff.$('#code-result button.btn-main')) || !/використ|погаш/i.test(card)) fail(`code not redeemed: ${card.slice(0, 120)}`);
  else console.log('Staff: login, check, redeem OK');
  await shot(staff, '5-staff-used');

  const tab = await staff.$('#btn-tab-stats:not([hidden])');
  if (tab) {
    await tab.click();
    await staff.waitForTimeout(3000);
    const stats = (await staff.textContent('#stats-result')) || '';
    console.log(`Stats tab: ${stats.length > 20 ? 'OK' : 'EMPTY'}`);
    await shot(staff, '6-staff-stats');
  }
}

if (errors.length) fail('console errors: ' + errors.join(' | '));
await browser.close();
server?.close();
console.log(failed ? '\nLIVE E2E FAILED' : '\nLIVE E2E PASSED');
process.exit(failed ? 1 : 0);
