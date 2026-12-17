# Jumping Game — інструкції для Claude

Мобільна 2D-гра в стилі вертикального джампера (HTML5 Canvas, без рушія) для промо через Instagram.
Переможці отримують реальні призи. Код: `index.html`, `css/`, `js/`. Усі налаштування — `js/config.js`.

Частина кампанії China Hi × Bolt Food разом із Telegram-ботом «Листівки від Болтика» (`OTSE-design/listivka-bot`).
Спільна картина (адреси, дані, дати, бренд, питання до клієнта) — `docs/CAMPAIGN.md`; той самий файл є в репозиторії бота.

## Скіли проєкту (`.claude/skills/`)

- Геймдев (gamedev-skills/awesome-gamedev-agent-skills): почни з `router`; для цієї гри головні —
  `platformer`, `level-design`, `game-feel`, `camera-systems`, `game-ui-ux`, `input-systems`,
  `physics-tuning`, `prototype-fast`, `game-docs`, `audio-design`, `create-game-assets` (коли буде графіка).
  Рушій — власний Canvas (не Godot/Phaser): у router це гілка "custom engine" — бери дисциплінарні скіли.
- `find-skills` — пошук нових скілів. CLI `npx skills find` у хмарному контейнері не ходить через проксі
  і показує "No skills found"; шукай напряму: `curl "https://skills.sh/api/search?q=<запит>"`.
- `impeccable` — перед зміною UI (меню, HUD, екран призу).
- superpowers (`brainstorming`, `writing-plans`, `systematic-debugging`, `test-driven-development`,
  `verification-before-completion`) — для нових фіч, багів і перед тим, як заявляти "готово".
- `be-ambitious` — щоб підняти планку задачі (глибше, не ширше).
- claude-mem — скіли встановлено, але сама памʼять потребує плагіна claude-mem і його воркера
  (у хмарному контейнері не запущено).

## Публікація

Сайт: https://stryby.otsedesign.workers.dev (Cloudflare Workers `stryby`, підключений до репозиторію). Cloudflare сам збирає `main` після кожного push (`bash tools/build.sh` + `npx wrangler deploy`). Вручну з хмарної сесії не задеплоїти: токен не бачить воркер, а проксі ламає завантаження файлів. Публікація = злиття в `main`.

Сервер (Supabase, проєкт `jtmbxqzilpverdxtiibz`): після зміни `js/config.js`, `level.js`, `sim.js` чи `score.js` —
`npm run sync` і передеплой функції `game` разом зі злиттям, інакше сервер відхиляє результати (422).
`supabase functions deploy` з хмарної сесії падає на перевірці auth-хука; працює Management API (проксі додає токен):
`curl -X POST "https://api.supabase.com/v1/projects/jtmbxqzilpverdxtiibz/functions/deploy?slug=game"`
з `--form-string 'metadata={"entrypoint_path":"supabase/functions/game/index.ts","name":"game","verify_jwt":false}'`
і `-F "file=@<шлях>;filename=<шлях>"` для `game/index.ts`, `_shared/util.ts`, `_shared/game/*.js`.

## Перевірка

`node tests/playtest.mjs` — бот проходить усі рівні в мобільному Chromium і перевіряє, що рівні проходимі.

(task-observer activation block — template of v3.11.0)
Before the first tool call of any session, and before writing or
proposing a plan, invoke the task-observer skill AND run its Session
Start Protocol: loading the skill without running the protocol activates
nothing. Any turn that will involve a tool call counts; do not classify
the session as "too simple" from its opening message. A step you did not
run goes to session-starts.log; the reply carries it, in one line before
the answer, only when the user can act on it (a failed probe, a review or
staged update due, an activation gap). If the skill does not resolve on
this turn, tell
the user in your first reply, never only in a log; say which probe told
you so (the skill listing, or the skill directory on disk), re-check the listing on every later turn that makes a tool call,
and run the protocol the first time it resolves — a "not installed"
verdict holds for one turn. Listed on disk but refused by the Skill tool
("Unknown skill"): read its SKILL.md directly and run the protocol.

After completing each task, list the observation records written this
session in the same turn and append a one-line summary from that listing
to checkpoints.log (ids and titles, or "none logged" followed by one line
per user correction and per incident in the task, each with why it is not
an observation) — never from memory of writing them. The reply names only
what was logged, in one line; "none logged" stays in the file. This is the
backstop: it catches a session in which the skill never ran.

The task-observer workspace for this project is:
  /home/user/jumping-game/.task-observer
Every path the skill uses derives from that root, never from the current
working directory.

A subagent dispatched by a session that runs this protocol does not run
it and does not write to the log; it reports its findings to its caller.
