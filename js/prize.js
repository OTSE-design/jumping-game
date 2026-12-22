// Екран перемоги і "Мій код".
//
// Зараз PRIZE.ownCodes = false: усім показуємо один загальний код Bolt Food.
// З ownCodes = true порядок такий: сервер перевіряє забіг і рахує бали → гравець входить за номером телефону (SMS-код)
// → сервер видає особистий одноразовий код. Якщо в людини вже є кращий активний код —
// новий не видається, показуємо той, що діє (правило "діє кращий").
import { t } from './i18n.js';
import { store } from './storage.js';
import { api, normalizePhone, ApiError } from './api.js';
import { track } from './analytics.js';
import { PRIZE } from './config.js';
import { runPoints } from './score.js';

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) if (c != null) e.append(c);
  return e;
}

function errorText(e) {
  if (!(e instanceof ApiError)) return t('errGeneric');
  const map = {
    network: 'errNetwork',
    offline: 'errOffline',
    run_rejected: 'errRejected',
    run_expired: 'errRunExpired',
    run_missing: 'errRunMissing',
    too_many: 'errTooMany',
    over_rate_limit: 'errTooMany',
    otp_expired: 'errOtp',
    invalid_credentials: 'errOtp',
    sms_send_failed: 'errSms',
    campaign_over: 'errCampaignOver',
    daily_limit: 'errDailyLimit',
  };
  if (e.status === 429) return t('errTooMany');
  return t(map[e.code] || 'errGeneric');
}

function busy(btn, on) {
  btn.disabled = on;
  btn.classList.toggle('is-busy', on);
}

const fmtDate = (iso) =>
  new Date(iso).toLocaleDateString(document.documentElement.lang === 'en' ? 'en-GB' : 'uk-UA', { day: 'numeric', month: 'long', timeZone: 'Europe/Kyiv' });

// ---------- Картка коду ----------
async function codeCard(c) {
  const card = el('div', { class: 'prize-card' },
    el('div', { class: 'prize-amount' }, `−${c.amount} ₴`),
    el('div', { class: 'prize-label' }, t('yourCode')),
    el('div', { class: 'prize-code' }, c.code),
  );
  const qrBox = el('div', { class: 'prize-qr', 'aria-hidden': 'true' });
  card.append(qrBox);
  card.append(el('div', { class: 'prize-date' }, t('validUntil', { d: fmtDate(c.expires_at) })));
  // QR веде на сторінку персоналу з уже підставленим кодом — бариста сканує камерою телефона.
  try {
    const { default: qrcode } = await import('./vendor/qrcode.js');
    const qr = qrcode(0, 'M');
    qr.addData(new URL(`staff/#${c.code}`, location.href.split('#')[0].replace(/[^/]*$/, '')).href);
    qr.make();
    qrBox.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch {
    qrBox.remove();
  }
  return card;
}

// Загальні пропозиції Bolt Food (PRIZE.bolt): посилання на святкове меню і код для нових користувачів.
function boltOfferCard(o) {
  const parts = [];
  if (o.code) {
    const copy = el('button', { type: 'button', class: 'btn btn-small' }, t('copy'));
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(o.code);
        copy.textContent = t('copied');
        track('bolt_code_copied', {});
      } catch {
        copy.remove();
      }
    };
    parts.push(el('div', { class: 'prize-label' }, t('boltTitle')), el('div', { class: 'prize-code' }, o.code), el('p', {}, t('boltNew')), copy);
  }
  parts.push(el('p', { class: 'prize-small' }, t('boltMenu')));
  if (o.url) {
    const link = el('a', { class: 'btn btn-big', href: o.url, target: '_blank', rel: 'noopener' }, t('boltOpen'));
    link.onclick = () => track('bolt_link_opened', {});
    parts.push(link);
  }
  return el('div', { class: 'prize-card prize-card-bolt' }, ...parts);
}

async function showCode(container, c, note) {
  container.replaceChildren();
  if (note) container.append(el('p', { class: 'prize-note' }, note));
  container.append(await codeCard(c));
  container.append(el('p', { class: 'prize-how' }, t('howToUse')));
  // правила стосуються нашого коду, тому стоять одразу під ним, до картки Bolt
  container.append(el('p', { class: 'prize-small' }, t('codeRules')));
  if (PRIZE.bolt && (PRIZE.bolt.code || PRIZE.bolt.url)) container.append(boltOfferCard(PRIZE.bolt));
}

// ---------- Вхід за телефоном ----------
function phoneStep(container, onDone) {
  container.replaceChildren();
  const msg = el('p', { class: 'prize-msg', role: 'status' });
  const input = el('input', {
    type: 'tel', inputmode: 'tel', autocomplete: 'tel', placeholder: '+380 __ ___ __ __', 'aria-label': t('phoneLabel'),
  });
  input.value = '+380';
  const btn = el('button', { type: 'submit', class: 'btn btn-big' }, t('getSms'));
  const form = el('form', { class: 'prize-form' }, el('label', {}, t('phoneLabel')), input, btn);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const phone = normalizePhone(input.value);
    if (!phone) {
      msg.textContent = t('errPhone');
      return;
    }
    busy(btn, true);
    msg.textContent = '';
    try {
      await api.sendOtp(phone);
      otpStep(container, phone, onDone);
    } catch (err) {
      msg.textContent = errorText(err);
      busy(btn, false);
    }
  };
  const consent = el('p', { class: 'prize-small' }, t('consent'),
    el('a', { href: 'privacy/', target: '_blank', rel: 'noopener' }, t('privacyLink')), '.');
  container.append(el('p', {}, t('phoneWhy')), form, msg, consent);
  if (PRIZE.newsOptIn) {
    // не позначено за замовчуванням: згода на розсилку має бути окремою і добровільною
    const box = el('input', { type: 'checkbox', onchange: () => store.set('newsOptIn', box.checked) });
    box.checked = store.get('newsOptIn', false) === true;
    container.append(el('label', { class: 'prize-optin prize-small' }, box, t('newsOptIn')));
  }
  input.focus();
}

function otpStep(container, phone, onDone) {
  container.replaceChildren();
  const msg = el('p', { class: 'prize-msg', role: 'status' });
  const input = el('input', {
    type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', placeholder: '••••••', 'aria-label': t('otpLabel'),
  });
  const btn = el('button', { type: 'submit', class: 'btn btn-big' }, t('confirm'));
  const back = el('button', { type: 'button', class: 'btn btn-small', onclick: () => phoneStep(container, onDone) }, t('changePhone'));
  const form = el('form', { class: 'prize-form' }, el('label', {}, t('otpSent', { p: phone })), input, btn, back);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const code = input.value.replace(/\D/g, '');
    if (code.length !== 6) {
      msg.textContent = t('errOtp');
      return;
    }
    busy(btn, true);
    msg.textContent = '';
    try {
      await api.verifyOtp(phone, code);
      track('phone_verified', {});
      onDone();
    } catch (err) {
      msg.textContent = errorText(err);
      busy(btn, false);
    }
  };
  container.append(form, msg);
  input.focus();
}

// ---------- Отримання коду ----------
async function claimStep(container, pending) {
  container.replaceChildren(el('p', { class: 'prize-msg' }, t('issuing')));
  try {
    const c = await api.claim(pending, PRIZE.newsOptIn && store.get('newsOptIn', false) === true);
    store.set('pendingClaim', null);
    track('code_issued', { amount: c.amount, kept: c.kept_better });
    const note = c.kept_better ? t('keptBetter', { a: c.amount }) : null;
    await showCode(container, c, note);
  } catch (err) {
    if (err.code === 'no_session' || err.status === 401) {
      api.signOut();
      phoneStep(container, () => claimStep(container, pending));
      return;
    }
    container.replaceChildren(el('p', { class: 'prize-msg' }, errorText(err)));
    const retry = el('button', { class: 'btn btn-secondary', onclick: () => claimStep(container, pending) }, t('retry'));
    container.append(retry);
  }
}

function claimFlow(container, pending) {
  if (api.hasSession()) claimStep(container, pending);
  else phoneStep(container, () => claimStep(container, pending));
}

// Єдиний код акції (BOLT1K) однаковий для всіх, тому не чекаємо сервера і не просимо телефон.
// Забіг усе одно надсилаємо — для статистики.
function renderSharedCode(container, run, head) {
  if (run?.over) {
    container.replaceChildren(el('p', { class: 'prize-msg' }, t('errCampaignOver')));
    return;
  }
  const levels = (run?.results || []).map((r) => ({ lv: r.lv, ticks: r.ticks, coins: r.c }));
  head.textContent = t('winPoints', { p: runPoints(levels) });
  container.replaceChildren(boltOfferCard(PRIZE.bolt));
  store.set('won', true);
  if (run?.id) api.finishRun(run).catch(() => {});
}

// ---------- Екран перемоги ----------
export async function renderWin(container, run) {
  const head = document.getElementById('win-points');
  head.textContent = '';
  if (!PRIZE.ownCodes) {
    renderSharedCode(container, run, head);
    return;
  }
  container.replaceChildren(el('p', { class: 'prize-msg' }, t('checking')));

  // Забіг уже перевірено раніше (перезавантажили сторінку) — одразу до коду.
  const saved = store.get('pendingClaim', null);
  if (saved && saved.id === run?.id) {
    head.textContent = t('pointsResult', { p: saved.points, a: saved.amount });
    claimFlow(container, saved);
    return;
  }

  if (!run || !run.id) {
    container.replaceChildren(el('p', { class: 'prize-msg' }, t(run?.over ? 'errCampaignOver' : 'errNoRunId')));
    return;
  }

  let res;
  try {
    res = await api.finishRun(run);
  } catch (err) {
    container.replaceChildren(el('p', { class: 'prize-msg' }, errorText(err)));
    if (err.code === 'network') {
      container.append(el('button', { class: 'btn btn-secondary', onclick: () => renderWin(container, run) }, t('retry')));
    }
    return;
  }

  head.textContent = t('pointsResult', { p: res.points, a: res.amount });
  if (!res.amount) {
    container.replaceChildren(el('p', {}, t('noPrize')));
    return;
  }
  const pending = { id: run.id, token: run.token, points: res.points, amount: res.amount };
  store.set('pendingClaim', pending);
  claimFlow(container, pending);
}

// ---------- "Мій код" з меню ----------
export async function renderMyCode(container) {
  if (!PRIZE.ownCodes) {
    container.replaceChildren(boltOfferCard(PRIZE.bolt));
    return;
  }
  container.replaceChildren(el('p', { class: 'prize-msg' }, t('checking')));
  const pending = store.get('pendingClaim', null);
  try {
    const r = await api.myCode();
    if (r && r.code) {
      await showCode(container, r);
    } else {
      container.replaceChildren(el('p', {}, t('noActiveCode')));
    }
    if (pending) {
      const b = el('button', { class: 'btn btn-big', onclick: () => claimFlow(container, pending) }, t('claimPending', { a: pending.amount }));
      container.append(b);
    }
  } catch (err) {
    if (err.code === 'no_session' || err.status === 401) {
      api.signOut();
      phoneStep(container, () => renderMyCode(container));
      return;
    }
    container.replaceChildren(el('p', { class: 'prize-msg' }, errorText(err)));
  }
  const phone = api.sessionPhone();
  if (phone) {
    container.append(
      el('p', { class: 'prize-small' }, t('signedInAs', { p: phone })),
      el('button', { class: 'btn btn-small', onclick: () => { api.signOut(); renderMyCode(container); } }, t('signOut')),
    );
  }
}
