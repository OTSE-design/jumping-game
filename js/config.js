// Усі налаштування гри в одному місці. Змінюйте цифри тут — код чіпати не треба.
// Одиниці: логічні пікселі (ширина поля завжди 360) та секунди.

export const CONFIG = {
  VIEW_W: 360,            // логічна ширина поля; висота підлаштовується під екран
  TICK: 1 / 120,          // фіксований крок фізики (захищає від "провалювання" крізь платформи)

  // Стрибок: висота ≈ JUMP_V² / (2·GRAVITY) ≈ 199 px, підйом ≈ 0.45 с
  GRAVITY: 1950,
  JUMP_V: 880,
  SPRING_V: 1450,         // пружина: ≈ 540 px
  MAX_FALL: 1300,

  // Рух вліво/вправо
  MOVE_MAX: 330,
  MOVE_ACCEL: 2600,
  MOVE_FRICTION: 2400,

  PLAYER_W: 40,
  PLAYER_H: 40,
  PLAYER_DRAW_H: 62,      // висота спрайта персонажа (хутро ширше за хітбокс)
  FOOT_INSET: 7,          // наскільки "вужчі" ноги за спрайт (щоб не чіплятися краєм)
  PLATFORM_W: 72,
  PLATFORM_H: 14,
  COIN_R: 11,

  CAMERA_ANCHOR: 0.42,    // гравець тримається на 42% від верху екрана
};

// Рівні навмисно легкі. gapMax ≤ 0.7 × висоти стрибка (~199 px → ≤139) — правило зі скілу level-design.
// seed — фіксований, щоб рівень був однаковий для всіх (чесно для призів).
export const LEVELS = [
  {
    seed: 1101, height: 3500,
    gapMin: 70, gapMax: 115,
    movingChance: 0, movingSpeed: 0,
    breakChance: 0, springChance: 0.06, coinChance: 0.35,
  },
  {
    seed: 2202, height: 5000,
    gapMin: 80, gapMax: 130,
    movingChance: 0.2, movingSpeed: 60,
    breakChance: 0.15, springChance: 0.06, coinChance: 0.35,
  },
  {
    seed: 3303, height: 6500,
    gapMin: 90, gapMax: 135,
    movingChance: 0.3, movingSpeed: 80,
    breakChance: 0.25, springChance: 0.07, coinChance: 0.35,
  },
];

// Тимчасова графіка (фігури). Коли графіку затвердять — покладіть файли в /assets
// і впишіть шляхи нижче (наприклад player: 'assets/player.png'). Порожнє значення = фігура.
export const SPRITES = {
  player: 'assets/player.png', // вирізано з референсу: python3 tools/cutout.py <файл> assets/player.png 220
};

// Палітра з референсу: зелене хутро, чорні лінії, зірки кольоровим олівцем на білому.
export const COLORS = {
  paper: '#ffffff',
  ink: '#111111',
  fur: '#00c000',
  furPink: '#f6a9cf',
  starYellow: '#ffdc1f',
  starPink: '#f7b5d8',
  starBlue: '#1f2fe8',
  starRed: '#f01e1e',
};

// Приз. Механіку ще не обрано — див. docs/GDD.md, розділ "Призи".
//  'certificate' — екран з унікальним кодом, гравець надсилає скріншот у Direct (без сервера)
//  'promo'       — однаковий промокод для всіх (promoCode)
//  'form'        — гравець вводить контакт, дані йдуть POST-запитом на endpoint
export const PRIZE = {
  mode: 'certificate',
  promoCode: 'JUMP2026',
  endpoint: '',             // URL бекенду для режиму 'form' (Supabase / Google Apps Script / власний)
  instagramUrl: '',         // посилання на профіль для кнопки "Написати в Direct"
  codePrefix: 'JG',
};
