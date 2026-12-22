// Усі налаштування гри в одному місці. Змінюйте цифри тут — код чіпати не треба.
// Одиниці: логічні пікселі (ширина поля завжди 360) та секунди.

export const CONFIG = {
  VIEW_W: 360,            // логічна ширина поля; висота підлаштовується під екран
  TICK: 1 / 120,          // фіксований крок фізики (захищає від "провалювання" крізь платформи)

  // Стрибок: висота ≈ JUMP_V² / (2·GRAVITY) ≈ 203 px, підйом ≈ 0.52 с (повільніше, "плавніше" висить)
  GRAVITY: 1500,
  JUMP_V: 780,
  SPRING_V: 1270,         // пружина: ≈ 540 px
  MAX_FALL: 1100,

  // Рух вліво/вправо
  MOVE_MAX: 290,
  MOVE_ACCEL: 2300,
  MOVE_FRICTION: 2100,

  PLAYER_W: 40,
  PLAYER_H: 40,
  PLAYER_DRAW_H: 62,      // висота спрайта персонажа (хутро ширше за хітбокс)
  FOOT_INSET: 7,          // наскільки "вужчі" ноги за спрайт (щоб не чіплятися краєм)
  PLATFORM_W: 72,
  PLATFORM_H: 14,
  COIN_R: 11,

  CAMERA_ANCHOR: 0.42,    // гравець тримається на 42% від верху екрана
};

// Рівні навмисно легкі. gapMax ≤ 0.7 × висоти стрибка (~203 px → ≤142) — правило зі скілу level-design.
// seed — фіксований, щоб рівень був однаковий для всіх (чесно для призів).
// extraChance — частка рядів з додатковими платформами (вибір по ширині екрана);
// coinChance — зірка над платформою основного шляху; sideCoinChance — зірка на/над додатковою.
export const LEVELS = [
  {
    seed: 1101, height: 4200,
    gapMin: 75, gapMax: 118,
    movingChance: 0, movingSpeed: 0,
    breakChance: 0, springChance: 0.06,
    extraChance: 0.55, coinChance: 0.42, sideCoinChance: 0.5,
  },
  {
    seed: 2202, height: 5600,
    gapMin: 85, gapMax: 130,
    movingChance: 0.18, movingSpeed: 55,
    breakChance: 0.3, springChance: 0.06,
    extraChance: 0.65, coinChance: 0.25, sideCoinChance: 0.5,
  },
  {
    seed: 3303, height: 7000,
    gapMin: 95, gapMax: 138,
    movingChance: 0.25, movingSpeed: 70,
    breakChance: 0.4, springChance: 0.07,
    extraChance: 0.7, coinChance: 0.22, sideCoinChance: 0.55,
  },
];

// Тимчасова графіка (фігури). Коли графіку затвердять — покладіть файли в /assets
// і впишіть шляхи нижче (наприклад player: 'assets/player.png'). Порожнє значення = фігура.
export const SPRITES = {
  player: 'assets/boltik.svg', // офіційний Болтік (Figma «Матеріали for BOLT» → «Болтік — пухнастий»)
  star: 'assets/star.png',     // офіційна жовта зірка — монетки
  starRed: 'assets/star-red.png', // офіційна червона зірка — фініш
};

// Палітра з референсу: зелене хутро, чорні лінії, зірки кольоровим олівцем на білому.
export const COLORS = {
  paper: '#ffffff',
  ink: '#111111',
  fur: '#00c200',
  furPink: '#f6a9cf',
  starYellow: '#ffdc1f',
  starPink: '#f7b5d8',
  starBlue: '#1f2fe8',
  starRed: '#f01e1e',
};

// Сервер (Supabase). Обидва значення ПУБЛІЧНІ — їх можна тримати в коді гри.
// Секретні ключі живуть лише на сервері Supabase і сюди не потрапляють ніколи.
// Порожній url = гра без сервера (лише для локальних тестів; коди не видаються).
export const BACKEND = {
  url: 'https://jtmbxqzilpverdxtiibz.supabase.co',
  publishableKey: 'sb_publishable_Yh_FFz6vRF0PNjf-oZ6gHA_gpOxzEno',
};

// Текст для гравця: де діє код. Сама сума, термін дії і ліміти задаються на сервері.
export const PRIZE = {
  instagramUrl: '',         // посилання на профіль (необов'язково)
  // Власні коди знижок −100…−500 ₴ для закладів (SMS, сторінка персоналу). Рішення 22.12: вимкнено,
  // єдиний код акції — загальний BOLT1K, його показуємо одразу після 3 рівнів, без телефону.
  // Щоб повернути: true, а також тексти subtitle, index.html (og), assets/og.png, privacy/, docs/RULES.md.
  ownCodes: false,
  // Галочка «Хочу отримувати новини China Hi» під номером телефону (лише з ownCodes). Вимкнено, доки клієнт
  // не погодить розсилку: перед увімкненням змінити privacy/ і settings.news_optin_enabled.
  newsOptIn: false,
  // Пропозиції Bolt Food (від Bolt, 21.12): святкове меню Привітів −15% у застосунку,
  // а новим користувачам — загальний код −40% (до 300 ₴). Порожній code і url — картку не показуємо.
  bolt: {
    code: 'BOLT1K',
    url: 'https://boltfood.sng.link/Euonx/7cl3/md4b?_dl=boltfood://search%3Ffilter-traits%3Dtraits-165021,165020,189481,180612,165003,164994%26open-first%3Dtrue&pcn=ua_katsurin_christmas&_smtype=3',
  },
};
