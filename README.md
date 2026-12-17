# Стрибай! — мобільна гра для Instagram

Легка 2D-гра у стилі вертикального джампера: персонаж стрибає сам, гравець тримає палець
ліворуч або праворуч. 3 легкі рівні → фінальний екран з кодом для отримання призу.

- **Чистий HTML5 Canvas**, без рушія: ~30 КБ, миттєво вантажиться у вбудованому браузері Instagram.
- Лише українська (англійські рядки лишилися в коді, але перемикач прибрано).
- Безліч спроб, прогрес рівнів зберігається на пристрої.
- Звуки (синтезовані, з кнопкою вимкнення), аналітика (GA / Meta Pixel — хуки готові).

## Запуск локально

```bash
python3 -m http.server 8000
```

Відкрити http://localhost:8000. Режим налагодження: `?debug` (події аналітики в консолі).

## Перевірка

```bash
npm install          # один раз: інструменти для тестів
npm test             # усе разом
```

- `tests/replay.test.mjs`: сервер перепрограє запис гри й отримує той самий результат, а підробки відхиляються.
- `tests/db.test.mjs`: правила бази на вбудованому Postgres. Тут «діє кращий код», одноразовість, ліміти і те, що браузер не може читати таблиці.
- `tests/playtest.mjs`: бот проходить усі рівні в мобільному Chromium. Далі сервер (імітація) перепрограє його запис, бот входить за тестовим номером і отримує код із QR.
- `tests/live-e2e.mjs`: те саме на **живому** сервері (браузер Instagram на iPhone), плюс сторінка персоналу: вхід, перевірка, погашення. Окремо від `npm test`, бо погашає справжній код: `QA_EMAIL=… QA_PASS=… node tests/live-e2e.mjs [адреса сайту]`.

## Що де налаштовувати — `js/config.js`

| Що | Де |
|---|---|
| Фізика стрибка, швидкість | `CONFIG` |
| Рівні: висота, проміжки, частка рухомих / ламких платформ, пружин, монет | `LEVELS` |
| Персонаж, зірки | `assets/boltik.svg`, `assets/star.png`, `assets/star-red.png` — офіційні, з Figma «HI new year» → «Матеріали for BOLT» |
| Палітра | `COLORS`; правила стилю — `DESIGN.md` |
| Сервер | `BACKEND` (адреса Supabase і публічний ключ) |
| Тексти | `js/i18n.js` |

### Знижки і сервер

- **Бали:** `js/score.js`. Після будь-якої зміни `js/config.js`, `js/level.js`, `js/sim.js` чи `js/score.js` запустіть `npm run sync`, щоб сервер рахував так само, як гра.
- **Сервер:** `supabase/`. Тут таблиці (`migrations/`), функції `game`, `staff`, `send-sms` (`functions/`) і налаштування входу за SMS (`config.jsonc`).
- **Персонал:** сторінка `staff/`.
- Інструкції: [docs/OWNER.md](docs/OWNER.md) для власника, [docs/STAFF.md](docs/STAFF.md) для персоналу.

## Публікація (Cloudflare Workers)

Сайт: https://stryby.otsedesign.workers.dev — воркер `stryby` підключений до репозиторію (Cloudflare → Compute → Workers & Pages).
Build command: `bash tools/build.sh`, Deploy command: `npx wrangler deploy` (налаштування в `wrangler.jsonc`).
Після кожного push сайт оновлюється сам.

## Публікація (GitHub Pages, запасний варіант)

1. Злити гілку в `main`.
2. Settings → Pages → Source: **GitHub Actions**.
3. Посилання буде `https://<owner>.github.io/jumping-game/`. Для Instagram додайте UTM:
   `?utm_source=instagram&utm_campaign=<назва>`.
