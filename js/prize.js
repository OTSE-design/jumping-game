// Фінальний екран з призом. Режим задається в config.js → PRIZE.mode.
//
// ВАЖЛИВО: режими 'certificate' і 'promo' працюють без сервера, тому їх можна підробити
// (будь-хто може зробити схожий скріншот чи переслати промокод). Для дорогих призів
// використовуйте 'form' з бекендом і перевіркою — див. docs/GDD.md.
import { PRIZE } from './config.js';
import { t } from './i18n.js';
import { store } from './storage.js';
import { track } from './analytics.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // без 0/O/1/I

function randomCode() {
  const bytes = new Uint8Array(8);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return `${PRIZE.codePrefix}-${s.slice(0, 4)}-${s.slice(4)}`;
}

// Код генерується один раз і зберігається, щоб при повторному відкритті був той самий.
export function getWinRecord() {
  let rec = store.get('win');
  if (!rec) {
    rec = { code: randomCode(), at: new Date().toISOString() };
    store.set('win', rec);
  }
  return rec;
}

function el(tag, attrs = {}, text = '') {
  const e = document.createElement(tag);
  Object.assign(e, attrs);
  if (text) e.textContent = text;
  return e;
}

async function copy(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = t('copied');
  } catch {
    // запасний варіант для старих WebView
    const ta = el('textarea', { value: text });
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      btn.textContent = t('copied');
    } catch {
      /* нічого */
    }
    ta.remove();
  }
}

export function renderPrize(container) {
  container.replaceChildren();
  const rec = getWinRecord();
  const mode = PRIZE.mode;

  if (mode === 'promo') {
    container.append(el('p', {}, t('prizePromo')));
    const code = el('div', { className: 'prize-code' }, PRIZE.promoCode);
    const btn = el('button', { className: 'btn btn-secondary' }, t('copy'));
    btn.onclick = () => copy(PRIZE.promoCode, btn);
    container.append(code, btn);
    track('prize_claim', { mode });
    return;
  }

  // certificate і form показують унікальний код + дату
  const card = el('div', { className: 'prize-card' });
  card.append(
    el('div', { className: 'prize-label' }, t('yourCode')),
    el('div', { className: 'prize-code' }, rec.code),
    el('div', { className: 'prize-date' }, new Date(rec.at).toLocaleString()),
  );
  container.append(card);

  if (mode === 'form' && PRIZE.endpoint) {
    container.append(el('p', {}, t('prizeForm')));
    const form = el('form', { className: 'prize-form' });
    const input = el('input', {
      type: 'text',
      required: true,
      maxLength: 64,
      placeholder: t('contactPlaceholder'),
      autocomplete: 'off',
    });
    const btn = el('button', { type: 'submit', className: 'btn' }, t('send'));
    const msg = el('p', { className: 'prize-msg' });
    form.append(input, btn);
    form.onsubmit = async (e) => {
      e.preventDefault();
      btn.disabled = true;
      try {
        const res = await fetch(PRIZE.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: rec.code, completedAt: rec.at, contact: input.value.trim() }),
        });
        if (!res.ok) throw new Error(String(res.status));
        form.remove();
        msg.textContent = t('sent');
        track('prize_claim', { mode });
      } catch {
        msg.textContent = t('sendError');
        btn.disabled = false;
      }
    };
    container.append(form, msg);
    return;
  }

  container.append(el('p', {}, t('prizeCertificate')));
  if (PRIZE.instagramUrl) {
    const a = el('a', { className: 'btn btn-secondary', href: PRIZE.instagramUrl, target: '_blank', rel: 'noopener' }, t('openDirect'));
    container.append(a);
  }
  track('prize_claim', { mode: 'certificate' });
}
