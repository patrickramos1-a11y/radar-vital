// Gera o SQL de carga do D1 a partir de uma exportação (export-supabase.mjs) e confere o resultado.
//
//   node cloudflare/tools/import-d1.mjs sql <pasta-da-exportação>   → grava <pasta>/import.sql
//   node cloudflare/tools/import-d1.mjs verify <pasta-da-exportação> --local|--remote
//
// O SQL de carga: (1) remove os gatilhos, para a cópia entrar exatamente como está no
// Supabase (inclusive registros antigos que as travas novas não aceitariam e parcelas que
// gerariam lançamentos em duplicidade); (2) insere tudo na ordem das chaves; (3) recria os
// gatilhos de 0002_triggers.sql. Só para o D1 vazio; depois disso use sync-d1.mjs.
// Sem --reset: no Financeiro apagar e regravar tudo estourou o limite da conta (lição de 11/2026).
// Base: ramos-financeiro-2026/cloudflare/tools/import-d1.mjs.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TABLES } from '../worker/schema.generated.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const cloudflareDir = path.resolve(here, '..');
const [mode, dirArg, ...flags] = process.argv.slice(2);
if (!['sql', 'verify'].includes(mode) || !dirArg) {
  console.error('Uso: import-d1.mjs sql|verify <pasta-da-exportação> [--local|--remote]');
  process.exit(1);
}
const dir = path.resolve(dirArg);
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const exported = Object.keys(manifest.tables);

// Ordem: tabelas referenciadas antes (ciclos são resolvidos pelo adiamento das chaves).
function order(tables) {
  const done = new Set();
  const out = [];
  const visit = (table, stack = new Set()) => {
    if (done.has(table) || stack.has(table)) return;
    stack.add(table);
    for (const fk of TABLES[table]?.fks || []) if (fk.refTable !== table && tables.includes(fk.refTable)) visit(fk.refTable, stack);
    done.add(table);
    out.push(table);
  };
  tables.forEach((table) => visit(table));
  return out;
}
const literal = (table, column, value) => {
  if (value === null || value === undefined) return 'NULL';
  const kind = TABLES[table].columns[column];
  if (kind === 'bool') return value ? '1' : '0';
  if (kind === 'json' || (typeof value === 'object')) return `'${JSON.stringify(value).replaceAll("'", "''")}'`;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  return `'${String(value).replaceAll("'", "''")}'`;
};
const triggersFile = path.join(cloudflareDir, 'migrations/0002_triggers.sql');
const triggersSql = () => (existsSync(triggersFile) ? readFileSync(triggersFile, 'utf8') : '');
const triggerNames = () => [...triggersSql().matchAll(/CREATE TRIGGER "([^"]+)"/g)].map((match) => match[1]);

if (mode === 'sql') {
  const lines = [];
  for (const name of triggerNames()) lines.push(`DROP TRIGGER IF EXISTS "${name}";`);
  const tables = order(exported);
  // O D1 remoto confere as chaves linha a linha (não adia para o fim). Em referências
  // circulares (ex.: lançamento ↔ item de fatura, conta ↔ categoria), a coluna entra vazia
  // e é preenchida numa segunda passada, depois que as duas pontas existem.
  let total = 0;
  const inserted = new Set();
  const later = [];
  for (const table of tables) {
    const rows = JSON.parse(readFileSync(path.join(dir, `${table}.json`), 'utf8'));
    const deferred = TABLES[table].fks
      .filter((fk) => fk.columns.length === 1 && (fk.refTable === table || !inserted.has(fk.refTable)) && exported.includes(fk.refTable))
      .map((fk) => fk.columns[0]);
    const pk = TABLES[table].pk;
    if (deferred.length && !pk.length) throw new Error(`${table}: referência circular em tabela sem chave primária`);
    for (const row of rows) {
      const columns = Object.keys(row).filter((column) => TABLES[table].columns[column]);
      const value = (c) => (deferred.includes(c) ? 'NULL' : literal(table, c, row[c]));
      lines.push(`INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns.map(value).join(', ')});`);
      const pending = deferred.filter((c) => row[c] != null);
      if (pending.length) {
        later.push(`UPDATE "${table}" SET ${pending.map((c) => `"${c}" = ${literal(table, c, row[c])}`).join(', ')} WHERE ${pk.map((c) => `"${c}" = ${literal(table, c, row[c])}`).join(' AND ')};`);
      }
      total += 1;
    }
    inserted.add(table);
  }
  lines.push(...later);
  lines.push(triggersSql());
  writeFileSync(path.join(dir, 'import.sql'), `${lines.join('\n')}\n`);
  if (later.length) console.log(`${later.length} ligações circulares preenchidas na segunda passada.`);
  console.log(`import.sql gerado: ${total} linhas de ${tables.length} tabelas.`);
  process.exit(0);
}

// ---------- conferência: contagem e impressão digital (hash dos ids) por tabela ----------
const target = flags.includes('--remote') ? '--remote' : '--local';
const wrangler = process.env.WRANGLER || path.resolve(cloudflareDir, '../../Plano-mestre/node_modules/.bin/wrangler');
if (!existsSync(wrangler) && !existsSync(`${wrangler}.exe`)) throw new Error(`wrangler não encontrado em ${wrangler} (defina WRANGLER)`);
const d1 = (sql) => {
  const output = execFileSync(existsSync(`${wrangler}.exe`) ? `${wrangler}.exe` : wrangler,
    ['d1', 'execute', 'radar-vital-prod', target, '-c', path.join(cloudflareDir, 'wrangler.jsonc'), '--json', '--command', sql], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, cwd: cloudflareDir });
  return JSON.parse(output.slice(output.indexOf('[')))[0].results;
};
const keyOf = (table) => (TABLES[table].pk.length ? TABLES[table].pk : TABLES[table].columns.id ? ['id'] : Object.keys(TABLES[table].columns));
const fingerprint = (keys) => createHash('sha256').update(keys.sort().join(',')).digest('hex').slice(0, 16);
let problems = 0;
for (const table of order(exported)) {
  const rows = JSON.parse(readFileSync(path.join(dir, `${table}.json`), 'utf8'));
  const columns = keyOf(table);
  const expected = fingerprint(rows.map((row) => columns.map((c) => String(row[c])).join('|')));
  const found = d1(`SELECT ${columns.map((c) => `CAST("${c}" AS TEXT) AS "${c}"`).join(', ')} FROM "${table}"`);
  const actual = fingerprint(found.map((row) => columns.map((c) => String(row[c])).join('|')));
  const ok = rows.length === found.length && expected === actual;
  if (!ok) problems += 1;
  console.log(`${ok ? 'OK ' : 'ERRO'} ${table.padEnd(44)} exportado ${String(rows.length).padStart(6)} · no D1 ${String(found.length).padStart(6)}`);
}
// shortcut: conferência dos saldos de estrelas entra na onda 6, junto com as regras da onda 5.
console.log(problems ? `\n${problems} tabela(s) com diferença.` : '\nTodas as tabelas conferem com a exportação.');
process.exit(problems ? 1 : 0);
