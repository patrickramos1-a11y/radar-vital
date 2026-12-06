// Gêmeos para os testes de equivalência: o Postgres montado com todas as migrações do Radar
// (PGlite, funções plpgsql originais) e o Worker + D1 em memória, chamado pelo supabase-js.
// Os mesmos dados entram nos dois; cada chamada roda nos dois e o teste compara.
// Precisa de PGLITE_MODULE (veja cloudflare/README.md).
import { deepEqual } from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import worker from '../worker/index.js';
import { sqliteD1 } from './d1-sqlite.mjs';
import { toDb, fromDb } from '../worker/core.js';

export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const skip = !process.env.PGLITE_MODULE && 'defina PGLITE_MODULE para comparar com o Postgres';

// Valores que não podem bater (sorteados ou carimbados na hora) viram marcadores.
export function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value instanceof Date) return '<ts>';
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, normalize(v)]));
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)) return '<ts>';
  if (typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)) return '<token>';
  // Ids sorteados (os dos testes começam com 00000000-0000-4000-8000-).
  if (typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) && !value.startsWith('00000000-0000-4000-8000-')) return '<uuid>';
  if (typeof value === 'bigint') return Number(value);
  return value;
}

export async function twins(extraEnv = {}) {
  const { openPglite, replayMigrations } = await import('../tools/postgres-replay.mjs');
  const snapshot = (await import('../schema/postgres-schema.json', { with: { type: 'json' } })).default;
  const pg = await openPglite();
  await replayMigrations(pg);
  // Some com o que as migrações semeiam nas tabelas que os testes usam.
  await pg.exec("set session_replication_role = replica; delete from public.clients; delete from public.collaborators; set session_replication_role = origin");
  const d1 = sqliteD1();
  const env = { DB: d1, ASSETS: { fetch: async () => new Response('app') }, ...extraEnv };
  const fetcher = (input, init) => worker.fetch(new Request(input, init), env);
  const supabase = createClient('https://radar.test', 'radar-vital-cloudflare', { global: { fetch: fetcher }, auth: { persistSession: false, autoRefreshToken: false } });
  const signatures = new Map(snapshot.functions.map((fn) => [fn.proname, fn.args]));
  const anonExec = new Set((await pg.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`)).rows.map((row) => row.proname));
  // Funções que devolvem uma linha inteira: vêm como objeto JSON (como na API).
  const rowResult = new Set((await pg.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    join pg_type t on t.oid = p.prorettype where n.nspname = 'public' and t.typtype = 'c'`)).rows.map((row) => row.proname));

  // Mesmas linhas nos dois bancos (sem gatilhos, como uma carga de dados).
  async function seed(table, rows) {
    const pgTable = table.startsWith('radar_team_private_') ? `radar_team_private.${table.slice('radar_team_private_'.length)}` : `public.${table}`;
    await pg.exec('set session_replication_role = replica');
    // No D1, os gatilhos de negócio (0004) saem durante a carga e voltam depois.
    const triggers = d1.raw.prepare("select name, sql from sqlite_master where type = 'trigger' and name not like '\\_changes\\_%' escape '\\'").all();
    for (const { name } of triggers) d1.raw.exec(`drop trigger "${name}"`);
    for (const row of rows) {
      const columns = Object.keys(row);
      await pg.query(`insert into ${pgTable} (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')})`,
        columns.map((c) => (row[c] !== null && typeof row[c] === 'object' && !Array.isArray(row[c]) ? JSON.stringify(row[c]) : row[c])));
      d1.raw.prepare(`insert into "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) values (${columns.map(() => '?').join(', ')})`)
        .run(...columns.map((c) => toDb(table, c, row[c])));
    }
    for (const { sql } of triggers) d1.raw.exec(sql);
    await pg.exec('set session_replication_role = origin');
  }

  async function pgRpc(name, args) {
    const types = Object.fromEntries((signatures.get(name) || '').split(',').filter(Boolean)
      .map((part) => part.trim().replace(/ DEFAULT .*$/, '').split(/\s+(.+)/)));
    const names = Object.keys(args);
    const params = names.map((arg) => (args[arg] != null && /json/.test(types[arg]) ? JSON.stringify(args[arg]) : Array.isArray(args[arg]) ? `{${args[arg].map((v) => (v == null ? 'NULL' : `"${String(v).replace(/["\\]/g, '\\$&')}"`)).join(',')}}` : args[arg]));
    // Funções rodam como no Supabase pelo papel anon: sem EXECUTE, recusa; com, roda como dono.
    if (!anonExec.has(name)) return { ok: false, message: `permission denied for function ${name}` };
    try {
      const callSql = `public.${name}(${names.map((arg, i) => `${arg} => $${i + 1}::${types[arg]}`).join(', ')})`;
      const { rows } = await pg.query(`select ${rowResult.has(name) ? `to_jsonb(${callSql})` : callSql} as r`, params);
      const value = rows[0].r;
      return { ok: true, result: value === '' ? null : value };
    } catch (error) {
      return { ok: false, message: error.message };
    }
  }
  async function d1Rpc(name, args) {
    const { data, error } = await supabase.rpc(name, args);
    return error ? { ok: false, message: error.message } : { ok: true, result: data ?? null };
  }
  // args pode ser função do lado ('pg' | 'd1'), para passar o token de cada um.
  async function call(name, args = {}) {
    const pgSide = await pgRpc(name, typeof args === 'function' ? args('pg') : args);
    const d1Side = await d1Rpc(name, typeof args === 'function' ? args('d1') : args);
    return { pg: pgSide, d1: d1Side };
  }
  // Mesmas linhas de uma tabela nos dois (ordem por chave), já normalizadas.
  async function rows(table, orderBy, columns = '*') {
    const pgTable = table.startsWith('radar_team_private_') ? `radar_team_private.${table.slice('radar_team_private_'.length)}` : `public.${table}`;
    // date volta como texto e numeric como número (como a API devolve).
    const pgRows = (await pg.query(`select ${columns} from ${pgTable} order by ${orderBy}`, [], { parsers: { 1082: (v) => v, 1700: Number } })).rows;
    const d1Rows = d1.raw.prepare(`select ${columns} from "${table}" order by ${orderBy}`).all().map((row) => fromDb(table, { ...row }));
    // Nas linhas, verdadeiro/falso vira 1/0 dos dois lados (o SQLite não tem booleano).
    const bits = (list) => list.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'boolean' ? Number(v) : v])));
    return { pg: normalize(bits(pgRows)), d1: normalize(bits(d1Rows)) };
  }
  // Chama nos dois e exige a mesma resposta (ou o mesmo erro).
  async function same(name, args, label = name) {
    const result = await call(name, args);
    deepEqual(normalize(result.d1), normalize(result.pg), label);
    return result;
  }
  // Mesmo estado de uma tabela nos dois.
  async function sameRows(table, orderBy, columns = '*', label = table) {
    const result = await rows(table, orderBy, columns);
    deepEqual(result.d1, result.pg, label);
    return result.pg;
  }
  return { pg, d1, supabase, fetch: fetcher, seed, call, same, rows, sameRows, close: () => pg.close() };
}
