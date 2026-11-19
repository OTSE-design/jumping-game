// Аналітика. Підключіть Google Analytics (gtag) та/або Meta Pixel (fbq) у index.html —
// події підуть туди автоматично. Без них виклики просто ігноруються.
//
// Події: game_open, level_start, level_fail, level_complete, game_complete, prize_claim

const DEBUG = new URLSearchParams(location.search).has('debug');

export function track(event, params = {}) {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', event, params);
    if (typeof window.fbq === 'function') window.fbq('trackCustom', event, params);
  } catch {
    /* аналітика ніколи не повинна ламати гру */
  }
  if (DEBUG) console.log('[analytics]', event, params);
}

// Звідки прийшов гравець (utm_source=instagram і т.п.) — додається до game_open.
export function sourceParams() {
  const q = new URLSearchParams(location.search);
  const out = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) {
    if (q.get(k)) out[k] = q.get(k);
  }
  out.in_app = /Instagram|FBAN|FBAV/i.test(navigator.userAgent) ? 'instagram' : 'browser';
  return out;
}
