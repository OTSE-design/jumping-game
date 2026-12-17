// Серверна функція гри: start → finish → claim (+ me).
//
//   start  — записує час старту забігу, повертає run_id і секретний token
//   finish — ПЕРЕПРОГРАЄ записані натискання тим самим кодом, що й гра (sim.js), сам рахує бали.
//            Підробити бали неможливо: бали = результат перепрогравання, а не число від браузера.
//   claim  — (потрібен вхід за SMS) видає особистий код; правило "діє кращий"
//   me     — (потрібен вхід) поточний активний код
import { cors, json, fail, rpc, currentUser, sha256, clientIp, ERROR_STATUS } from '../_shared/util.ts';
import { replay } from '../_shared/game/sim.js';
import { runPoints, amountFor } from '../_shared/game/score.js';
import { LEVELS, CONFIG } from '../_shared/game/config.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 200_000; // ~3 записи по кілька тисяч натискань

function rpcResult(r: Record<string, unknown>) {
  if (r && typeof r.error === 'string') return fail(r.error, ERROR_STATUS[r.error] ?? 400);
  return json(r);
}

async function start(body: Record<string, unknown>, req: Request) {
  const salt = Deno.env.get('IP_HASH_SALT') || Deno.env.get('SUPABASE_URL') || '';
  const ipHash = (await sha256(salt + clientIp(req))).slice(0, 32);
  const r = await rpc('start_run', {
    p_device: String(body.device ?? '').slice(0, 64),
    p_source: String(body.source ?? '').slice(0, 40),
    p_ip_hash: ipHash,
  });
  return rpcResult(r);
}

async function finish(body: Record<string, unknown>) {
  const runId = String(body.run_id ?? '');
  const token = String(body.token ?? '');
  if (!UUID.test(runId)) return fail('run_missing', 404);
  const attempts = body.attempts;
  let reject: string | null = null;
  let points = 0;
  let amount = 0;
  let simSeconds = 0;
  const results: unknown[] = [];

  try {
    if (!Array.isArray(attempts) || attempts.length !== LEVELS.length) throw new Error('need one attempt per level');
    attempts.forEach((a, i) => {
      if (!a || a.lv !== i) throw new Error('attempts out of order');
    });
    const replays = attempts.map((a) => replay({ lv: a.lv, vh: a.vh, ticks: a.ticks, inp: a.inp }));
    for (const r of replays) {
      // запис має закінчитись проходженням рівня рівно на тому кроці, який указав браузер
      if (r.status !== 'complete') throw new Error(`level ${r.lv + 1} not completed (${r.status})`);
      if (r.ticks !== attempts[r.lv].ticks) throw new Error(`level ${r.lv + 1} tick mismatch`);
      results.push({ lv: r.lv, coins: r.coins, ticks: r.ticks });
    }
    points = runPoints(results as { lv: number; coins: number; ticks: number }[]);
    amount = amountFor(points);
    simSeconds = replays.reduce((s, r) => s + r.ticks, 0) * CONFIG.TICK;
  } catch (e) {
    reject = `replay: ${(e as Error).message}`.slice(0, 200);
  }

  // зберігаємо компактно: лише те, що потрібно для повторної перевірки
  const stored = Array.isArray(attempts)
    ? attempts.slice(0, LEVELS.length).map((a) => ({ lv: a?.lv, vh: a?.vh, ticks: a?.ticks, inp: a?.inp }))
    : null;
  const r = await rpc('finish_run', {
    p_run: runId,
    p_token: token,
    p_points: points,
    p_amount: amount,
    p_sim_seconds: simSeconds,
    p_attempts: stored,
    p_reject: reject,
  });
  if (r && !r.error) return json({ ...r, levels: results });
  return rpcResult(r);
}

async function claim(body: Record<string, unknown>, req: Request) {
  const user = await currentUser(req);
  if (!user) return fail('no_session', 401);
  if (!user.phone || !user.phone_confirmed_at) return fail('phone_not_verified', 403);
  if (!UUID.test(String(body.run_id ?? ''))) return fail('run_missing', 404);
  const r = await rpc('claim_code', {
    p_run: String(body.run_id ?? ''),
    p_token: String(body.token ?? ''),
    p_user: user.id,
    p_phone: user.phone,
  });
  if (r && !r.error && r.code) {
    if (body.news === true) await newsConsent(user.id, user.phone);
    return json({ ...r, bolt: await boltCode(user.id, r.amount) });
  }
  return rpcResult(r);
}

// Згода на розсилку (галочка, поки вимкнена). Сервер записує її, лише коли
// settings.news_optin_enabled = true; помилка не заважає видати код.
async function newsConsent(userId: string, phone: string) {
  try {
    await rpc('save_news_consent', { p_user: userId, p_phone: phone });
  } catch (e) {
    console.error('save_news_consent', e);
  }
}

// Промокод Bolt Food до нашого коду. Помилка тут не заважає видати наш код.
async function boltCode(userId: string, amount: unknown) {
  try {
    return (await rpc('bolt_code_for', { p_user: userId, p_amount: Number(amount) })) ?? null;
  } catch (e) {
    console.error('bolt_code_for', e);
    return null;
  }
}

async function me(req: Request) {
  const user = await currentUser(req);
  if (!user) return fail('no_session', 401);
  const r = await rpc('my_code', { p_user: user.id });
  if (r && r.code) return json({ ...r, bolt: await boltCode(user.id, r.amount) });
  return json(r);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('method_not_allowed', 405);
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY) return fail('too_large', 413);
    const body = JSON.parse(raw || '{}');
    switch (body.action) {
      case 'start': return await start(body, req);
      case 'finish': return await finish(body);
      case 'claim': return await claim(body, req);
      case 'me': return await me(req);
      default: return fail('unknown_action', 400);
    }
  } catch (e) {
    console.error(e);
    return fail('server_error', 500);
  }
});
