import { store } from './storage.js';

const STRINGS = {
  uk: {
    title: 'Стрибай!',
    subtitle: 'Пройди 3 рівні — отримай знижку до 500 ₴',
    play: 'Грати',
    levels: 'Рівні',
    level: 'Рівень',
    back: 'Назад',
    tapToStart: 'Торкнись, щоб почати',
    hintLeft: 'Тримай ліворуч',
    hintRight: 'Тримай праворуч',
    hintKeys: '← → на клавіатурі',
    tip1: 'Пружина підкидає високо. Зірки висять над платформами — стрибай до них.',
    tip2: 'Нове: тріснуті платформи ламаються, деякі — рухаються.',
    tip3: 'Більше тріснутих і рухомих платформ. Обирай опору уважно.',
    paused: 'Пауза',
    resume: 'Продовжити',
    restart: 'Заново',
    menu: 'Меню',
    failTitle: 'Ой! Падіння',
    failText: 'Ти пройшов {p}% рівня. Ще разок?',
    retry: 'Ще раз',
    completeTitle: 'Рівень {n} пройдено!',
    levelPoints: '+{p} балів',
    levelPointsDetail: 'за рівень {b} · ★ {n} × {k} = {c} · за швидкість {s}',
    coinPop: '+{p} бали', // для SCORE.coin = 4 (2–4 → "бали")
    runTotal: 'Разом: {p} балів',
    practiceNote: 'Тренування — бали не йдуть у залік.',
    continueRun: 'Продовжити: рівень {n}',
    next: 'Далі',
    winTitle: 'Вітаємо!',
    winText: 'Ти пройшов усі рівні!',
    yourCode: 'Твій код',
    validUntil: 'Діє до {d} включно',
    howToUse: 'Покажи цей екран у закладі.',
    howToUseVenue: 'Покажи цей екран у закладі.',
    boltLabel: 'Промокод Bolt Food',
    boltTitle: 'Замовляєш додому?',
    boltMenu: 'Святкове меню Привітів у\u00a0Bolt\u00a0Food зі знижкою −15%.',
    boltNew: 'Вперше в Bolt Food? Код дає ще −40% (до\u00a0300\u00a0₴):',
    boltOpen: 'Відкрити в Bolt Food',
    boltHow: 'Введи його в застосунку Bolt Food під час замовлення.',
    copy: 'Скопіювати',
    copied: 'Скопійовано',
    codeRules: 'Діє на все меню при замовленні від 500 ₴, не сумується з іншими знижками. Код одноразовий. Знижка списується повністю за одне замовлення. Якщо зіграєш ще й отримаєш більше — діятиме кращий код.',
    phoneWhy: 'Щоб код був лише твоїм, підтверди номер телефону. Ми надішлемо SMS з кодом.',
    phoneLabel: 'Номер телефону',
    consent: 'Підтверджуючи номер, ти погоджуєшся з ',
    privacyLink: 'політикою конфіденційності',
    newsOptIn: 'Хочу отримувати новини та акції China Hi (необовʼязково)',
    getSms: 'Отримати SMS',
    otpLabel: 'Код з SMS',
    otpSent: 'Введи 6 цифр з SMS на {p}',
    confirm: 'Підтвердити',
    changePhone: 'Інший номер',
    issuing: 'Видаємо твій код…',
    keptBetter: 'У тебе вже є код на {a} ₴ — він кращий, тож діє саме він.',
    checking: 'Перевіряємо результат…',
    pointsResult: '{p} балів → знижка {a} ₴',
    noPrize: 'Цього разу без знижки. Зіграй ще!',
    noActiveCode: 'Активного коду поки немає. Пройди гру, щоб отримати знижку.',
    claimPending: 'Отримати код на {a} ₴',
    signedInAs: 'Твій номер: {p}',
    signOut: 'Вийти',
    myCode: 'Мій код',
    errGeneric: 'Щось пішло не так. Спробуй ще раз.',
    errNetwork: 'Немає зв’язку з сервером. Перевір інтернет і спробуй ще раз.',
    errOffline: 'Сервер не підключено — коди зараз не видаються.',
    errRejected: 'Не вдалося підтвердити цей результат. Зіграй ще раз.',
    errRunExpired: 'Гра тривала занадто довго. Почни новий забіг.',
    errRunMissing: 'Цей забіг не знайдено. Почни новий забіг.',
    errNoRunId: 'На початку гри не було зв’язку з сервером, тож результат не зарахувався. Зіграй ще раз з інтернетом.',
    errTooMany: 'Забагато спроб. Зачекай кілька хвилин.',
    errPhone: 'Введи український номер, наприклад +380 67 123 45 67.',
    errOtp: 'Неправильний або прострочений код. Спробуй ще раз.',
    errSms: 'Не вдалося надіслати SMS. Спробуй пізніше.',
    errCampaignOver: 'Акція завершилась. Дякуємо, що грав!',
    errDailyLimit: 'На сьогодні коди закінчились. Повертайся завтра!',
    playAgain: 'Грати знову',
    sound: 'Звук',
    soundOn: 'Звук: увімк.',
    soundOff: 'Звук: вимк.',
    lang: 'English',
  },
  en: {
    title: 'Jump!',
    subtitle: 'Beat 3 levels — get up to 500 ₴ off',
    play: 'Play',
    levels: 'Levels',
    level: 'Level',
    back: 'Back',
    tapToStart: 'Tap to start',
    hintLeft: 'Hold left',
    hintRight: 'Hold right',
    hintKeys: '← → on keyboard',
    tip1: 'Springs throw you high. Stars hang above platforms — jump to them.',
    tip2: 'New: cracked platforms break, some platforms move.',
    tip3: 'More cracked and moving platforms. Pick your footing.',
    paused: 'Paused',
    resume: 'Resume',
    restart: 'Restart',
    menu: 'Menu',
    failTitle: 'Oops! You fell',
    failText: 'You made it {p}% of the way. One more try?',
    retry: 'Try again',
    completeTitle: 'Level {n} complete!',
    levelPoints: '+{p} points',
    levelPointsDetail: 'level {b} · ★ {n} × {k} = {c} · speed {s}',
    coinPop: '+{p} pts',
    runTotal: 'Total: {p} points',
    practiceNote: 'Practice — points don’t count.',
    continueRun: 'Continue: level {n}',
    next: 'Next',
    winTitle: 'Congrats!',
    winText: 'You beat all the levels!',
    yourCode: 'Your code',
    validUntil: 'Valid through {d}',
    howToUse: 'Show this screen at the venue.',
    howToUseVenue: 'Show this screen at the venue.',
    boltLabel: 'Bolt Food promo code',
    boltTitle: 'Ordering in?',
    boltMenu: 'The Pryvit holiday menu in Bolt\u00a0Food is 15% off.',
    boltNew: 'New to Bolt Food? This code takes another 40% off (up to\u00a0300\u00a0₴):',
    boltOpen: 'Open in Bolt Food',
    boltHow: 'Enter it in the Bolt Food app when ordering.',
    copy: 'Copy',
    copied: 'Copied',
    codeRules: 'Valid on the whole menu for orders from 500 ₴, can’t be combined with other discounts. One-time code. The whole discount is used on one order. Play again and score more — the better code wins.',
    phoneWhy: 'To make the code yours only, confirm your phone number. We’ll text you a code.',
    phoneLabel: 'Phone number',
    consent: 'By confirming your number you agree to the ',
    privacyLink: 'privacy policy',
    newsOptIn: 'Send me China Hi news and offers (optional)',
    getSms: 'Get SMS',
    otpLabel: 'SMS code',
    otpSent: 'Enter the 6 digits sent to {p}',
    confirm: 'Confirm',
    changePhone: 'Different number',
    issuing: 'Issuing your code…',
    keptBetter: 'You already have a {a} ₴ code — it’s better, so that one stays active.',
    checking: 'Checking your result…',
    pointsResult: '{p} points → {a} ₴ off',
    noPrize: 'No discount this time. Play again!',
    noActiveCode: 'No active code yet. Beat the game to get a discount.',
    claimPending: 'Get my {a} ₴ code',
    signedInAs: 'Your number: {p}',
    signOut: 'Sign out',
    myCode: 'My code',
    errGeneric: 'Something went wrong. Please try again.',
    errNetwork: 'Can’t reach the server. Check your connection and try again.',
    errOffline: 'Server not connected — codes are not issued right now.',
    errRejected: 'We couldn’t verify this result. Please play again.',
    errRunExpired: 'This game took too long. Start a new run.',
    errRunMissing: 'Run not found. Start a new run.',
    errNoRunId: 'There was no connection when you started, so this result can’t count. Play again online.',
    errTooMany: 'Too many attempts. Wait a few minutes.',
    errPhone: 'Enter a Ukrainian number, e.g. +380 67 123 45 67.',
    errOtp: 'Wrong or expired code. Try again.',
    errSms: 'Could not send the SMS. Try later.',
    errCampaignOver: 'The promo is over. Thanks for playing!',
    errDailyLimit: 'No codes left for today. Come back tomorrow!',
    playAgain: 'Play again',
    sound: 'Sound',
    soundOn: 'Sound: on',
    soundOff: 'Sound: off',
    lang: 'Українська',
  },
};

function detect() {
  // Клієнт вирішив: лише українська. Англійські рядки лишаються в коді, щоб увімкнути пізніше.
  return 'uk';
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
