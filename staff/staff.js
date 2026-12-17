// Сторінка персоналу: вхід email+пароль, перевірка й погашення кодів, пошук за телефоном, статистика.
import { BACKEND } from '../js/config.js';

const URL_ = BACKEND.url.replace(/\/$/, '');
const KEY = BACKEND.publishableKey;
const $ = (id) => document.getElementById(id);
const SKEY = 'jg_staff_session';

// ---------- Сесія ----------
let session = null;
try {
  session = JSON.parse(localStorage.getItem(SKEY) || 'null');
} catch {
  session = null;
}
function saveSession(s) {
  session = s ? { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at } : null;
  try {
    if (session) localStorage.setItem(SKEY, JSON.stringify(session));
    else localStorage.removeItem(SKEY);
  } catch { /* приватний режим — сесія лише до закриття вкладки */ }
}

async function http(path, body, token) {
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(URL_ + path, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error('Немає зв’язку з сервером. Перевірте інтернет.'), { code: 'network' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.msg || data.message || data.error_description || data.error || `HTTP ${res.status}`);
    err.code = data.error || data.error_code || `http_${res.status}`;
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

async function token() {
  if (!session) return null;
  if (session.expires_at - 60 > Date.now() / 1000) return session.access_token;
  try {
    saveSession(await http('/auth/v1/token?grant_type=refresh_token', { refresh_token: session.refresh_token }));
    return session.access_token;
  } catch {
    saveSession(null);
    return null;
  }
}

async function call(action, extra = {}) {
  const tk = await token();
  if (!tk) {
    showLogin();
    throw Object.assign(new Error('Увійдіть ще раз.'), { code: 'no_session' });
  }
  try {
    return await http('/functions/v1/staff', { action, ...extra }, tk);
  } catch (e) {
    if (e.status === 401) {
      saveSession(null);
      showLogin();
    }
    throw e;
  }
}

// ---------- Допоміжне ----------
function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) if (c != null && c !== false) e.append(c);
  return e;
}
const uah = (n) => `${Number(n).toLocaleString('uk-UA')}\u00a0₴`;
const dt = (iso) => (iso ? new Date(iso).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' }) : '—');
const STATUS = {
  active: ['Активний', 'ok'],
  used: ['Вже використано', 'bad'],
  replaced: ['Замінено кращим кодом', 'bad'],
  expired: ['Термін минув', 'bad'],
};
const ERR = {
  bad_code: 'Код має вигляд JG-XXXX-XXXX.',
  not_found: 'Такого коду немає. Перевірте, чи правильно введено.',
  not_staff: 'Цей акаунт не має доступу. Зверніться до власника.',
  bad_phone: 'Введіть український номер, напр. +380 67 123 45 67.',
  invalid_credentials: 'Неправильний email або пароль.',
  network: 'Немає зв’язку з сервером. Перевірте інтернет.',
};
const errText = (e) => ERR[e.code] || e.message || 'Помилка. Спробуйте ще раз.';

function normCode(v) {
  const s = v.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^JG/, '');
  if (s.length !== 8) return v.trim().toUpperCase();
  return `JG-${s.slice(0, 4)}-${s.slice(4)}`;
}

// ---------- Картка коду ----------
function codeCard(info, { onRedeemed } = {}) {
  const [label, tone] = STATUS[info.status] || [info.status, 'bad'];
  const card = el('article', { class: `card code-card tone-${tone}` },
    el('div', { class: 'code-head' },
      el('span', { class: 'code-amount' }, `−${info.amount} ₴`),
      el('span', { class: `badge badge-${tone}` }, label),
    ),
    el('div', { class: 'code-text' }, info.code),
    el('dl', { class: 'facts' },
      el('dt', {}, 'Телефон'), el('dd', {}, info.phone || '—'),
      el('dt', {}, 'Видано'), el('dd', {}, dt(info.created_at)),
      el('dt', {}, 'Діє до'), el('dd', {}, dt(info.expires_at)),
      info.used_at && el('dt', {}, 'Використано'),
      info.used_at && el('dd', {}, `${dt(info.used_at)} · ${info.used_channel === 'bolt' ? 'Bolt' : 'заклад'}${info.used_by ? ' · ' + info.used_by : ''}${info.used_note ? ' · ' + info.used_note : ''}`),
    ),
  );
  if (info.active_code) {
    card.append(el('p', { class: 'note' }, `У гостя є діючий код ${info.active_code.code} на ${info.active_code.amount} ₴.`));
  }
  if (info.status === 'active' && onRedeemed) {
    const note = el('input', { placeholder: '№ замовлення Bolt (необов’язково)', maxlength: '60' });
    const msg = el('p', { class: 'msg', role: 'status' });
    const venue = el('button', { class: 'btn btn-main', type: 'button' }, `Погасити в закладі`);
    const bolt = el('button', { class: 'btn', type: 'button' }, `Погасити для Bolt`);
    const go = async (channel, btn) => {
      if (!confirm(`Погасити код ${info.code} на ${info.amount} ₴? Скасувати це неможливо.`)) return;
      venue.disabled = bolt.disabled = true;
      btn.classList.add('is-busy');
      try {
        const r = await call('redeem', { code: info.code, channel, note: note.value });
        if (r.ok) onRedeemed(r.info, true);
        else {
          msg.textContent = 'Код уже неактивний.';
          if (r.info) onRedeemed(r.info, false);
        }
      } catch (e) {
        msg.textContent = e.data?.info ? 'Код уже неактивний.' : errText(e);
        if (e.data?.info) onRedeemed(e.data.info, false);
        venue.disabled = bolt.disabled = false;
        btn.classList.remove('is-busy');
      }
    };
    venue.onclick = () => go('venue', venue);
    bolt.onclick = () => go('bolt', bolt);
    card.append(el('div', { class: 'stack actions' }, note, venue, bolt, msg));
  }
  return card;
}

// ---------- Погашення ----------
async function lookup(code) {
  const box = $('code-result');
  box.replaceChildren(el('p', { class: 'msg' }, 'Перевіряємо…'));
  try {
    const info = await call('lookup', { code });
    const render = (inf, done) => {
      box.replaceChildren();
      if (done) box.append(el('p', { class: 'done' }, `Готово. Знижка ${inf.amount} ₴ — код погашено.`));
      box.append(codeCard(inf, { onRedeemed: render }));
    };
    render(info, false);
  } catch (e) {
    box.replaceChildren(el('p', { class: 'msg err' }, errText(e)));
  }
}

$('form-code').onsubmit = (e) => {
  e.preventDefault();
  const code = normCode($('code-input').value);
  $('code-input').value = code;
  if (!/^JG-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) {
    $('code-result').replaceChildren(el('p', { class: 'msg err' }, ERR.bad_code));
    return;
  }
  lookup(code);
};

// ---------- Пошук за телефоном ----------
$('form-phone').onsubmit = async (e) => {
  e.preventDefault();
  const box = $('phone-result');
  box.replaceChildren(el('p', { class: 'msg' }, 'Шукаємо…'));
  try {
    const list = await call('phone', { phone: $('phone-input').value });
    box.replaceChildren();
    if (!list.length) box.append(el('p', { class: 'msg' }, 'Кодів на цей номер немає.'));
    for (const info of list) box.append(codeCard(info));
  } catch (err) {
    box.replaceChildren(el('p', { class: 'msg err' }, errText(err)));
  }
};

// ---------- Статистика ----------
async function loadStats() {
  const box = $('stats-result');
  box.replaceChildren(el('p', { class: 'msg' }, 'Завантажуємо…'));
  try {
    const rows = await call('stats', { days: 30 });
    const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
    const totals = [
      ['Зайшли', sum('visitors')],
      ['Почали гру', sum('players')],
      ['Пройшли', sum('finished')],
      ['Підтвердили телефон', sum('registered')],
      ['Отримали код', sum('codes')],
      ['Використали', sum('used')],
    ];
    const max = Math.max(1, totals[0][1]);
    const funnel = el('div', { class: 'card stack' }, el('h2', {}, 'Воронка за 30 днів'));
    for (const [name, n] of totals) {
      funnel.append(el('div', { class: 'bar-row' },
        el('span', { class: 'bar-label' }, name),
        el('span', { class: 'bar' }, el('span', { class: 'bar-fill', style: `width:${Math.max(2, (n / max) * 100)}%` })),
        el('span', { class: 'bar-num' }, String(n)),
      ));
    }
    funnel.append(el('p', { class: 'hint' }, `Видано знижок на ${uah(sum('codes_sum'))}, використано на ${uah(sum('used_sum'))}. Відхилено підозрілих забігів: ${sum('rejected')}.`));

    const table = el('table', { class: 'days' },
      el('thead', {}, el('tr', {}, ...['День', 'Зайшли', 'Грали', 'Пройшли', 'Коди', 'Викор.', '₴ викор.'].map((h) => el('th', {}, h)))),
      el('tbody', {}, ...rows.filter((r) => r.visitors || r.runs || r.codes || r.used).map((r) =>
        el('tr', {}, ...[new Date(r.day).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', timeZone: 'UTC' }), r.visitors, r.players, r.finished, r.codes, r.used, Number(r.used_sum).toLocaleString('uk-UA')].map((v) => el('td', {}, String(v)))),
      )),
    );
    box.replaceChildren(funnel, el('div', { class: 'card scroll-x' }, el('h2', {}, 'По днях'), table));
  } catch (e) {
    box.replaceChildren(el('p', { class: 'msg err' }, errText(e)));
  }
}

// ---------- Вкладки ----------
for (const b of document.querySelectorAll('.tab')) {
  b.onclick = () => {
    for (const x of document.querySelectorAll('.tab')) {
      x.classList.toggle('is-on', x === b);
      x.setAttribute('aria-selected', String(x === b));
    }
    for (const id of ['redeem', 'phone', 'stats']) $(`tab-${id}`).hidden = id !== b.dataset.tab;
    if (b.dataset.tab === 'stats') loadStats();
  };
}

// ---------- Вхід ----------
function showLogin() {
  $('view-app').hidden = true;
  $('who').hidden = true;
  $('view-login').hidden = false;
}

async function showApp() {
  try {
    const me = await call('whoami');
    $('who-name').textContent = `${me.name}${me.venue ? ' · ' + me.venue : ''}`;
    $('who').hidden = false;
    $('btn-tab-stats').hidden = me.role !== 'admin';
    $('view-login').hidden = true;
    $('view-app').hidden = false;
    const fromQr = decodeURIComponent(location.hash.slice(1));
    if (fromQr) {
      $('code-input').value = normCode(fromQr);
      history.replaceState(null, '', location.pathname);
      lookup($('code-input').value);
    } else {
      $('code-input').focus();
    }
  } catch (e) {
    $('login-msg').textContent = errText(e);
    if (e.code === 'not_staff') saveSession(null);
    showLogin();
  }
}

$('form-login').onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.submitter;
  btn.disabled = true;
  $('login-msg').textContent = '';
  try {
    saveSession(await http('/auth/v1/token?grant_type=password', { email: $('login-email').value.trim(), password: $('login-pass').value }));
    await showApp();
  } catch (err) {
    $('login-msg').textContent = errText(err);
  }
  btn.disabled = false;
};

$('btn-logout').onclick = () => {
  saveSession(null);
  showLogin();
};

window.addEventListener('hashchange', () => {
  if (session && location.hash.length > 1) showApp();
});

if (session) showApp();
else showLogin();
