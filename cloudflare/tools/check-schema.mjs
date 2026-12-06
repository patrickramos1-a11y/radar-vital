// Confere o retrato das migrações (cloudflare/schema/postgres-schema.json) contra
// src/integrations/supabase/types.ts, que o Lovable gera a partir do banco REAL.
// Mostra tabelas, visões, colunas e funções que existem só de um lado, e colunas cuja
// obrigatoriedade (null) difere. Uso: node cloudflare/tools/check-schema.mjs
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT } from './postgres-replay.mjs';

const snapshot = JSON.parse(await readFile(path.join(ROOT, 'cloudflare/schema/postgres-schema.json'), 'utf8'));
const types = (await readFile(path.join(ROOT, 'src/integrations/supabase/types.ts'), 'utf8')).replace(/\r\n/g, '\n');
const pub = types.slice(types.indexOf('public: {'));
const section = (from, to) => pub.slice(pub.indexOf(`${from}: {`), pub.indexOf(`${to}: {`));

// { tabela: { coluna: nullable } } a partir dos blocos Row.
function rows(text) {
  const out = {};
  for (const match of text.matchAll(/^ {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\}/gm)) {
    out[match[1]] = Object.fromEntries([...match[2].matchAll(/^ {10}(\w+): (.*)$/gm)].map((col) => [col[1], /\| null$/.test(col[2])]));
  }
  return out;
}
const typeTables = rows(section('Tables', 'Views'));
const typeViews = rows(section('Views', 'Functions'));
const typeFunctions = new Set([...section('Functions', 'Enums').matchAll(/^ {6}(\w+):/gm)].map((match) => match[1]));

const snapTables = {};
for (const column of snapshot.columns.filter((item) => item.table_schema === 'public')) {
  (snapTables[column.table_name] ||= {})[column.column_name] = column.is_nullable === 'YES';
}
const snapViews = new Set(snapshot.views.map((view) => view.table_name));
const snapFunctions = new Set(snapshot.functions.map((fn) => fn.proname));

const only = (a, b) => [...a].filter((item) => !b.has(item)).sort();
const report = [];
const line = (label, list) => list.length && report.push(`${label} (${list.length}): ${list.join(', ')}`);
line('Tabelas só no banco real', only(Object.keys(typeTables), new Set(Object.keys(snapTables))));
line('Tabelas só nas migrações', only(Object.keys(snapTables), new Set(Object.keys(typeTables))));
line('Visões só no banco real', only(Object.keys(typeViews), snapViews));
line('Visões só nas migrações', only(snapViews, new Set(Object.keys(typeViews))));
line('Funções só no banco real', only(typeFunctions, snapFunctions));
for (const [table, columns] of Object.entries(typeTables)) {
  const snap = snapTables[table];
  if (!snap) continue;
  line(`  ${table}: colunas só no banco real`, only(Object.keys(columns), new Set(Object.keys(snap))));
  line(`  ${table}: colunas só nas migrações`, only(Object.keys(snap), new Set(Object.keys(columns))));
  line(`  ${table}: null diferente`, Object.keys(columns).filter((column) => column in snap && snap[column] !== columns[column]));
}
console.log(`Retrato: ${Object.keys(snapTables).length} tabelas públicas, ${snapViews.size} visões, ${snapFunctions.size} funções.`);
console.log(`types.ts: ${Object.keys(typeTables).length} tabelas, ${Object.keys(typeViews).length} visões, ${typeFunctions.size} funções.`);
console.log(report.length ? report.join('\n') : 'Tudo confere.');
