#!/usr/bin/env bash
# Збирає сайт для публікації (Cloudflare Pages): лише те, що потрібно браузеру.
# Cloudflare Pages: Build command = bash tools/build.sh, Build output directory = dist
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist
cp -r index.html css js assets staff privacy dist/
rm -f dist/assets/.gitkeep
# заголовки: сторінку персоналу не індексувати і не кешувати надовго
cat > dist/_headers <<'H'
/staff/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
H
echo "built dist/ ($(du -sh dist | cut -f1))"
