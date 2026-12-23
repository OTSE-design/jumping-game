// Перевірка бази без Supabase: міграція на вбудованому Postgres (PGlite) + правила видачі кодів.
// Запуск: node tests/db.test.mjs
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite({ extensions: { pgcrypto } });

// Мінімальна імітація того, що в Supabase вже є: ролі та auth.users.
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema extensions;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), phone text, created_at timestamptz default now());
`);
for (const f of readdirSync('supabase/migrations').sort()) {
  await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
}

const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => Object.values((await q(sql, params))[0])[0];

const [u1] = await q(`insert into auth.users (phone) values ('380671112233') returning id`);
const [u2] = await q(`insert into auth.users (phone) values ('380501112233') returning id`);
const [st] = await q(`insert into auth.users (phone) values (null) returning id`);
await q(`insert into staff (user_id, display_name, venue) values ($1, 'Оля', 'Центр')`, [st.id]);

// забіг, "пройдений" з потрібною сумою; час старту зсуваємо, щоб пройти перевірку швидкості
async function wonRun(amount, simSeconds = 60) {
  const s = await one(`select start_run('dev', 'test', 'ip1')`);
  await q(`update runs set created_at = now() - interval '5 minutes' where id = $1`, [s.run_id]);
  const f = await one(`select finish_run($1, $2, $3, $4, $5, '[]'::jsonb, null)`, [s.run_id, s.token, amount + 23, amount, simSeconds]);
  assert.equal(f.amount, amount, JSON.stringify(f));
  return s;
}
const claim = (run, user, phone) => one(`select claim_code($1, $2, $3, $4)`, [run.run_id, run.token, user.id, phone]);

// 1. перший код
const r1 = await wonRun(100);
const c1 = await claim(r1, u1, '380671112233');
assert.match(c1.code, /^JG-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
assert.equal(c1.amount, 100);
assert.equal(c1.kept_better, false);

// 2. кращий результат замінює старий код
const r2 = await wonRun(300);
const c2 = await claim(r2, u1, '380671112233');
assert.equal(c2.amount, 300);
assert.notEqual(c2.code, c1.code);
const old = await one(`select lookup_code($1)`, [c1.code]);
assert.equal(old.status, 'replaced');
assert.equal(old.active_code.code, c2.code, 'підтримка бачить діючий кращий код');

// 3. гірший результат — новий код не видається, діє кращий
const r3 = await wonRun(200);
const c3 = await claim(r3, u1, '380671112233');
assert.equal(c3.kept_better, true);
assert.equal(c3.code, c2.code);
assert.equal(await one(`select count(*)::int from codes where user_id = $1`, [u1.id]), 2);

// 4. той самий забіг двічі не дає двох кодів, і чужий користувач його не забере
assert.equal((await claim(r2, u1, '380671112233')).code, c2.code);
assert.equal((await claim(r2, u2, '380501112233')).error, 'run_missing');

// 5. неправильний токен
assert.equal((await one(`select claim_code($1, 'bad', $2, 'x')`, [r2.run_id, u2.id])).error, 'run_missing');

// 6. занадто швидко (запис каже 60 с гри, а від старту минуло 5 с)
{
  const s = await one(`select start_run('dev', 'test', 'ip1')`);
  await q(`update runs set created_at = now() - interval '5 seconds' where id = $1`, [s.run_id]);
  const f = await one(`select finish_run($1, $2, 150, 100, 60, '[]'::jsonb, null)`, [s.run_id, s.token]);
  assert.equal(f.error, 'run_rejected');
  assert.equal(await one(`select reject_reason from runs where id = $1`, [s.run_id]), 'too_fast');
  assert.equal((await claim(s, u2, '380501112233')).error, 'run_rejected');
}

// 7. погашення: один раз, повторно — ні
const red = await one(`select redeem_code($1, $2, 'bolt', 'замовлення 123')`, [c2.code.toLowerCase(), st.id]);
assert.equal(red.ok, true);
assert.equal(red.info.status, 'used');
assert.equal(red.info.used_by, 'Оля');
const red2 = await one(`select redeem_code($1, $2, 'venue', null)`, [c2.code, st.id]);
assert.equal(red2.error, 'not_active');
assert.equal((await one(`select redeem_code('JG-0000-0000', $1, 'venue', null)`, [st.id])).error, 'not_found');

// 8. після використання можна знову грати і отримати новий код (навіть менший)
const r4 = await wonRun(100);
const c4 = await claim(r4, u1, '380671112233');
assert.equal(c4.kept_better, false);
assert.equal(c4.amount, 100);
assert.equal((await one(`select my_code($1)`, [u1.id])).code, c4.code);

// 9. пошук за телефоном (будь-який формат) і маскування
const list = await one(`select codes_by_phone('+380 67 111 22 33')`);
assert.equal(list.length, 3);
assert.equal(list[0].phone, '+380 67 ••• •• 33');

// 10. акція завершилась і код прострочився
await q(`update settings set campaign_ends_at = now() - interval '1 minute'`);
await q(`update codes set expires_at = now() - interval '1 minute' where code = $1`, [c4.code]);
assert.equal((await one(`select start_run('dev', 'test', 'ip2')`)).error, 'campaign_over');
assert.equal((await one(`select lookup_code($1)`, [c4.code])).status, 'expired');
assert.equal((await one(`select redeem_code($1, $2, 'venue', null)`, [c4.code, st.id])).error, 'not_active');
assert.equal((await one(`select my_code($1)`, [u1.id])).code, undefined);
await q(`update settings set campaign_ends_at = '2027-01-06 23:59:59+02'`);

// 11. ліміт кодів на номер за день
await q(`update settings set max_codes_per_phone_day = 1`);
const r5 = await wonRun(100);
assert.equal((await claim(r5, u2, '380501112233')).amount, 100);
const r6 = await wonRun(400);
assert.equal((await claim(r6, u2, '380501112233')).error, 'daily_limit');
await q(`update settings set max_codes_per_phone_day = null`);

// 12. ліміт стартів з однієї IP
await q(`update settings set max_starts_per_ip_hour = 2`);
await one(`select start_run('d', 's', 'ip9')`);
await one(`select start_run('d', 's', 'ip9')`);
assert.equal((await one(`select start_run('d', 's', 'ip9')`)).error, 'too_many');
await q(`update settings set max_starts_per_ip_hour = 120`);

// 13. воронка рахується
await q(`insert into events (name, device, source) values ('visit', 'a', 'instagram'), ('visit', 'a', 'instagram'), ('visit', 'b', 'direct')`);
const fun = await one(`select funnel(3)`);
assert.equal(fun.length, 3);
assert.equal(fun[0].visitors, 2);
assert.ok(fun[0].codes >= 4);

// 15. коди Bolt: за сумою, один на номер, менший розмір коли більший скінчився
const [u3] = await q(`insert into auth.users (phone) values ('380931112233') returning id`);
const [u4] = await q(`insert into auth.users (phone) values ('380631112233') returning id`);
const [u5] = await q(`insert into auth.users (phone) values ('380661112233') returning id`);
const bolt = (run, user) => one(`select claim_bolt_code($1, $2, $3)`, [run.run_id, run.token, user.id]);
const w = await wonRun(200);
assert.deepEqual(await one(`select game_status()`), { over: false, amounts: [] }, 'кодів ще немає');
assert.equal((await bolt(w, u3)).error, 'no_codes');
await q(`insert into bolt_codes (code, amount) values ('B100', 100), ('B150', 150), ('B200', 200)`);
assert.equal((await one(`select game_status()`)).amounts.length, 3);
assert.equal((await one(`select claim_bolt_code($1, 'bad', $2)`, [w.run_id, u3.id])).error, 'run_missing', 'чужий токен');
const b1 = await bolt(w, u3);
assert.deepEqual([b1.code, b1.amount, b1.already], ['B200', 200, false]);
assert.deepEqual(await bolt(await wonRun(200), u3), { code: 'B200', amount: 200, already: true }, 'другого коду на номер немає');
assert.equal((await one(`select my_bolt_code($1)`, [u3.id])).code, 'B200');
assert.equal((await bolt(w, u4)).error, 'run_missing', 'той самий забіг не дає коду іншому');
assert.deepEqual((await one(`select game_status()`)).amounts, [100, 150]);
assert.equal((await bolt(await wonRun(100), u4)).code, 'B100', 'за малий результат — малий приз, а не 150');
{
  const [ux] = await q(`insert into auth.users (phone) values ('380681112233') returning id`);
  assert.equal((await bolt(await wonRun(200), ux)).code, 'B150', 'коли 200 скінчились — 150');
  await q(`update runs set user_id = null where user_id = $1`, [ux.id]);
  await q(`delete from auth.users where id = $1`, [ux.id]);
}
assert.equal((await bolt(await wonRun(200), u5)).error, 'no_codes', 'код видаленої людини не видається вдруге');
const stock = await one(`select bolt_stock()`);
assert.deepEqual(stock.map((x) => [x.amount, x.free, x.issued]), [[100, 0, 1], [150, 0, 1], [200, 0, 1]]);

// 16. згода на розсилку: поки вимкнено в settings — нічого не зберігається
assert.equal(await one(`select save_news_consent($1, '380931112233')`, [u3.id]), false, 'вимкнено — не пишемо');
assert.equal(await one(`select count(*)::int from news_consent`), 0);
await q(`update settings set news_optin_enabled = true`);
assert.equal(await one(`select save_news_consent($1, '380931112233')`, [u3.id]), true);
assert.equal(await one(`select save_news_consent($1, '380931112233')`, [u3.id]), true, 'повторно без помилки');
assert.equal(await one(`select count(*)::int from news_consent`), 1);
await q(`update settings set news_optin_enabled = false`);

// 14. браузер (anon) може лише додати подію, але нічого не прочитати і не викликати
await db.exec(`set role anon`);
await db.exec(`insert into events (name, device) values ('play', 'x')`);
for (const sql of [`select * from events`, `select * from codes`, `select * from runs`, `select start_run('a','b','c')`, `select my_code(gen_random_uuid())`, `select * from bolt_codes`, `select claim_bolt_code(gen_random_uuid(), 'x', gen_random_uuid())`, `select game_status()`, `select * from news_consent`, `select save_news_consent(gen_random_uuid(), '1')`]) {
  await assert.rejects(db.query(sql), /permission denied/, sql);
}
await assert.rejects(db.query(`insert into events (name) values ('hack')`), /violates check/);
await db.exec(`reset role`);

console.log('DB OK — 16 перевірок пройдено');
