// Adaptador PostgREST → Cloudflare D1.
//
// O app usa o cliente oficial do Supabase (supabase-js), que fala com o banco por
// URLs PostgREST (/rest/v1/tabela?select=…&coluna=eq.valor). Este adaptador entende
// o subconjunto que o app usa e o executa no D1, mantendo o contrato:
//   • seleção com relacionamentos embutidos (ex.: "*, cost_centers(id, name)");
//   • filtros eq/neq/gt/gte/lt/lte/like/ilike/in/is, not.…, or=(…) e and(…);
//   • ordem, limit/offset, contagem exata (Content-Range) e .single()/.maybeSingle();
//   • insert/upsert/update/delete com "return=representation";
//   • regras de acesso (RLS) de access.js e gatilhos que dependem do usuário logado;
//   • erros com os códigos do Postgres/PostgREST.
// Nenhum texto da URL vira SQL: tabelas e colunas são conferidas no manifesto e os
// valores vão sempre como parâmetros.
import { TABLES } from './schema.generated.js';
import { PgError, errorResponse, fromDbError, fromDb, toDb, json, nowTs, quoteId, uuid, columnKind } from './core.js';
import { rowScope, checkRow } from './access.js';
import { RPC, PUBLIC_RPC } from './rpc.js';
import { sessionCollaborator, isTeamAdmin } from './rpc-pin.js';

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or', 'and', 'not.or', 'not.and']);
const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };

function assertColumn(table, column) {
  if (!columnKind(table, column)) throw new PgError(400, '42703', `column ${table}.${column} does not exist`);
  return quoteId(column);
}

// Divide no nível de cima por vírgula, respeitando parênteses e aspas.
function splitTop(text) {
  const parts = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (!quoted && char === '(') depth += 1;
    if (!quoted && char === ')') depth -= 1;
    if (!quoted && depth === 0 && char === ',') {
      parts.push(current);
      current = '';
    } else current += char;
  }
  if (current !== '' || parts.length) parts.push(current);
  return parts;
}
const unquote = (value) => (value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1).replace(/\\(.)/g, '$1') : value);

// ---------- select=… ----------
export function parseSelect(text) {
  if (text == null || text.trim() === '') return [{ type: 'star' }];
  return splitTop(text.replace(/\s+(?=([^"]*"[^"]*")*[^"]*$)/g, '')).filter(Boolean).map((item) => {
    if (item === '*') return { type: 'star' };
    const open = item.indexOf('(');
    if (open >= 0) {
      if (!item.endsWith(')')) throw new PgError(400, 'PGRST100', `"failed to parse select parameter (${item})"`);
      const head = item.slice(0, open);
      const children = parseSelect(item.slice(open + 1, -1));
      const [aliasPart, rest] = head.includes(':') ? head.split(':') : [null, head];
      const [target, ...hints] = rest.split('!');
      const inner = hints.includes('inner');
      const hint = hints.find((value) => value !== 'inner' && value !== 'left') || null;
      return { type: 'embed', alias: aliasPart || null, target, hint, inner, children };
    }
    if (item.includes('::')) throw new PgError(400, 'PGRST100', 'casts are not supported');
    const [alias, column] = item.includes(':') ? item.split(':') : [null, item];
    return { type: 'col', alias, column };
  });
}

// ---------- filtros ----------
// Uma condição "coluna.op.valor" (ou "op.valor" com a coluna à parte) → SQL.
function condition(table, column, expression, out) {
  const quoted = assertColumn(table, column);
  let value = expression;
  let negate = false;
  if (value.startsWith('not.')) {
    negate = true;
    value = value.slice(4);
  }
  const dot = value.indexOf('.');
  if (dot < 0) throw new PgError(400, 'PGRST100', `"failed to parse filter (${expression})"`);
  const op = value.slice(0, dot);
  const operand = value.slice(dot + 1);
  let sql;
  if (OPS[op]) {
    sql = `${quoted} ${OPS[op]} ?`;
    out.args.push(toDb(table, column, coerce(table, column, unquote(operand))));
  } else if (op === 'in') {
    if (!/^\(.*\)$/s.test(operand)) throw new PgError(400, 'PGRST100', `"failed to parse filter (${expression})"`);
    const list = splitTop(operand.slice(1, -1)).map(unquote).map((item) => toDb(table, column, coerce(table, column, item)));
    // json_each mantém um só parâmetro (o D1 aceita no máximo 100 por consulta).
    sql = `${quoted} IN (SELECT value FROM json_each(?))`;
    out.args.push(JSON.stringify(list));
  } else if (op === 'is') {
    if (operand === 'null') sql = `${quoted} IS NULL`;
    else if (operand === 'true') sql = `${quoted} = 1`;
    else if (operand === 'false') sql = `${quoted} = 0`;
    else throw new PgError(400, 'PGRST100', `"failed to parse filter (${expression})"`);
  } else if (op === 'like' || op === 'ilike') {
    const pattern = unquote(operand).replaceAll('*', '%');
    if (op === 'like') {
      sql = `${quoted} GLOB ?`;
      out.args.push(pattern.replace(/[[\]?*]/g, (char) => `[${char}]`).replaceAll('%', '*').replaceAll('_', '?'));
    } else if (/[^\x00-\x7f]/.test(pattern)) {
      // LIKE do SQLite só ignora maiúsculas em ASCII; com acentos, o filtro é feito em JS.
      sql = '1';
      out.js.push(ilikeMatcher(column, pattern, negate));
      return sql;
    } else {
      sql = `${quoted} LIKE ? ESCAPE '\\'`;
      out.args.push(pattern);
    }
  } else throw new PgError(400, 'PGRST100', `operator ${op} is not supported`);
  return negate ? `NOT (${sql})` : sql;
}
function coerce(table, column, raw) {
  const kind = columnKind(table, column);
  if (kind === 'bool') return raw === 'true' ? true : raw === 'false' ? false : raw;
  if ((kind === 'int' || kind === 'num') && raw !== '' && !Number.isNaN(Number(raw))) return Number(raw);
  return raw;
}
function ilikeMatcher(column, pattern, negate) {
  const source = pattern.split(/(%|_)/).map((part) => (part === '%' ? '.*' : part === '_' ? '.' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('');
  const regex = new RegExp(`^${source}$`, 'isu');
  return (row) => {
    const hit = row[column] != null && regex.test(String(row[column]));
    return negate ? !hit : hit;
  };
}
// or=(a.eq.1,and(b.gte.2,b.lte.3)) — expressão lógica do PostgREST.
function logic(table, operator, inner, out) {
  const items = splitTop(inner).map((item) => {
    const nested = /^(not\.)?(and|or)\((.*)\)$/s.exec(item);
    if (nested) {
      const sql = logic(table, nested[2], nested[3], out);
      return nested[1] ? `NOT (${sql})` : sql;
    }
    const dot = item.indexOf('.');
    if (dot < 0) throw new PgError(400, 'PGRST100', `"failed to parse logic tree (${item})"`);
    return condition(table, item.slice(0, dot), item.slice(dot + 1), out);
  });
  if (out.js.length && operator === 'or') throw new PgError(400, 'PGRST100', 'ilike with accents inside or() is not supported');
  return `(${items.join(operator === 'or' ? ' OR ' : ' AND ')})`;
}
export function parseFilters(table, entries) {
  const out = { where: [], args: [], js: [] };
  for (const [key, value] of entries) {
    if (key === 'select' || key === 'order' || key === 'limit' || key === 'offset' || key === 'on_conflict' || key === 'columns') continue;
    const logical = /^(not\.)?(or|and)$/.exec(key);
    if (logical) {
      if (!/^\(.*\)$/s.test(value)) throw new PgError(400, 'PGRST100', `"failed to parse logic tree (${value})"`);
      const sql = logic(table, logical[2], value.slice(1, -1), out);
      out.where.push(logical[1] ? `NOT ${sql}` : sql);
      continue;
    }
    if (key.includes('.')) throw new PgError(400, 'PGRST100', 'filters on embedded resources are not supported');
    out.where.push(condition(table, key, value, out));
  }
  return out;
}
function parseOrder(table, order) {
  if (!order) return '';
  const parts = splitTop(order).map((item) => {
    const [name, ...mods] = item.split('.');
    if (name.includes('(')) throw new PgError(400, 'PGRST100', 'ordering by embedded resources is not supported');
    const column = assertColumn(table, name);
    const direction = mods.includes('desc') ? 'DESC' : 'ASC';
    // Como o Postgres: ASC põe nulos no fim, DESC no começo.
    const nulls = mods.includes('nullsfirst') ? 'NULLS FIRST' : mods.includes('nullslast') ? 'NULLS LAST' : direction === 'ASC' ? 'NULLS LAST' : 'NULLS FIRST';
    return `${column} ${direction} ${nulls}`;
  });
  return ` ORDER BY ${parts.join(', ')}`;
}

// ---------- relacionamentos ----------
function resolveEmbed(parent, node) {
  const def = TABLES[parent];
  const matches = (fk) => !node.hint || fk.name === node.hint || (fk.columns.length === 1 && fk.columns[0] === node.hint);
  // "apelido:coluna_fk(…)" — embute pela coluna de chave estrangeira.
  if (def.columns[node.target]) {
    const fk = def.fks.find((item) => item.columns.length === 1 && item.columns[0] === node.target);
    if (!fk) throw new PgError(400, 'PGRST200', `Could not find a relationship between '${parent}' and '${node.target}'`);
    return { many: false, table: fk.refTable, local: fk.columns[0], remote: fk.refColumns[0] };
  }
  const target = TABLES[node.target];
  if (!target) throw new PgError(400, 'PGRST200', `Could not find a relationship between '${parent}' and '${node.target}' in the schema cache`);
  const candidates = [
    ...def.fks.filter((fk) => fk.refTable === node.target && fk.columns.length === 1 && matches(fk))
      .map((fk) => ({ many: false, table: node.target, local: fk.columns[0], remote: fk.refColumns[0] })),
    ...target.fks.filter((fk) => fk.refTable === parent && fk.columns.length === 1 && matches(fk) && parent !== node.target)
      .map((fk) => ({ many: true, table: node.target, local: fk.refColumns[0], remote: fk.columns[0] })),
  ];
  if (candidates.length === 1) return candidates[0];
  if (!candidates.length) throw new PgError(400, 'PGRST200', `Could not find a relationship between '${parent}' and '${node.target}' in the schema cache`);
  throw new PgError(300, 'PGRST201', `Could not embed because more than one relationship was found for '${parent}' and '${node.target}'`);
}

async function embedInto(ctx, parentTable, rows, tree) {
  for (const node of tree.filter((item) => item.type === 'embed')) {
    const rel = resolveEmbed(parentTable, node);
    const key = node.alias || node.target;
    const keys = [...new Set(rows.map((row) => row[rel.local]).filter((value) => value != null))];
    let related = [];
    if (keys.length) {
      const scope = await rowScope(ctx, rel.table, 'GET');
      const where = [...scope.where, `${quoteId(rel.remote)} IN (SELECT value FROM json_each(?))`];
      related = (await ctx.all(`SELECT * FROM ${quoteId(rel.table)} WHERE ${where.join(' AND ')}`, ...scope.args, JSON.stringify(keys)))
        .map((row) => fromDb(rel.table, row));
      await embedInto(ctx, rel.table, related, node.children);
    }
    const grouped = new Map();
    for (const row of related) {
      const id = row[rel.remote];
      if (!grouped.has(id)) grouped.set(id, []);
      grouped.get(id).push(row);
    }
    for (const row of rows) {
      const found = grouped.get(row[rel.local]) || [];
      row[`\u0000${key}`] = { node, table: rel.table, value: rel.many ? found : found[0] ?? null };
    }
  }
}
function project(table, row, tree) {
  const out = {};
  for (const node of tree) {
    if (node.type === 'star') {
      for (const column of Object.keys(TABLES[table].columns)) if (column in row) out[column] = row[column];
    } else if (node.type === 'col') {
      if (!columnKind(table, node.column)) throw new PgError(400, '42703', `column ${table}.${node.column} does not exist`);
      out[node.alias || node.column] = row[node.column] ?? null;
    } else {
      const key = node.alias || node.target;
      const holder = row[`\u0000${key}`];
      const value = holder.value;
      out[key] = Array.isArray(value)
        ? value.map((item) => project(holder.table, item, node.children))
        : value
          ? project(holder.table, value, node.children)
          : null;
    }
  }
  return out;
}
const innerOk = (row, tree) =>
  tree.filter((node) => node.type === 'embed' && node.inner).every((node) => {
    const value = row[`\u0000${node.alias || node.target}`].value;
    return Array.isArray(value) ? value.length > 0 : value != null;
  });

// Leitura completa (filtros, ordem, página, embutidos). Devolve { rows, total }.
// countOnly (pedido HEAD, ex.: .select('*', { count: 'exact', head: true })): só a contagem,
// sem buscar as linhas — cada linha buscada conta no limite diário de leituras do D1.
export async function selectRows(ctx, table, params, { method = 'GET', wantCount = false, countOnly = false } = {}) {
  const scope = await rowScope(ctx, table, method);
  const filters = parseFilters(table, params.entries);
  const tree = parseSelect(params.get('select'));
  const where = [...scope.where, ...filters.where];
  const args = [...scope.args, ...filters.args];
  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const limit = params.get('limit') != null ? Number(params.get('limit')) : null;
  const offset = params.get('offset') != null ? Number(params.get('offset')) : 0;
  const needsJs = filters.js.length > 0 || tree.some((node) => node.type === 'embed' && node.inner);
  if (countOnly && !needsJs) {
    const total = wantCount ? (await ctx.first(`SELECT count(*) AS n FROM ${quoteId(table)}${whereSql}`, ...args))?.n ?? 0 : null;
    return { rows: [], total, offset };
  }
  let sql = `SELECT * FROM ${quoteId(table)}${whereSql}${parseOrder(table, params.get('order'))}`;
  const pageArgs = [];
  if (!needsJs && limit != null) {
    sql += ' LIMIT ? OFFSET ?';
    pageArgs.push(limit, offset);
  } else if (!needsJs && offset) {
    sql += ' LIMIT -1 OFFSET ?';
    pageArgs.push(offset);
  }
  let rows = (await ctx.all(sql, ...args, ...pageArgs)).map((row) => fromDb(table, row));
  if (filters.js.length) rows = rows.filter((row) => filters.js.every((test) => test(row)));
  await embedInto(ctx, table, rows, tree);
  let total = null;
  if (needsJs) {
    rows = rows.filter((row) => innerOk(row, tree));
    total = rows.length;
    rows = limit != null ? rows.slice(offset, offset + limit) : rows.slice(offset);
  } else if (wantCount) {
    total = (await ctx.first(`SELECT count(*) AS n FROM ${quoteId(table)}${whereSql}`, ...args))?.n ?? 0;
  }
  return { rows: rows.map((row) => project(table, row, tree)), total, offset };
}

// ---------- escrita ----------
// Tabelas cuja linha é ajustada por gatilho AFTER (migrations/0004_triggers.sql): o RETURNING
// do SQLite não vê o ajuste, então a resposta relê as linhas gravadas.
const REREAD = new Set(['tasks', 'priorities', 'deliverables', 'challenges', 'master_plan_self_assessments']);
// ensure_completed_deliverable_date (BEFORE no Postgres): a entrega concluída sem data ganha a
// data antes do CHECK (completed_at IS NOT NULL) do D1.
function deliverableDate(row) {
  if (row.completed_at == null && (row.status ?? 'concluido') === 'concluido') row.completed_at = row.updated_at ?? row.created_at ?? nowTs();
}
async function reread(ctx, table, rows) {
  if (!REREAD.has(table) || !rows.length) return rows;
  const fresh = await ctx.all(`SELECT rowid AS "__rowid", * FROM ${quoteId(table)} WHERE rowid IN (SELECT value FROM json_each(?))`, JSON.stringify(rows.map((row) => row.__rowid)));
  const byRowid = new Map(fresh.map((row) => [row.__rowid, row]));
  return rows.map((row) => byRowid.get(row.__rowid)).filter(Boolean).map(({ __rowid, ...row }) => row);
}
async function fillDefaults(ctx, table, row) {
  const def = TABLES[table];
  if (def.pk.length === 1 && def.defaults[def.pk[0]] === 'uuid' && row[def.pk[0]] === undefined) row[def.pk[0]] = uuid();
  return row;
}
function insertStatement(ctx, table, row, conflict) {
  const columns = Object.keys(row);
  columns.forEach((column) => assertColumn(table, column));
  let sql = `INSERT INTO ${quoteId(table)} (${columns.map(quoteId).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
  const args = columns.map((column) => toDb(table, column, row[column]));
  if (conflict) {
    const target = conflict.columns.map((column) => assertColumn(table, column)).join(', ');
    const updates = columns.filter((column) => !conflict.columns.includes(column) && column !== TABLES[table].pk[0] && !(TABLES[table].touch && column === 'updated_at'));
    const sets = updates.map((column) => `${quoteId(column)} = excluded.${quoteId(column)}`);
    if (TABLES[table].touch) sets.push(`"updated_at" = '${nowTs()}'`);
    sql += conflict.ignore || !sets.length ? ` ON CONFLICT (${target}) DO NOTHING` : ` ON CONFLICT (${target}) DO UPDATE SET ${sets.join(', ')}`;
  }
  return ctx.stmt(`${sql} RETURNING ${REREAD.has(table) ? 'rowid AS "__rowid", ' : ''}*`, ...args);
}

export async function insertRows(ctx, table, body, { columnsParam = null, prefer = {}, onConflict = null } = {}) {
  const input = Array.isArray(body) ? body : [body];
  if (input.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) throw new PgError(400, 'PGRST102', 'All object keys must match');
  const union = columnsParam
    ? columnsParam.split(',').map((name) => unquote(name.trim()))
    : [...new Set(input.flatMap((row) => Object.keys(row)))];
  const rows = [];
  for (const original of input) {
    const row = {};
    for (const column of union) {
      if (column in original) row[column] = original[column];
      else if (prefer.missing !== 'default' && Array.isArray(body)) row[column] = null;
    }
    await fillDefaults(ctx, table, row);
    if (table === 'deliverables') deliverableDate(row);
    await checkRow(ctx, table, row, 'POST');
    rows.push(row);
  }
  const merge = prefer.resolution === 'merge-duplicates' || prefer.resolution === 'ignore-duplicates';
  const conflict = merge ? { columns: onConflict ? onConflict.split(',').map((name) => name.trim()) : TABLES[table].pk, ignore: prefer.resolution === 'ignore-duplicates' } : null;
  const statements = rows.map((row) => insertStatement(ctx, table, row, conflict));
  const results = await ctx.db.batch(statements);
  const written = results.slice(0, statements.length).flatMap((result) => result.results || []);
  return (await reread(ctx, table, written)).map((row) => fromDb(table, row));
}

export async function updateRows(ctx, table, params, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new PgError(400, 'PGRST102', 'Invalid body');
  const columns = Object.keys(body);
  columns.forEach((column) => assertColumn(table, column));
  if (!columns.length) return [];
  const scope = await rowScope(ctx, table, 'PATCH');
  const filters = parseFilters(table, params.entries);
  if (filters.js.length) throw new PgError(400, 'PGRST100', 'ilike with accents is not supported in updates');
  const where = [...scope.where, ...filters.where];
  const before = await ctx.all(`SELECT rowid AS "__rowid", * FROM ${quoteId(table)}${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`, ...scope.args, ...filters.args);
  if (!before.length) return [];
  const values = { ...body };
  if (TABLES[table].touch) values.updated_at = nowTs();
  if (table === 'deliverables' && 'completed_at' in values && values.completed_at == null) values.completed_at = values.updated_at;
  // WITH CHECK: cada linha resultante continua permitida ao usuário.
  for (const row of before) await checkRow(ctx, table, { ...fromDb(table, row), ...body }, 'PATCH');
  const setColumns = Object.keys(values);
  const statement = ctx.stmt(
    `UPDATE ${quoteId(table)} SET ${setColumns.map((column) => `${quoteId(column)} = ?`).join(', ')} WHERE rowid IN (SELECT value FROM json_each(?)) RETURNING ${REREAD.has(table) ? 'rowid AS "__rowid", ' : ''}*`,
    ...setColumns.map((column) => toDb(table, column, values[column])),
    JSON.stringify(before.map((row) => row.__rowid)),
  );
  const [result] = await ctx.db.batch([statement]);
  return (await reread(ctx, table, result.results || [])).map((row) => fromDb(table, row));
}

export async function deleteRows(ctx, table, params) {
  const scope = await rowScope(ctx, table, 'DELETE');
  const filters = parseFilters(table, params.entries);
  if (filters.js.length) throw new PgError(400, 'PGRST100', 'ilike with accents is not supported in deletes');
  const where = [...scope.where, ...filters.where];
  const sql = `DELETE FROM ${quoteId(table)}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} RETURNING *`;
  return (await ctx.all(sql, ...scope.args, ...filters.args)).map((row) => fromDb(table, row));
}

// O papel em collaborators decide quem redefine PIN: gravar pessoas exige sessão de PIN de
// administrador. Só a aparência do perfil continua aberta, como o resto da API.
const OPEN_PROFILE_COLUMNS = new Set(['color', 'initials', 'photo_url', 'is_central_only']);
async function guardCollaborators(ctx, request, method, body) {
  if (ctx.service) return;
  if (method === 'PATCH' && Object.keys(body ?? {}).every((column) => OPEN_PROFILE_COLUMNS.has(column))) return;
  const session = await sessionCollaborator(ctx, request.headers.get('x-radar-session'));
  if (!session || !(await isTeamAdmin(ctx, session.id))) throw new PgError(403, '42501', 'Só um administrador, com o PIN, pode alterar o cadastro de pessoas.');
}

// ---------- HTTP ----------
function parsePrefer(header = '') {
  const prefer = {};
  for (const item of header.split(',').map((value) => value.trim()).filter(Boolean)) {
    const [key, value] = item.split('=');
    prefer[key] = value;
  }
  return prefer;
}
const OBJECT_ACCEPT = 'application/vnd.pgrst.object+json';
function singleOrError(rows) {
  if (rows.length !== 1) {
    throw new PgError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned', `The result contains ${rows.length} rows`);
  }
  return rows[0];
}
// Embutidos e colunas pedidos no select também valem para a resposta das escritas.
async function representation(ctx, table, rows, select) {
  const tree = parseSelect(select);
  await embedInto(ctx, table, rows, tree);
  return rows.map((row) => project(table, row, tree));
}

export async function handleRest(ctx, request, path) {
  try {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const prefer = parsePrefer(request.headers.get('Prefer') || '');
    const wantsObject = (request.headers.get('Accept') || '').includes(OBJECT_ACCEPT);
    const text = method === 'GET' || method === 'HEAD' ? '' : await request.text();
    let body;
    try {
      body = text ? JSON.parse(text) : undefined;
    } catch {
      throw new PgError(400, 'PGRST102', 'Empty or invalid json');
    }

    if (path.startsWith('rpc/')) {
      const name = path.slice(4);
      const fn = Object.hasOwn(RPC, name) ? RPC[name] : null;
      if (!fn) throw new PgError(404, 'PGRST202', `Could not find the function public.${name} in the schema cache`);
      if (!ctx.userId && !ctx.service && !PUBLIC_RPC.has(name)) throw new PgError(401, '42501', `permission denied for function ${name}`);
      const args = method === 'GET' ? Object.fromEntries(url.searchParams) : body || {};
      const result = await fn(ctx, args);
      if (result === undefined) return new Response(null, { status: 204 });
      return json(wantsObject && Array.isArray(result) ? singleOrError(result) : result);
    }

    const table = path;
    if (!/^[a-z_][a-z0-9_]*$/.test(table) || !TABLES[table] || table.startsWith('private_')) {
      throw new PgError(404, '42P01', `relation "public.${table}" does not exist`);
    }
    const search = url.searchParams;
    const params = { entries: [...search.entries()], get: (key) => search.get(key) };
    const represent = prefer.return === 'representation';

    if (method === 'GET' || method === 'HEAD') {
      const wantCount = prefer.count === 'exact' || prefer.count === 'planned' || prefer.count === 'estimated';
      const { rows, total, offset } = await selectRows(ctx, table, params, { wantCount, countOnly: method === 'HEAD' });
      const range = rows.length ? `${offset}-${offset + rows.length - 1}` : '*';
      const headers = { 'Content-Range': `${range}/${total ?? '*'}` };
      if (method === 'HEAD') return new Response(null, { status: 200, headers });
      return json(wantsObject ? singleOrError(rows) : rows, 200, headers);
    }
    if (table === 'collaborators') await guardCollaborators(ctx, request, method, body);
    if (method === 'POST') {
      const rows = await insertRows(ctx, table, body, { columnsParam: search.get('columns'), prefer, onConflict: search.get('on_conflict') });
      if (!represent) return new Response(null, { status: 201 });
      const out = await representation(ctx, table, rows, search.get('select'));
      return json(wantsObject ? singleOrError(out) : out, 201);
    }
    if (method === 'PATCH') {
      const rows = await updateRows(ctx, table, params, body);
      if (!represent) return new Response(null, { status: 204 });
      const out = await representation(ctx, table, rows, search.get('select'));
      return json(wantsObject ? singleOrError(out) : out);
    }
    if (method === 'DELETE') {
      const rows = await deleteRows(ctx, table, params);
      if (!represent) return new Response(null, { status: 204 });
      const out = await representation(ctx, table, rows, search.get('select'));
      return json(wantsObject ? singleOrError(out) : out);
    }
    throw new PgError(405, 'PGRST117', `Unsupported HTTP method: ${method}`);
  } catch (error) {
    return errorResponse(fromDbError(error));
  }
}
