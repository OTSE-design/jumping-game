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
    sky: ['#bfe9ff', '#eaf8ff'],
  },
  {
    seed: 2202, height: 5000,
    gapMin: 80, gapMax: 130,
    movingChance: 0.2, movingSpeed: 60,
    breakChance: 0.15, springChance: 0.06, coinChance: 0.35,
    sky: ['#ffd9b8', '#fff3e6'],
  },
  {
    seed: 3303, height: 6500,
    gapMin: 90, gapMax: 135,
    movingChance: 0.3, movingSpeed: 80,
    breakChance: 0.25, springChance: 0.07, coinChance: 0.35,
    sky: ['#d7c8ff', '#f4f0ff'],
  },
];

// Тимчасова графіка (фігури). Коли графіку затвердять — покладіть файли в /assets
// і впишіть шляхи нижче (наприклад player: 'assets/player.png'). Порожнє значення = фігура.
export const SPRITES = {
  player: '',
  platform: '',
  platformMoving: '',
  platformBreak: '',
  spring: '',
  coin: '',
};

export const COLORS = {
  grid: 'rgba(40, 80, 120, 0.08)',
  player: '#2ecc71',
  playerDark: '#1e8f4e',
  platform: '#3a9d23',
  platformMoving: '#2a7fd4',
  platformBreak: '#b0763c',
  ground: '#7a5a3a',
  finish: '#ff4f81',
  spring: '#9aa5b1',
  coin: '#ffc83d',
  coinDark: '#e09b00',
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
