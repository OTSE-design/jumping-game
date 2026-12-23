// Екран перемоги і "Мій код".
//
// Сервер перевіряє забіг і рахує бали → гравець бачить свій приз → підтверджує телефон (SMS)
// → сервер видає унікальний код Bolt Food. Один номер — один код на всю акцію, тому код
// видаємо лише після натискання: спершу можна зіграти ще й набрати на більший приз.
import { t } from './i18n.js';
import { store } from './storage.js';
import { api, normalizePhone, ApiError } from './api.js';
import { track } from './analytics.js';
import { PRIZE } from './config.js';
import { TIERS, bestAvailable } from './score.js';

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
function copyButton(code) {
  const b = el('button', { type: 'button', class: 'btn btn-small' }, t('copy'));
  b.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code);
      b.textContent = t('copied');
      track('bolt_code_copied', {});
    } catch {
      b.remove();
    }
  };
  return b;
}

function boltLink() {
  if (!PRIZE.bolt?.url) return null;
  return el('a', { class: 'btn btn-big', href: PRIZE.bolt.url, target: '_blank', rel: 'noopener', onclick: () => track('bolt_link_opened', {}) }, t('boltOpen'));
}

// унікальний код-приз
function prizeCard(c) {
  const tier = TIERS.find((x) => x.amount === c.amount);
  return el('div', { class: 'prize-card' },
    el('div', { class: 'prize-amount' }, `−${c.amount} ₴`),
    el('div', { class: 'prize-label' }, t('yourCode')),
    el('div', { class: 'prize-code' }, c.code),
    copyButton(c.code),
    tier && el('p', { class: 'prize-small' }, t('prizeTerms', { m: tier.minOrder })),
    el('div', { class: 'prize-date' }, t('validUntil', { d: fmtDate(`${PRIZE.validUntil}T12:00:00Z`) })),
  );
}

// загальний код Bolt на перше замовлення
function sharedCard() {
  const o = PRIZE.bolt;
  if (!o?.code) return null;
  return el('div', { class: 'prize-card prize-card-bolt' },
    el('div', { class: 'prize-label' }, t('boltTitle')),
    el('div', { class: 'prize-code' }, o.code),
    el('p', { class: 'prize-small' }, t('boltNew')),
    copyButton(o.code),
    el('p', { class: 'prize-small' }, t('boltMenu')),
  );
}

const put = (container, ...nodes) => container.replaceChildren(...nodes.filter(Boolean));

function showCode(container, c, note) {
  put(container,
    note && el('p', { class: 'prize-note' }, note),
    prizeCard(c),
    boltLink(),
    el('p', { class: 'prize-small' }, t('prizeSave')),
    sharedCard());
}

// Унікального коду немає (скінчились або забіг не зарахувався) — лишається загальний.
function showShared(container, message) {
  put(container, el('p', { class: 'prize-msg' }, message), sharedCard(), boltLink());
}

// ---------- Вхід за телефоном ----------
function phoneStep(container, onDone, lead = []) {
  container.replaceChildren(...lead);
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
  // після гри спершу видно приз, а не клавіатуру
  if (!lead.length) input.focus();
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
  // TurboSMS інколи тримає SMS у черзі до 5 хвилин, а повторний запит скасовує попередній код
  container.append(form, msg, el('p', { class: 'prize-small' }, t('otpWait')));
  input.focus();
}

// ---------- Отримання коду ----------
async function claimStep(container, pending) {
  put(container, el('p', { class: 'prize-msg' }, t('issuing')));
  try {
    const c = await api.claim(pending, PRIZE.newsOptIn && store.get('newsOptIn', false) === true);
    store.set('pendingClaim', null);
    track('code_issued', { amount: c.amount, already: c.already });
    const note = c.already ? t('alreadyHave') : c.amount < pending.amount ? t('gotLess', { w: pending.amount, a: c.amount }) : null;
    showCode(container, c, note);
  } catch (err) {
    if (err.code === 'no_session' || err.status === 401) {
      api.signOut();
      phoneStep(container, () => claimStep(container, pending));
      return;
    }
    if (err.code === 'no_codes') {
      store.set('pendingClaim', null);
      showShared(container, t('noCodesLeft'));
      return;
    }
    const dead = ['run_missing', 'run_rejected', 'run_expired', 'campaign_over'].includes(err.code);
    if (dead) store.set('pendingClaim', null);
    put(container, el('p', { class: 'prize-msg' }, errorText(err)),
      !dead && el('button', { class: 'btn btn-secondary', onclick: () => claimStep(container, pending) }, t('retry')));
  }
}

// Коду за цей результат немає: або скінчились усі, або лише цей розмір. Телефон не просимо.
function showSoldOut(container, earned, amounts) {
  const next = TIERS.find((x) => x.amount > earned && amounts.includes(x.amount));
  showShared(container, next ? t('tierGone', { w: earned, a: next.amount, p: next.points }) : t('noCodesLeft'));
}

// Приз видно до введення номера: людина сама вирішує, забрати зараз чи зіграти ще.
function offerStep(container, pending) {
  const top = TIERS[TIERS.length - 1].amount;
  const lead = [
    el('p', { class: 'prize-offer' }, t('prizeOffer', { a: pending.amount })),
    el('p', { class: 'prize-small' }, t('prizeOnce') + (pending.amount < top ? ' ' + t('prizeMore', { a: top }) : '')),
  ];
  const claim = () => claimStep(container, pending);
  if (!api.hasSession()) {
    phoneStep(container, claim, lead);
    return;
  }
  container.replaceChildren(...lead, el('button', { class: 'btn btn-big', onclick: claim }, t('claimNow')));
}

// ---------- Екран перемоги ----------
export async function renderWin(container, run) {
  const head = document.getElementById('win-points');
  head.textContent = '';
  put(container, el('p', { class: 'prize-msg' }, t('checking')));

  if (run?.over) {
    put(container, el('p', { class: 'prize-msg' }, t('errCampaignOver')));
    return;
  }
  if (!run?.id) {
    showShared(container, `${t('errNoRunId')} ${t('boltFallback')}`);
    return;
  }

  let res;
  try {
    res = await api.finishRun(run);
  } catch (err) {
    put(container, el('p', { class: 'prize-msg' }, errorText(err)),
      err.code === 'network' && el('button', { class: 'btn btn-secondary', onclick: () => renderWin(container, run) }, t('retry')));
    return;
  }

  head.textContent = t('winPoints', { p: res.points });
  // найкращий ще не забраний результат: гірша гра його не псує
  const saved = store.get('pendingClaim', null);
  const mine = { id: run.id, token: run.token, points: res.points, amount: res.prize };
  const best = saved && saved.amount >= mine.amount ? saved : mine;
  if (saved) best.amount = bestAvailable(res.amounts, best.amount); // відкладений приз міг закінчитись
  if (!best.amount) {
    store.set('pendingClaim', null);
    showSoldOut(container, res.amount, res.amounts);
    return;
  }
  store.set('pendingClaim', best);
  offerStep(container, best);
}

// ---------- "Мій код" з меню ----------
export async function renderMyCode(container) {
  container.replaceChildren(el('p', { class: 'prize-msg' }, t('checking')));
  const pending = store.get('pendingClaim', null);
  try {
    if (pending) {
      const { over, amounts } = await api.status();
      const earned = pending.amount;
      pending.amount = over ? 0 : bestAvailable(amounts, earned);
      if (!pending.amount && !api.hasSession()) {
        // телефон уже нічого не дасть — не просимо
        store.set('pendingClaim', null);
        if (over) put(container, el('p', { class: 'prize-msg' }, t('errCampaignOver')));
        else showSoldOut(container, earned, amounts);
        return;
      }
      if (!pending.amount) store.set('pendingClaim', null);
    }
    const r = await api.myCode();
    if (r && r.code) {
      store.set('pendingClaim', null); // код на номер уже є, другого не буде
      showCode(container, r);
    } else if (pending?.amount) {
      offerStep(container, pending);
    } else {
      put(container, el('p', {}, t('noActiveCode')));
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
