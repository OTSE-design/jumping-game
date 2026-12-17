// Таблиця промокодів Bolt → SQL для Supabase.
//
// Запуск: node tools/bolt-codes.mjs коди.csv > bolt.sql
// Формат: один код на рядок; друга колонка (необов'язково) — сума в ₴ (100/200/300/400/500).
// Роздільник — кома, крапка з комою або табуляція (копія з Google Таблиць підходить).
// Рядок-заголовок і порожні рядки пропускаються. Повтори не дублюються (on conflict do nothing).
// Готовий SQL вставити в Supabase → SQL Editor → Run.
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Вкажіть файл: node tools/bolt-codes.mjs коди.csv > bolt.sql');
  process.exit(1);
}

const rows = [];
const bad = [];
for (const [i, line] of readFileSync(file, 'utf8').split(/\r?\n/).entries()) {
  const [rawCode, rawAmount] = line.split(/[,;\t]/).map((x) => (x || '').trim().replace(/^"|"$/g, ''));
  if (!rawCode) continue;
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(rawCode)) {
    if (i > 0) bad.push(`рядок ${i + 1}: «${rawCode}»`);
    continue; // заголовок або сміття
  }
  const amount = rawAmount ? Number(rawAmount.replace(/[^\d]/g, '')) : null;
  if (rawAmount && !(amount > 0)) {
    if (i > 0) bad.push(`рядок ${i + 1}: сума «${rawAmount}»`);
    continue;
  }
  rows.push(`('${rawCode}', ${amount ?? 'null'})`);
}

if (bad.length) console.error(`Пропущено ${bad.length}:\n  ${bad.slice(0, 20).join('\n  ')}`);
if (!rows.length) {
  console.error('Жодного коду не знайдено.');
  process.exit(1);
}
console.error(`Кодів: ${rows.length}`);
console.log('insert into bolt_codes (code, amount) values');
console.log(rows.join(',\n'));
console.log('on conflict (code) do nothing;');
console.log('select bolt_stock();');
