#!/usr/bin/env bash
# Копіює логіку гри (фізика, рівні, бали) у серверну функцію, щоб сервер рахував так само, як гра.
# Запускати після будь-якої зміни js/config.js, js/level.js, js/sim.js, js/score.js
# (тест tests/replay.test.mjs впаде, якщо копії розійшлися).
set -euo pipefail
cd "$(dirname "$0")/.."
for f in config level sim score; do
  cp "js/$f.js" "supabase/functions/_shared/game/$f.js"
done
echo "synced js/{config,level,sim,score}.js -> supabase/functions/_shared/game/"
