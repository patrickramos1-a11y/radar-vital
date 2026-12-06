// Atualiza o D1 com uma exportação nova do Supabase gravando SÓ as diferenças.
//
//   node cloudflare/tools/sync-d1.mjs <pasta-da-exportação> --remote|--local   → grava <pasta>/sync.sql e mostra o resumo
//
// Por que não usar import-d1.mjs --reset: apagar e regravar tudo grava tudo de novo
// (o limite do D1 vale para a conta inteira; no Financeiro isso estourou) e apagaria os PINs
// já gravados na Cloudflare. Aqui:
// - lê o estado atual de cada tabela no D1 (leituras não pesam no limite de gravação);
// - compara linha a linha pela chave com a exportação;
// - gera INSERT para linhas novas, UPDATE só das colunas que mudaram e DELETE do que saiu do Supabase;
// - PINs (tabela privada) nunca são tocados: o PIN migra pela ponte de primeiro acesso;
// - tabelas que o Supabase não deixou ler (manifest.unreadable) e private_* ficam intocadas;
// - como na carga completa, os gatilhos saem antes e voltam depois, para a cópia entrar como está.
// Aplicar: wrangler d1 execute radar-vital-prod --remote -c cloudflare/wrangler.jsonc --file <pasta>/sync.sql
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TABLES } from '../worker/schema.generated.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const cloudflareDir = path.resolve(here, '..');
const [dirArg, ...flags] = process.argv.slice(2);
if (!dirArg || !(flags.includes('--remote') || flags.includes('--local'))) {
  console.error('Uso: sync-d1.mjs <pasta-da-exportação> --remote|--local');
  process.exit(1);
}
const dir = path.resolve(dirArg);
const target = flags.includes('--remote') ? '--remote' : '--local';
const manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
// Views (resumos calculados) não são tabelas no D1, como em import-d1.mjs.
const exported = Object.keys(manifest.tables).filter((table) => TABLES[table] && !TABLES[table].view);
// Links trocados por copy-files.mjs (rodar antes, na mesma pasta): sem isso a sincronização voltaria
// fotos e logos para o Storage do Supabase (e logo embutido acima de 2 MB não cabe no D1).
const mapFile = path.join(dir, 'files-map.json');
const filesMap = existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, 'utf8')) : {};
const withFiles = (table, row) => (filesMap[table]?.[row.id] ? { ...row, ...filesMap[table][row.id] } : row);
const pointsToSupabaseFile = (value) => typeof value === 'string' && (/\/storage\/v1\/object\//.test(value) && /supabase\.co/.test(value) || value.startsWith('data:image'));

const wrangler = process.env.WRANGLER || path.resolve(cloudflareDir, '../../Plano-mestre/node_modules/.bin/wrangler');
const wranglerBin = existsSync(`${wrangler}.exe`) ? `${wrangler}.exe` : wrangler;
if (!existsSync(wranglerBin)) throw new Error(`wrangler não encontrado em ${wrangler} (defina WRANGLER)`);
const d1 = (sql) => {
  const output = execFileSync(wranglerBin,
    ['d1', 'execute', 'radar-vital-prod', target, '-c', path.join(cloudflareDir, 'wrangler.jsonc'), '--json', '--command', sql],
    { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, cwd: cloudflareDir });
  return JSON.parse(output.slice(output.indexOf('[')))[0].results;
};

// Mesma conversão de valores da carga completa (import-d1.mjs).
const literal = (table, column, value) => {
  if (value === null || value === undefined) return 'NULL';
  const kind = TABLES[table].columns[column];
  if (kind === 'bool') return value ? '1' : '0';
  if (kind === 'json' || (typeof value === 'object')) return `'${JSON.stringify(value).replaceAll("'", "''")}'`;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  return `'${String(value).replaceAll("'", "''")}'`;
};
// Valor como está no D1 → mesma forma textual, para comparar sem falsos positivos.
const literalFromD1 = (table, column, value) => {
  if (value === null || value === undefined) return 'NULL';
  const kind = TABLES[table].columns[column];
  if (kind === 'json' && typeof value === 'string') {
    try { return literal(table, column, JSON.parse(value)); } catch { /* texto que não é JSON: compara como texto */ }
  }
  if (kind === 'bool') return Number(value) ? '1' : '0';
  return literal(table, column, value);
};
const sameNumber = (a, b) => /^-?\d/.test(a) && /^-?\d/.test(b) && !a.startsWith("'") && !b.startsWith("'") && Number(a) === Number(b);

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
const keyOf = (table) => (TABLES[table].pk.length ? TABLES[table].pk : TABLES[table].columns.id ? ['id'] : Object.keys(TABLES[table].columns));
const triggersFile = path.join(cloudflareDir, 'migrations/0004_triggers.sql');
const triggersSql = () => (existsSync(triggersFile) ? readFileSync(triggersFile, 'utf8') : '');
const triggerNames = () => [...triggersSql().matchAll(/CREATE TRIGGER "([^"]+)"/g)].map((m) => m[1]);

const tables = order(exported);
const inserts = [];
const later = [];
const updates = [];
const deletes = [];
const summary = [];
// Referências circulares (ex.: lançamento ↔ item de fatura): a coluna entra vazia no INSERT
// e é preenchida depois que as duas pontas existem — mesma regra da carga completa.
const processed = new Set();
let knownAuth = null;

for (const table of tables) {
  const keys = keyOf(table);
  const keyOfRow = (row, fromD1) => keys.map((c) => (fromD1 ? literalFromD1 : literal)(table, c, row[c])).join('|');
  const where = (row) => keys.map((c) => `"${c}" = ${literal(table, c, row[c])}`).join(' AND ');
  const fresh = JSON.parse(readFileSync(path.join(dir, `${table}.json`), 'utf8')).map((row) => withFiles(table, row));
  const stray = fresh.find((row) => Object.values(row).some(pointsToSupabaseFile));
  if (stray) throw new Error(`${table} ${stray.id ?? ''}: arquivo ainda no Supabase. Rode copy-files.mjs nesta pasta antes.`);
  // Contas citadas que ainda não existem no D1 (auth.users não sai pela chave pública): conta vazia, como na carga.
  for (const fk of TABLES[table].fks.filter((f) => f.refTable === 'auth_users')) {
    knownAuth ??= new Set(d1('SELECT id FROM "auth_users"').map((r) => r.id));
    for (const row of fresh) if (row[fk.columns[0]] && !knownAuth.has(row[fk.columns[0]]) && knownAuth.add(row[fk.columns[0]])) inserts.push(`INSERT OR IGNORE INTO "auth_users" ("id", "email") VALUES (${literal('auth_users', 'id', row[fk.columns[0]])}, ${literal('auth_users', 'email', `legado-${row[fk.columns[0]]}@radar.invalid`)});`);
  }
  const current = new Map(d1(`SELECT * FROM "${table}"`).map((row) => [keyOfRow(row, true), row]));
  const deferred = TABLES[table].fks
    .filter((fk) => fk.columns.length === 1 && (fk.refTable === table || !processed.has(fk.refTable)) && exported.includes(fk.refTable))
    .map((fk) => fk.columns[0]);
  processed.add(table);
  let added = 0; let changed = 0; let removed = 0;

  for (const row of fresh) {
    const key = keyOfRow(row, false);
    const columns = Object.keys(row).filter((c) => TABLES[table].columns[c]);
    const before = current.get(key);
    if (!before) {
      const value = (c) => (deferred.includes(c) ? 'NULL' : literal(table, c, row[c]));
      inserts.push(`INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns.map(value).join(', ')});`);
      const pending = deferred.filter((c) => row[c] != null);
      if (pending.length) later.push(`UPDATE "${table}" SET ${pending.map((c) => `"${c}" = ${literal(table, c, row[c])}`).join(', ')} WHERE ${where(row)};`);
      added += 1;
    } else {
      current.delete(key);
      const diff = columns.filter((c) => {
        const a = literal(table, c, row[c]);
        const b = literalFromD1(table, c, before[c]);
        return a !== b && !sameNumber(a, b);
      });
      if (diff.length) {
        updates.push(`UPDATE "${table}" SET ${diff.map((c) => `"${c}" = ${literal(table, c, row[c])}`).join(', ')} WHERE ${where(row)};`);
        changed += 1;
      }
    }
  }
  for (const row of current.values()) {
    deletes.push({ table, sql: `DELETE FROM "${table}" WHERE ${keys.map((c) => `"${c}" = ${literalFromD1(table, c, row[c])}`).join(' AND ')};` });
    removed += 1;
  }
  if (added || changed || removed) summary.push({ table, added, changed, removed });
}

const deleteOrder = [...tables].reverse();
deletes.sort((a, b) => deleteOrder.indexOf(a.table) - deleteOrder.indexOf(b.table));

// Exclusões por último: assim uma linha atualizada já deixou de apontar para a que vai sair.
const statements = [...inserts, ...later, ...updates, ...deletes.map((d) => d.sql)];
console.log(`Exportação: ${manifest.exported_at} · ${tables.length} tabelas comparadas`);
if (Object.keys(manifest.unreadable || {}).length) {
  console.log(`Intocadas (o Supabase não deixou ler): ${Object.keys(manifest.unreadable).join(', ')}`);
}
for (const s of summary) console.log(`  ${s.table.padEnd(44)} +${s.added} novas · ~${s.changed} alteradas · -${s.removed} removidas`);

if (!statements.length) {
  console.log('\nNada a sincronizar: o D1 já está igual à exportação.');
  process.exit(0);
}
const lines = [];
for (const name of triggerNames()) lines.push(`DROP TRIGGER IF EXISTS "${name}";`);
lines.push(...statements);
lines.push(triggersSql());
writeFileSync(path.join(dir, 'sync.sql'), `${lines.join('\n')}\n`);
console.log(`\nsync.sql gerado: ${statements.length} comandos de dados (+ gatilhos).`);
