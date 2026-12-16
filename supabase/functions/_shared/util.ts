// Спільне для серверних функцій: CORS, відповіді, клієнт бази з секретним ключем, перевірка входу.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

export function fail(error: string, status = 400, extra: Record<string, unknown> = {}) {
  return json({ error, ...extra }, status);
}

function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys);
      if (parsed.default) return parsed.default;
    } catch { /* старий формат нижче */ }
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!legacy) throw new Error('No secret key in function environment');
  return legacy;
}

let admin: SupabaseClient | null = null;
export function db(): SupabaseClient {
  admin ??= createClient(Deno.env.get('SUPABASE_URL')!, secretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

// Користувач із заголовка Authorization (токен після входу за SMS). null — якщо не увійшов.
export async function currentUser(req: Request) {
  const h = req.headers.get('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token || token.startsWith('sb_')) return null; // ключ, а не токен користувача
  const { data, error } = await db().auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user;
}

// Виклик SQL-функції; функції повертають { error } для очікуваних відмов.
export async function rpc<T = Record<string, unknown>>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as T;
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function clientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0].trim() || req.headers.get('cf-connecting-ip') || 'unknown';
}

export const ERROR_STATUS: Record<string, number> = {
  too_many: 429,
  daily_limit: 429,
  campaign_over: 410,
  run_missing: 404,
  run_expired: 410,
  run_rejected: 422,
  not_found: 404,
  not_active: 409,
};
