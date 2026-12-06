// Regras de acesso do Radar na Cloudflare (o papel das políticas RLS do Supabase).
// Base: ramos-financeiro-2026/cloudflare/worker/access.js.
//
// Onda 1: tudo FECHADO. As regras de cada tabela entram nas ondas 3 e 5, junto com a
// sessão por PIN; até lá nenhuma tabela é lida nem gravada por fora (só ctx.service,
// usado pelas ferramentas de carga e pelos testes).
import { TABLES } from './schema.generated.js';
import { PgError } from './core.js';

const ALL_ROWS = { where: [], args: [] };

// Contexto do pedido (carregado uma vez por pedido).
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

// Filtro de linhas visíveis/alteráveis para a operação (USING do RLS).
export async function rowScope(ctx, table, method) {
  if (!TABLES[table]) throw new PgError(404, '42P01', `relation "public.${table}" does not exist`);
  if (ctx.service) return ALL_ROWS;
  throw new PgError(401, '42501', `permission denied for table ${table} (${method})`);
}

// Linha nova (POST) ou alterada (PATCH) pode ser gravada? (WITH CHECK do RLS)
export async function checkRow(ctx, table, row, method) {
  if (ctx.service) return;
  throw new PgError(401, '42501', `permission denied for table ${table} (${method})`);
}
