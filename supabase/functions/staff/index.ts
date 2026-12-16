// Серверна функція для персоналу і власника.
//
// Вхід — email + пароль (акаунт створює власник у Supabase → Authentication → Users),
// плюс рядок у таблиці staff. Без рядка в staff функція нічого не покаже.
//
//   whoami  — ім'я, заклад, роль
//   lookup  — інформація про код (сума, статус, коли й ким погашено, який код у людини діє зараз)
//   redeem  — погасити код (один раз); channel: venue | bolt; note: напр. номер замовлення Bolt
//   phone   — усі коди за номером телефону (для підтримки)
//   stats   — воронка по днях (лише role = admin)
import { cors, json, fail, rpc, currentUser, db, ERROR_STATUS } from '../_shared/util.ts';

const CODE = /^JG-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return fail('method_not_allowed', 405);
  try {
    const user = await currentUser(req);
    if (!user) return fail('no_session', 401);
    const { data: staff } = await db().from('staff').select('display_name, venue, role, active').eq('user_id', user.id).maybeSingle();
    if (!staff || !staff.active) return fail('not_staff', 403);

    const body = JSON.parse((await req.text()) || '{}');
    const code = String(body.code ?? '').trim().toUpperCase();

    switch (body.action) {
      case 'whoami':
        return json({ name: staff.display_name, venue: staff.venue, role: staff.role });

      case 'lookup': {
        if (!CODE.test(code)) return fail('bad_code');
        const r = await rpc('lookup_code', { p_code: code });
        return r && (r as { code?: string }).code ? json(r) : fail('not_found', 404);
      }

      case 'redeem': {
        if (!CODE.test(code)) return fail('bad_code');
        const channel = body.channel === 'bolt' ? 'bolt' : 'venue';
        const note = [staff.venue, String(body.note ?? '').trim()].filter(Boolean).join(' · ').slice(0, 200);
        const r = await rpc<Record<string, unknown>>('redeem_code', { p_code: code, p_staff: user.id, p_channel: channel, p_note: note || null });
        if (typeof r.error === 'string') return json(r, ERROR_STATUS[r.error] ?? 400);
        return json(r);
      }

      case 'phone': {
        const digits = String(body.phone ?? '').replace(/\D/g, '');
        const p = digits.length === 10 && digits.startsWith('0') ? '38' + digits : digits;
        if (!/^380\d{9}$/.test(p)) return fail('bad_phone');
        return json(await rpc('codes_by_phone', { p_phone: p }));
      }

      case 'stats': {
        if (staff.role !== 'admin') return fail('admin_only', 403);
        const days = Math.max(1, Math.min(90, Number(body.days) || 30));
        return json(await rpc('funnel', { p_days: days }));
      }

      default:
        return fail('unknown_action');
    }
  } catch (e) {
    console.error(e);
    return fail('server_error', 500);
  }
});
