// Надсилання SMS з кодом входу (Supabase Auth "Send SMS hook").
//
// Supabase генерує код і викликає цю функцію; функція надсилає SMS через TurboSMS (Україна).
// Потрібні секрети функції (Supabase → Edge Functions → Secrets):
//   SEND_SMS_HOOK_SECRET  — підпис хука (v1,whsec_...), той самий, що в налаштуваннях хука
//   TURBOSMS_TOKEN        — токен з кабінету TurboSMS
//   TURBOSMS_SENDER       — затверджене ім'я відправника (альфа-ім'я) у TurboSMS
//   TURBOSMS_FALLBACK_SENDER — (необов'язково) запасне ім'я, поки основне на модерації:
//                           TurboSMS відповідає NOT_ALLOWED_MESSAGE_SENDER, і ми пробуємо запасне
// Поки TURBOSMS_TOKEN не задано, функція відмовляє з поясненням (працюють лише тестові номери).
import { Webhook } from 'npm:standardwebhooks@1.0.0';

function hookError(message: string, status = 500) {
  return new Response(JSON.stringify({ error: { http_code: status, message } }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  const payload = await req.text();
  const secret = (Deno.env.get('SEND_SMS_HOOK_SECRET') || '').replace('v1,whsec_', '');
  if (!secret) return hookError('SEND_SMS_HOOK_SECRET is not set');

  let user: { phone?: string };
  let sms: { otp?: string };
  try {
    ({ user, sms } = new Webhook(secret).verify(payload, Object.fromEntries(req.headers)) as {
      user: { phone?: string };
      sms: { otp?: string };
    });
  } catch {
    return hookError('invalid signature', 401);
  }

  const token = Deno.env.get('TURBOSMS_TOKEN');
  const sender = Deno.env.get('TURBOSMS_SENDER');
  if (!token || !sender) return hookError('SMS provider is not configured yet');

  const phone = String(user?.phone ?? '').replace(/\D/g, '');
  const text = `${sms?.otp} — код для гри «Стрибай!». Нікому його не повідомляй.`;
  const send = async (from: string) => {
    const res = await fetch('https://api.turbosms.ua/message/send.json', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipients: [phone], sms: { sender: from, text } }),
    });
    const out = await res.json().catch(() => ({}));
    // TurboSMS: response_code 0/800-802 — прийнято
    const code = Number(out?.response_code);
    return { ok: res.ok && (code === 0 || (code >= 800 && code <= 802)), status: res.status, out };
  };
  let r = await send(sender);
  const fallback = Deno.env.get('TURBOSMS_FALLBACK_SENDER');
  if (!r.ok && fallback && r.out?.response_status === 'NOT_ALLOWED_MESSAGE_SENDER') {
    // мітка для перевірки: поки вона є в логах, основне ім'я ще не дозволене
    console.warn('turbosms sender_fallback', sender, '->', fallback);
    r = await send(fallback);
  }
  if (!r.ok) {
    console.error('turbosms', r.status, JSON.stringify(r.out).slice(0, 300));
    return hookError(`SMS send failed: ${r.out?.response_status ?? r.status}`);
  }
  return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
});
