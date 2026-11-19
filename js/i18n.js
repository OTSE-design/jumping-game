import { store } from './storage.js';

const STRINGS = {
  uk: {
    title: 'Стрибай!',
    subtitle: 'Пройди 3 рівні — отримай приз',
    play: 'Грати',
    levels: 'Рівні',
    level: 'Рівень',
    back: 'Назад',
    tapToStart: 'Торкнись, щоб почати',
    hintLeft: 'Тримай ліворуч',
    hintRight: 'Тримай праворуч',
    hintKeys: '← → на клавіатурі',
    paused: 'Пауза',
    resume: 'Продовжити',
    restart: 'Заново',
    menu: 'Меню',
    failTitle: 'Ой! Падіння',
    failText: 'Ти пройшов {p}% рівня. Ще разок?',
    retry: 'Ще раз',
    completeTitle: 'Рівень {n} пройдено!',
    coins: 'Монетки: {c}',
    next: 'Далі',
    winTitle: 'Вітаємо! 🎉',
    winText: 'Ти пройшов усі рівні!',
    prizeCertificate: 'Зроби скріншот цього екрана і надішли нам у Direct, щоб отримати приз.',
    prizePromo: 'Твій промокод:',
    prizeForm: 'Залиш нік в Instagram або телефон, щоб ми зв’язалися щодо призу:',
    yourCode: 'Твій код',
    copy: 'Скопіювати',
    copied: 'Скопійовано!',
    send: 'Надіслати',
    sent: 'Дякуємо! Ми з тобою зв’яжемося.',
    sendError: 'Не вдалося надіслати. Спробуй ще раз.',
    contactPlaceholder: '@nickname або +380…',
    openDirect: 'Написати в Direct',
    playAgain: 'Грати знову',
    sound: 'Звук',
    lang: 'English',
  },
  en: {
    title: 'Jump!',
    subtitle: 'Beat 3 levels — win a prize',
    play: 'Play',
    levels: 'Levels',
    level: 'Level',
    back: 'Back',
    tapToStart: 'Tap to start',
    hintLeft: 'Hold left',
    hintRight: 'Hold right',
    hintKeys: '← → on keyboard',
    paused: 'Paused',
    resume: 'Resume',
    restart: 'Restart',
    menu: 'Menu',
    failTitle: 'Oops! You fell',
    failText: 'You made it {p}% of the way. One more try?',
    retry: 'Try again',
    completeTitle: 'Level {n} complete!',
    coins: 'Coins: {c}',
    next: 'Next',
    winTitle: 'Congrats! 🎉',
    winText: 'You beat all the levels!',
    prizeCertificate: 'Take a screenshot of this screen and DM it to us to claim your prize.',
    prizePromo: 'Your promo code:',
    prizeForm: 'Leave your Instagram handle or phone so we can contact you about the prize:',
    yourCode: 'Your code',
    copy: 'Copy',
    copied: 'Copied!',
    send: 'Send',
    sent: 'Thanks! We’ll be in touch.',
    sendError: 'Could not send. Please try again.',
    contactPlaceholder: '@nickname or phone',
    openDirect: 'Send a DM',
    playAgain: 'Play again',
    sound: 'Sound',
    lang: 'Українська',
  },
};

function detect() {
  const saved = store.get('lang');
  if (saved && STRINGS[saved]) return saved;
  const nav = (navigator.language || 'uk').toLowerCase();
  return nav.startsWith('en') ? 'en' : 'uk';
}

let lang = detect();

export function getLang() {
  return lang;
}

export function toggleLang() {
  lang = lang === 'uk' ? 'en' : 'uk';
  store.set('lang', lang);
  applyI18n();
}

export function t(key, vars = {}) {
  const s = STRINGS[lang][key] ?? STRINGS.uk[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? vars[k] : ''));
}

// Перекладає всі елементи з data-i18n="key" (і data-i18n-placeholder).
export function applyI18n(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
}
