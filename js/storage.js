// Обгортка над localStorage: у приватному режимі чи в деяких in-app браузерах він може кидати помилку.
const PREFIX = 'jg_';

export const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* ігноруємо — гра працює і без збереження */
    }
  },
};
