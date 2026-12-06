// Regras de acesso do Radar na Cloudflare (o papel das políticas RLS do Supabase).
// Base: ramos-financeiro-2026/cloudflare/worker/access.js.
//
// As telas usam a chave pública (papel anon do Supabase). As regras vêm geradas em
// schema.generated.js (TABLES[t].access, por generate-d1.mjs a partir dos privilégios e das
// políticas do Postgres), por método:
//   false              → sem privilégio: 401 "permission denied", como o PostgREST;
//   { using, check }   → using filtra as linhas (null = nenhuma); check valida o que é gravado
//                        (null = recusa com o erro de RLS do Postgres).
// ctx.service (ferramentas de carga, testes e funções do Worker) passa por cima, como o
// service_role e as funções SECURITY DEFINER do Supabase.
import { TABLES } from './schema.generated.js';
import { PgError, denied, toDb, quoteId } from './core.js';

const NO_ROWS = { where: ['0'], args: [] };
const ALL_ROWS = { where: [], args: [] };

// Contexto do pedido.
export function makeContext(db, { userId = null, service = false } = {}) {
  // O D1 não aceita undefined nem booleanos como parâmetro.
  const clean = (args) => args.map((value) => (value === undefined ? null : typeof value === 'boolean' ? (value ? 1 : 0) : value));
  return {
    db,
    userId,
    service,
    all: async (sql, ...args) => (await db.prepare(sql).bind(...clean(args)).all()).results || [],
    first: (sql, ...args) => db.prepare(sql).bind(...clean(args)).first(),
    run: (sql, ...args) => db.prepare(sql).bind(...clean(args)).run(),
    stmt: (sql, ...args) => db.prepare(sql).bind(...clean(args)),
  };
}

function ruleFor(table, method) {
  const def = TABLES[table];
  if (!def) throw new PgError(404, '42P01', `relation "public.${table}" does not exist`);
  const rule = def.access?.[method];
  if (!rule) throw new PgError(401, '42501', `permission denied for table ${table}`);
  return rule;
}

// Filtro de linhas visíveis/alteráveis para a operação (USING do RLS).
export async function rowScope(ctx, table, method) {
  if (ctx.service) {
    if (!TABLES[table]) throw new PgError(404, '42P01', `relation "public.${table}" does not exist`);
    return ALL_ROWS;
  }
  const { using } = ruleFor(table, method);
  if (using == null) return NO_ROWS;
  if (using === 'true') return ALL_ROWS;
  return { where: [`(${using})`], args: [] };
}

// Linha nova (POST) ou alterada (PATCH) pode ser gravada? (WITH CHECK do RLS)
export async function checkRow(ctx, table, row, method) {
  if (ctx.service) return;
  const { check } = ruleFor(table, method);
  if (check === 'true') return;
  if (check == null) throw denied(table);
  // Regra com condição: avalia a expressão sobre a própria linha, no SQLite.
  const columns = Object.keys(TABLES[table].columns);
  const select = columns.map((column) => `? AS ${quoteId(column)}`).join(', ');
  const ok = await ctx.first(`SELECT (${check}) AS ok FROM (SELECT ${select})`, ...columns.map((column) => toDb(table, column, row[column] ?? null)));
  if (!ok?.ok) throw denied(table);
}
