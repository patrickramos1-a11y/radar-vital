// Carrega no D1 as tabelas privadas exportadas por export-private.sql (SQL Editor do Supabase).
//
//   node cloudflare/tools/import-private.mjs <privado.json>            → grava <privado>.sql e mostra o resumo
//   node cloudflare/tools/import-private.mjs <privado.json> --remote   → também aplica no D1 radar-vital-prod
//
// Pode rodar de novo antes da virada: linha nova entra, linha existente é atualizada (pela chave
// primária). Depois da virada NÃO rodar: sobrescreveria o que já mudou no D1.
// Aceita o JSON puro ou o download do SQL Editor ([{"dados": {...}}], com dados em texto ou objeto).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TABLES } from '../worker/schema.generated.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const cloudflareDir = path.resolve(here, '..');
const [fileArg, ...flags] = process.argv.slice(2);
if (!fileArg) {
  console.error('Uso: import-private.mjs <privado.json> [--remote]');
  process.exit(1);
}
let data = JSON.parse(readFileSync(fileArg, 'utf8'));
if (Array.isArray(data)) data = data[0]?.dados ?? data[0];
if (typeof data === 'string') data = JSON.parse(data);
if (data?.dados) data = typeof data.dados === 'string' ? JSON.parse(data.dados) : data.dados;

const tables = Object.keys(data).filter((table) => {
  if (!table.startsWith('radar_team_private_') || table === 'radar_team_private_sessions') return false;
  if (!TABLES[table]) throw new Error(`${table}: não existe no D1`);
  return true;
});
const order = (list) => {
  const done = new Set(); const out = [];
  const visit = (table) => {
    if (done.has(table)) return;
    done.add(table);
    for (const fk of TABLES[table].fks) if (fk.refTable !== table && list.includes(fk.refTable)) visit(fk.refTable);
    out.push(table);
  };
  list.forEach(visit);
  return out;
};
const literal = (table, column, value) => {
  if (value === null || value === undefined) return 'NULL';
  const kind = TABLES[table].columns[column];
  if (kind === 'bool' || typeof value === 'boolean') return value ? '1' : '0';
  if (kind === 'json' || typeof value === 'object') return `'${JSON.stringify(value).replaceAll("'", "''")}'`;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  return `'${String(value).replaceAll("'", "''")}'`;
};

const lines = [];
// Contas citadas (OAuth do Ramon) precisam existir em auth_users: conta vazia, como na carga da onda 6.
const authIds = new Set();
for (const table of tables) {
  for (const fk of TABLES[table].fks.filter((f) => f.refTable === 'auth_users')) {
    for (const row of data[table]) if (row[fk.columns[0]]) authIds.add(row[fk.columns[0]]);
  }
}
for (const id of authIds) lines.push(`INSERT OR IGNORE INTO "auth_users" ("id", "email") VALUES ('${id}', 'legado-${id}@radar.invalid');`);
const summary = [];
for (const table of order(tables)) {
  const pk = TABLES[table].pk;
  for (const row of data[table]) {
    const columns = Object.keys(row).filter((column) => TABLES[table].columns[column]);
    const values = columns.map((c) => literal(table, c, row[c])).join(', ');
    const rest = columns.filter((c) => !pk.includes(c));
    lines.push(pk.length && rest.length
      ? `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${values}) ON CONFLICT (${pk.map((c) => `"${c}"`).join(', ')}) DO UPDATE SET ${rest.map((c) => `"${c}" = excluded."${c}"`).join(', ')};`
      : `INSERT OR IGNORE INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${values});`);
  }
  summary.push(`${table.padEnd(44)} ${data[table].length}`);
}
const out = fileArg.replace(/\.json$/i, '') + '.sql';
writeFileSync(out, `${lines.join('\n')}\n`);
console.log(summary.join('\n'));
console.log(`SQL gravado em ${out} (${lines.length} comandos).`);

if (flags.includes('--remote')) {
  const wrangler = process.env.WRANGLER || path.resolve(cloudflareDir, '../../Plano-mestre/node_modules/.bin/wrangler');
  const bin = existsSync(`${wrangler}.exe`) ? `${wrangler}.exe` : wrangler;
  execFileSync(bin, ['d1', 'execute', 'radar-vital-prod', '--remote', '-c', path.join(cloudflareDir, 'wrangler.jsonc'), '--file', path.resolve(out)], { stdio: 'inherit', cwd: cloudflareDir });
}
