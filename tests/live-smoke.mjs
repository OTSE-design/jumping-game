// Перевірка ЖИВОГО сервера (Supabase "Pryvit"): старт → бот грає → фініш → вхід тестовим номером → код.
// Запуск: node tests/live-smoke.mjs   (~80 с: сервер не приймає гру, пройдену швидше, ніж вона триває)
// Потрібен тестовий номер 380000000001 / 123456 в налаштуваннях входу (прибрати перед запуском акції).
import assert from 'node:assert/strict';
import { BACKEND, LEVELS } from '../js/config.js';
import { createSim, begin, step, createRecorder, record, finishRecord } from '../js/sim.js';

const URL_ = BACKEND.url;
const KEY = BACKEND.publishableKey;

async function post(path, body, token) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(URL_ + path, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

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

// 1. аналітика приймає подію
const ev = await fetch(URL_ + '/rest/v1/events', {
  method: 'POST',
  headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
  body: JSON.stringify({ name: 'visit', device: 'live-smoke', source: 'test' }),
});
assert.equal(ev.status, 201, 'events insert');
// а прочитати таблиці з браузерним ключем не можна
const read = await fetch(URL_ + '/rest/v1/codes?select=*', { headers: { apikey: KEY } });
const rows = await read.json().catch(() => null);
assert.ok(read.status >= 400 || (Array.isArray(rows) && rows.length === 0), `codes must not be readable: ${read.status}`);
console.log('events: insert ok, codes not readable');

// 2. старт
const st = await post('/functions/v1/game', { action: 'start', device: 'live-smoke', source: 'test' });
assert.equal(st.status, 200, JSON.stringify(st.data));
const run = { id: st.data.run_id, token: st.data.token };
const t0 = Date.now();
console.log('start ok', run.id);

// 3. бот грає (миттєво), записи як у браузері
const attempts = [];
let simSec = 0;
for (let lv = 0; lv < LEVELS.length; lv++) {
  const s = createSim(lv, 780);
  const rec = createRecorder(lv, 780);
  begin(s);
  while (s.status === 'playing') {
    const a = botAxis(s);
    record(rec, s, a);
    step(s, a);
  }
  assert.equal(s.status, 'complete');
  attempts.push(finishRecord(rec, s));
  simSec += s.tick / 120;
}

// 4. фініш одразу — має бути відхилено як "занадто швидко"? Ні: так ми зіпсуємо забіг. Перевіряємо на окремому.
const st2 = await post('/functions/v1/game', { action: 'start', device: 'live-smoke', source: 'test' });
const fast = await post('/functions/v1/game', { action: 'finish', run_id: st2.data.run_id, token: st2.data.token, attempts });
assert.equal(fast.data.error, 'run_rejected', 'instant finish must be rejected');
const forged = await post('/functions/v1/game', { action: 'finish', run_id: run.id, token: 'wrong', attempts });
assert.equal(forged.data.error, 'run_missing');
console.log('anti-cheat: instant finish rejected, wrong token rejected');

const wait = Math.max(0, simSec * 1000 - (Date.now() - t0) + 2000);
console.log(`waiting ${(wait / 1000).toFixed(0)} s (game time ${simSec.toFixed(0)} s)…`);
await new Promise((r) => setTimeout(r, wait));

const fin = await post('/functions/v1/game', { action: 'finish', run_id: run.id, token: run.token, attempts });
assert.equal(fin.status, 200, JSON.stringify(fin.data));
console.log(`finish ok: ${fin.data.points} points → ${fin.data.amount} UAH`, JSON.stringify(fin.data.levels));

// 5. без входу код не видається
assert.equal((await post('/functions/v1/game', { action: 'claim', run_id: run.id, token: run.token })).status, 401);

// 6. вхід тестовим номером
const otp = await post('/auth/v1/otp', { phone: '+380000000001', channel: 'sms' });
assert.equal(otp.status, 200, 'otp: ' + JSON.stringify(otp.data));
const ver = await post('/auth/v1/verify', { type: 'sms', phone: '+380000000001', token: '123456' });
assert.equal(ver.status, 200, 'verify: ' + JSON.stringify(ver.data));
const jwt = ver.data.access_token;
console.log('phone sign-in ok');

// 7. код
const cl = await post('/functions/v1/game', { action: 'claim', run_id: run.id, token: run.token }, jwt);
assert.equal(cl.status, 200, JSON.stringify(cl.data));
assert.match(cl.data.code, /^JG-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
const me = await post('/functions/v1/game', { action: 'me' }, jwt);
assert.equal(me.data.code, cl.data.code);
console.log(`claim ok: ${cl.data.code} −${cl.data.amount} UAH until ${cl.data.expires_at}${cl.data.kept_better ? ' (kept better existing code)' : ''}`);

// 8. сторінка персоналу не пускає звичайного гравця
assert.equal((await post('/functions/v1/staff', { action: 'whoami' }, jwt)).status, 403);
assert.equal((await post('/functions/v1/staff', { action: 'whoami' })).status, 401);
console.log('staff API: guest 403, anonymous 401');

console.log('\nLIVE SMOKE OK');
