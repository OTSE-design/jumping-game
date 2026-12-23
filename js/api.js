// Зв'язок із сервером (Supabase). Без бібліотек — звичайні fetch-запити, щоб гра лишалась легкою.
//
//   • /functions/v1/game — наша серверна функція: старт забігу, фініш (перевірка + бали), видача коду
//   • /auth/v1/otp, /auth/v1/verify — вхід за номером телефону (SMS-код)
//   • /rest/v1/events — анонімна аналітика (таблиця приймає лише запис, читати її звідси не можна)
import { BACKEND } from './config.js';
import { store } from './storage.js';

const URL_ = BACKEND.url.replace(/\/$/, '');
const KEY = BACKEND.publishableKey;
const enabled = !!(URL_ && KEY);

// Анонімний ідентифікатор пристрою — для аналітики "скільки людей", без персональних даних.
let device = store.get('device');
if (!device) {
  device = (crypto.randomUUID?.() || String(Math.random()).slice(2) + Date.now()).toString();
  store.set('device', device);
}

async function request(path, { method = 'POST', body, auth = false, timeout = 15000 } = {}) {
  if (!enabled) throw new ApiError('offline', 'Backend is not configured');
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (auth) {
    const token = await accessToken();
    if (!token) throw new ApiError('no_session', 'Not signed in');
    headers.Authorization = `Bearer ${token}`;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  let res;
  try {
    res = await fetch(URL_ + path, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ctrl.signal });
  } catch {
    throw new ApiError('network', 'Network error');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    const code = data?.error || data?.error_code || data?.code || `http_${res.status}`;
    throw new ApiError(String(code), data?.message || data?.msg || data?.error_description || text, res.status);
  }
  return data;
}

export class ApiError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ---------- Сесія (вхід за телефоном) ----------
function getSession() {
  return store.get('session', null);
}
function setSession(s) {
  store.set('session', s ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, phone: s.user?.phone || s.phone } : null);
}

async function accessToken() {
  const s = getSession();
  if (!s) return null;
  const now = Math.floor(Date.now() / 1000);
  if (s.expires_at && s.expires_at - 60 > now) return s.access_token;
  // токен прострочився — оновлюємо
  try {
    const r = await request('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: s.refresh_token } });
    setSession({ ...r, phone: s.phone });
    return r.access_token;
  } catch (e) {
    if (e.code !== 'network') setSession(null);
    return null;
  }
}

// Українські номери: приймаємо 0XXXXXXXXX, 380XXXXXXXXX, +380 XX XXX XX XX.
export function normalizePhone(input) {
  let d = String(input).replace(/\D/g, '');
  if (d.length === 10 && d.startsWith('0')) d = '38' + d;
  if (d.length === 9) d = '380' + d;
  if (!/^380\d{9}$/.test(d)) return null;
  return '+' + d;
}

export const api = {
  enabled,
  device,

  hasSession() {
    return !!getSession();
  },
  sessionPhone() {
    return getSession()?.phone || null;
  },
  signOut() {
    setSession(null);
  },

  startRun() {
    return request('/functions/v1/game', { body: { action: 'start', device, source: sourceTag() } });
  },
  // { over, amounts: [100, 150, 200] } — на які суми ще є коди
  status() {
    return request('/functions/v1/game', { body: { action: 'status' } });
  },
  finishRun(run) {
    return request('/functions/v1/game', {
      body: { action: 'finish', run_id: run.id, token: run.token, attempts: run.results },
      timeout: 30000,
    });
  },
  claim(run, news = false) {
    const body = { action: 'claim', run_id: run.id, token: run.token };
    if (news) body.news = true;
    return request('/functions/v1/game', { body, auth: true });
  },
  myCode() {
    return request('/functions/v1/game', { body: { action: 'me' }, auth: true });
  },

  sendOtp(phone) {
    return request('/auth/v1/otp', { body: { phone, create_user: true, channel: 'sms' } });
  },
  async verifyOtp(phone, token) {
    const r = await request('/auth/v1/verify', { body: { type: 'sms', phone, token } });
    setSession(r);
    return r;
  },

  // Аналітика: тихо, без помилок і без очікування.
  event(name, props = {}) {
    if (!enabled) return;
    fetch(URL_ + '/rest/v1/events', {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ name, device, source: sourceTag(), props }),
      keepalive: true,
    }).catch(() => {});
  },
};

function sourceTag() {
  const q = new URLSearchParams(location.search);
  const utm = q.get('utm_source');
  if (utm) return utm.slice(0, 40);
  return /Instagram/i.test(navigator.userAgent) ? 'instagram' : /FBAN|FBAV/i.test(navigator.userAgent) ? 'facebook' : 'direct';
}
