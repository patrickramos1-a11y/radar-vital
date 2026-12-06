// Exporta os dados do Radar Vital que a chave pública do app enxerga no Supabase.
// Nada é alterado no Supabase (só leitura). O Radar não usa o login do Supabase
// (o acesso é por PIN), então a leitura é a mesma do app. Tabelas privadas (ex.: PINs)
// não saem por aqui: o PIN migra pela ponte de primeiro acesso (veja o plano).
// Base: ramos-financeiro-2026/cloudflare/tools/export-supabase.mjs.
//
// Uso (na pasta do projeto):  node cloudflare/tools/export-supabase.mjs
// Saída: cloudflare/export/<data-hora>/ com um JSON por tabela e um resumo (manifest.json).
import { createClient } from '@supabase/supabase-js';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TABLES } from '../worker/schema.generated.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const env = Object.fromEntries(readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)
  .map((line) => /^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/.exec(line)).filter(Boolean).map((match) => [match[1], match[2]]));
// RADAR_EXPORT_URL/KEY: só para testar o script contra o Worker local.
const url = process.env.RADAR_EXPORT_URL || env.VITE_SUPABASE_URL;
const key = process.env.RADAR_EXPORT_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('Não encontrei VITE_SUPABASE_URL/VITE_SUPABASE_PUBLISHABLE_KEY no .env');

const supabase = createClient(url, key, { auth: { persistSession: false } });
console.log('\nExportação do Radar Vital (somente leitura do Supabase)\n');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.join(root, 'cloudflare/export', stamp);
mkdirSync(out, { recursive: true });
const manifest = { exported_at: new Date().toISOString(), source: new URL(url).host, tables: {}, unreadable: {}, unknown_columns: {} };
const PAGE = 1000;
const tables = Object.keys(TABLES).filter((table) => !table.startsWith('radar_team_private_'));
for (const table of tables) {
  const order = TABLES[table].pk.length ? TABLES[table].pk : TABLES[table].columns.id ? ['id'] : [Object.keys(TABLES[table].columns)[0]];
  const rows = [];
  let total = null;
  let failed = null;
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from(table).select('*', { count: from === 0 ? 'exact' : undefined });
    for (const column of order) query = query.order(column, { ascending: true });
    const { data, error, count } = await query.range(from, from + PAGE - 1);
    if (error) {
      failed = `${error.code}: ${error.message}`;
      break;
    }
    if (from === 0) total = count;
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  if (failed) {
    manifest.unreadable[table] = failed;
    console.log(`  ${table.padEnd(44)} não pôde ser lida (${failed})`);
    continue;
  }
  // Colunas que existem no Supabase mas não no esquema da Cloudflare (mudança fora do repositório).
  const extra = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((column) => !TABLES[table].columns[column]);
  if (extra.length) manifest.unknown_columns[table] = extra;
  writeFileSync(path.join(out, `${table}.json`), JSON.stringify(rows));
  manifest.tables[table] = { rows: rows.length, reported_total: total };
  console.log(`  ${table.padEnd(44)} ${String(rows.length).padStart(6)} linhas${total != null && total !== rows.length ? `  (ATENÇÃO: o Supabase informou ${total})` : ''}`);
}

writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
const totalRows = Object.values(manifest.tables).reduce((sum, item) => sum + item.rows, 0);
console.log(`\nPronto: ${Object.keys(manifest.tables).length} tabelas, ${totalRows} linhas em cloudflare/export/${stamp}`);
if (Object.keys(manifest.unreadable).length) console.log(`Tabelas não legíveis pela chave pública: ${Object.keys(manifest.unreadable).length} (veja manifest.json).`);
if (Object.keys(manifest.unknown_columns).length) console.log('ATENÇÃO: há colunas no Supabase que não estão no repositório (veja unknown_columns no manifest.json).');
process.exit(0);
