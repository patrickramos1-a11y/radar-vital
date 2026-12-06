// Gera, a partir do retrato do Postgres (postgres-schema.json):
//   • cloudflare/migrations/0001_schema.sql — tabelas, chaves, restrições e índices no D1 (SQLite);
//   • cloudflare/worker/schema.generated.js — manifesto usado pela API (tipos, chaves, relações).
// Regras de tradução:
//   uuid/text/enum/date/timestamptz/jsonb → TEXT  (enums ganham CHECK com a lista de valores)
//   int4 → INTEGER · numeric → REAL · bool → INTEGER 0/1
//   auth.users → auth_users · radar_team_private.X → radar_team_private_X
// Gatilhos e regras de negócio NÃO vêm daqui: ficam em 0004_triggers.sql e no Worker.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const snapshot = JSON.parse(await readFile(path.join(root, 'cloudflare/schema/postgres-schema.json'), 'utf8'));

export const UUID_SQL =
  "(lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))))";
export const NOW_SQL = "(strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')";

const enums = Object.fromEntries(snapshot.enums.map((item) => [item.typname, item.labels]));
const tableName = (schema, name) => (schema === 'public' ? name : `${schema}_${name}`);
const q = (name) => `"${name}"`;

function kindOf(udt) {
  if (udt === 'uuid') return 'uuid';
  if (udt === 'text' || udt === 'varchar') return 'text';
  if (udt === 'int4' || udt === 'int8' || udt === 'int2') return 'int';
  if (udt === 'numeric' || udt === 'float8') return 'num';
  if (udt === 'bool') return 'bool';
  if (udt === 'date') return 'date';
  if (udt === 'timestamptz' || udt === 'timestamp') return 'ts';
  if (udt === 'jsonb' || udt === 'json') return 'json';
  // Listas do Postgres (text[], int[]) viram JSON no D1: o supabase-js recebe o mesmo array.
  if (udt.startsWith('_')) return 'json';
  if (udt === 'bytea') return 'text';
  if (enums[udt]) return `enum:${udt}`;
  throw new Error(`Tipo sem tradução: ${udt}`);
}
const sqliteType = (kind) => (kind === 'int' || kind === 'bool' ? 'INTEGER' : kind === 'num' ? 'REAL' : 'TEXT');

// Valor padrão: devolve [sql, tag do manifesto].
function translateDefault(raw, kind) {
  if (raw == null) return [null, null];
  if (raw === 'gen_random_uuid()') return [UUID_SQL, 'uuid'];
  if (raw === 'now()') return [NOW_SQL, 'now'];
  if (raw === 'CURRENT_DATE') return ["(date('now'))", 'today'];
  if (raw === 'current_company_id()') return [null, 'company'];
  if (raw === 'true' || raw === 'false') return [raw === 'true' ? '1' : '0', null];
  if (/^-?\d+(\.\d+)?$/.test(raw)) return [raw, null];
  if (raw === "'{}'::text[]") return ["'[]'", null];
  const literal = /^'((?:[^']|'')*)'::[a-z_]+$/.exec(raw);
  if (literal) return [`'${literal[1]}'`, null];
  throw new Error(`Padrão sem tradução: ${raw} (${kind})`);
}

// Expressões de CHECK/WHERE do Postgres → SQLite. Devolve null quando não há tradução segura
// (ex.: expressão regular): a regra fica em schema/untranslated.json para o Worker conferir.
const untranslated = [];
function tryTranslate(expr, where) {
  try {
    return translateExpr(expr);
  } catch {
    untranslated.push({ where, expr });
    return null;
  }
}
function translateExpr(expr) {
  let out = expr
    // (col = ANY (ARRAY[…])) e (col <> ALL (ARRAY[…])), também na forma ((ARRAY[…])::text[]).
    .replace(/\((\w+) (= ANY|<> ALL) \((?:\(ARRAY\[([^\]]*)\]\)::\w+\[\]|ARRAY\[([^\]]*)\])\)\)/g,
      (_, column, op, castList, list) => `(${column} ${op === '= ANY' ? 'IN' : 'NOT IN'} (${castList ?? list}))`)
    // JSON: jsonb_typeof → json_type, ->> → json_extract, octet_length(x::text) → bytes do texto.
    .replace(/\bjsonb_typeof\(/g, 'json_type(')
    // ->> do Postgres devolve texto; json_extract devolve número em {"version":1}, e 1 = '1' é falso no SQLite.
    .replace(/\((\w+) ->> '(\w+)'::text\)/g, (_, column, key) => `CAST(json_extract(${column}, '$.${key}') AS TEXT)`)
    .replace(/\boctet_length\(\((\w+)\)::text\)/g, (_, column) => `length(CAST(${column} AS BLOB))`)
    // Texto e listas (listas são JSON no D1; o índice do Postgres começa em 1, o do JSON em 0).
    .replace(/\bTRIM\(BOTH FROM /g, 'trim(')
    .replace(/\bchar_length\(/g, 'length(')
    .replace(/\bcardinality\((\w+)\)/g, (_, column) => `json_array_length(${column})`)
    .replace(/\barray_length\((\w+), 1\)/g, (_, column) => `json_array_length(${column})`)
    .replace(/\b(\w+)\[(\d+)\]/g, (_, column, n) => `json_extract(${column}, '$[${n - 1}]')`)
    .replace(/::(text|numeric|integer|date|uuid|[a-z_]+)\b/g, '')
    .replace(/\bbtrim\(/g, 'trim(')
    .replace(/\bpublic\./g, '');
  if (/::|ANY|ARRAY|~|jsonb/.test(out)) throw new Error(`Expressão sem tradução: ${expr}`);
  return out;
}

const columnsByTable = new Map();
for (const column of snapshot.columns) {
  const key = tableName(column.table_schema, column.table_name);
  if (!columnsByTable.has(key)) columnsByTable.set(key, []);
  columnsByTable.get(key).push(column);
}

const manifest = {};
const ddl = [];
const constraintNames = new Set(snapshot.constraints.map((item) => item.conname));
for (const [table, columns] of columnsByTable) {
  const constraints = snapshot.constraints.filter((item) => tableName(item.table_schema, item.table_name) === table);
  const lines = [];
  const meta = { columns: {}, pk: [], fks: [], uniques: [], defaults: {}, literals: {}, notNull: [] };
  for (const column of columns) {
    const kind = kindOf(column.udt_name);
    const [defaultSql, tag] = translateDefault(column.column_default, kind);
    meta.columns[column.column_name] = kind;
    if (tag) meta.defaults[column.column_name] = tag;
    // Padrões literais (números, textos, booleanos): o Worker precisa deles para calcular efeitos antes de gravar.
    else if (defaultSql != null) meta.literals[column.column_name] = kind === 'bool' ? defaultSql === '1' : /^'/.test(defaultSql) ? defaultSql.slice(1, -1).replaceAll("''", "'") : Number(defaultSql);
    if (column.is_nullable === 'NO') meta.notNull.push(column.column_name);
    let line = `  ${q(column.column_name)} ${sqliteType(kind)}`;
    if (column.is_nullable === 'NO') line += ' NOT NULL';
    if (defaultSql) line += ` DEFAULT ${defaultSql}`;
    if (kind.startsWith('enum:')) {
      const labels = enums[kind.slice(5)].map((label) => `'${label}'`).join(', ');
      line += ` CHECK (${q(column.column_name)} IN (${labels}))`;
    }
    if (kind === 'bool') line += ` CHECK (${q(column.column_name)} IN (0, 1))`;
    lines.push(line);
  }
  for (const item of constraints) {
    const cols = (text) => text.split(',').map((name) => name.trim());
    if (item.contype === 'p') {
      meta.pk = cols(/PRIMARY KEY \(([^)]*)\)/.exec(item.def)[1]);
      lines.push(`  PRIMARY KEY (${meta.pk.map(q).join(', ')})`);
    } else if (item.contype === 'u') {
      const unique = cols(/UNIQUE \(([^)]*)\)/.exec(item.def)[1]);
      meta.uniques.push(unique);
      lines.push(`  UNIQUE (${unique.map(q).join(', ')})`);
    } else if (item.contype === 'f') {
      const match = /FOREIGN KEY \(([^)]*)\) REFERENCES ([\w.]+)\(([^)]*)\)(.*)$/.exec(item.def);
      const [refSchema, refName] = match[2].includes('.') ? match[2].split('.') : ['public', match[2]];
      const refTable = refSchema === 'auth' ? 'auth_users' : tableName(refSchema, refName);
      const fk = { name: item.conname, columns: cols(match[1]), refTable, refColumns: cols(match[3]) };
      meta.fks.push(fk);
      const action = match[4].trim();
      lines.push(`  FOREIGN KEY (${fk.columns.map(q).join(', ')}) REFERENCES ${q(refTable)} (${fk.refColumns.map(q).join(', ')})${action ? ` ${action}` : ''}`);
    } else if (item.contype === 'c') {
      const check = tryTranslate(/^CHECK (.*)$/.exec(item.def)[1], `${table}.${item.conname}`);
      if (check) lines.push(`  CHECK ${check}`);
    }
  }
  ddl.push(`CREATE TABLE ${q(table)} (\n${lines.join(',\n')}\n);`);
  manifest[table] = meta;
}

// Índices: os que não nascem de restrições (essas o SQLite cria sozinho).
const indexSql = [];
for (const index of snapshot.indexes) {
  if (constraintNames.has(index.indexname)) continue;
  const match = /^CREATE (UNIQUE )?INDEX (\w+) ON (\w+)\.(\w+) USING btree \((.*?)\)( WHERE \((.*)\))?$/.exec(index.indexdef);
  if (!match) throw new Error(`Índice sem tradução: ${index.indexdef}`);
  const table = tableName(match[3], match[4]);
  const where = match[7] ? ` WHERE ${translateExpr(match[7])}` : '';
  indexSql.push(`CREATE ${match[1] || ''}INDEX ${q(match[2])} ON ${q(table)} (${translateExpr(match[5])})${where};`);
  if (match[1] && !match[7] && /^[\w, ]+$/.test(match[5])) manifest[table].uniques.push(match[5].split(',').map((name) => name.trim()));
}

// Tabelas próprias da Cloudflare: usuários e sessões (antes no Supabase Auth).
const authSql = `
CREATE TABLE "auth_users" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "password_hash" TEXT,
  "raw_user_meta_data" TEXT NOT NULL DEFAULT '{}',
  "raw_app_meta_data" TEXT NOT NULL DEFAULT '{}',
  "created_at" TEXT NOT NULL DEFAULT ${NOW_SQL},
  "updated_at" TEXT NOT NULL DEFAULT ${NOW_SQL},
  "last_sign_in_at" TEXT
);
CREATE UNIQUE INDEX "auth_users_email" ON "auth_users" (lower("email"));
CREATE TABLE "auth_refresh_tokens" (
  "token_hash" TEXT NOT NULL PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "auth_users" ("id") ON DELETE CASCADE,
  "session_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT ${NOW_SQL},
  "expires_at" TEXT NOT NULL,
  "revoked_at" TEXT
);
CREATE INDEX "auth_refresh_tokens_session" ON "auth_refresh_tokens" ("session_id");
CREATE TABLE "auth_login_attempts" (
  "key" TEXT NOT NULL,
  "attempted_at" TEXT NOT NULL DEFAULT ${NOW_SQL},
  "success" INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "auth_login_attempts_key" ON "auth_login_attempts" ("key", "attempted_at");
CREATE TABLE "_sync_flags" ("flag" TEXT NOT NULL PRIMARY KEY);
-- Conferências dentro de um lote atômico: inserir aqui uma linha com ok = 0 desfaz o lote inteiro.
CREATE TABLE "_assert" ("ok" INTEGER NOT NULL);
CREATE TRIGGER "_assert_check" BEFORE INSERT ON "_assert" WHEN NEW.ok IS NOT 1
BEGIN
  SELECT RAISE(ABORT, 'APP:ASSERT:conferencia do lote falhou');
END;
`;

// Ordem de criação: pais antes dos filhos (com ciclos, a ordem não importa no SQLite).
const header = `-- Gerado por cloudflare/tools/generate-d1.mjs a partir de ${snapshot.generated_from}.
-- NÃO editar à mão: altere as migrações do Postgres ou o gerador e gere de novo.
`;
await writeFile(path.join(root, 'cloudflare/migrations/0001_schema.sql'), `${header}${authSql}\n${ddl.join('\n\n')}\n\n${indexSql.join('\n')}\n`);

// Visões (onda 3): o supabase-js as lê como tabela; o SQL do SQLite está escrito à mão em
// migrations/0002_views.sql (o do Postgres usa FILTER/LATERAL/unnest). Só leitura.
for (const view of snapshot.views) {
  const columns = snapshot.view_columns.filter((column) => column.table_name === view.table_name);
  manifest[view.table_name] = {
    view: true, columns: Object.fromEntries(columns.map((column) => [column.column_name, kindOf(column.udt_name)])),
    pk: [], fks: [], uniques: [], defaults: {}, literals: {}, notNull: [],
  };
}

// Gatilhos do Radar: cloudflare/schema/triggers.template.sql (onda 5), expandido para 0004_triggers.sql.
try {
  const template = await readFile(path.join(root, 'cloudflare/schema/triggers.template.sql'), 'utf8');
  const triggers = template.replaceAll('{{now}}', NOW_SQL);
  if (/\{\{/.test(triggers)) throw new Error('Marcador sem expansão no modelo de gatilhos');
  await writeFile(path.join(root, 'cloudflare/migrations/0004_triggers.sql'),
    `-- Gerado por cloudflare/tools/generate-d1.mjs a partir de cloudflare/schema/triggers.template.sql — não editar à mão.
${triggers}`);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const access = buildAccess();
for (const [table, rule] of Object.entries(access)) manifest[table].access = rule;
for (const view of snapshot.views) manifest[view.table_name].access = { GET: { using: 'true', check: null }, POST: false, PATCH: false, DELETE: false };
// Tabelas cujo updated_at era renovado por gatilho (NEW.updated_at = now()) a cada UPDATE.
const TOUCH = /EXECUTE FUNCTION (update_updated_at_column|update_clients_updated_at|update_collaborators_updated_at|touch_challenge_updated_at|touch_audit_updated_at|sync_task_operational_status|archive_master_plan_document)\(\)/;
for (const trigger of snapshot.triggers) {
  if (/BEFORE (INSERT OR )?UPDATE/.test(trigger.def) && TOUCH.test(trigger.def) && manifest[trigger.table_name]) manifest[trigger.table_name].touch = true;
}
await writeFile(
  path.join(root, 'cloudflare/worker/schema.generated.js'),
  `// Gerado por cloudflare/tools/generate-d1.mjs — não editar à mão.\nexport const ENUMS = ${JSON.stringify(enums)};\nexport const TABLES = ${JSON.stringify(manifest, null, 1)};\n`,
);
await writeFile(path.join(root, 'cloudflare/schema/untranslated.json'), `${JSON.stringify(untranslated, null, 1)}
`);
console.log(`D1: ${Object.keys(manifest).length} tabelas, ${indexSql.length} índices, ${untranslated.length} regras para o Worker (schema/untranslated.json).`);

// Regra de acesso de cada tabela para o app (chave pública = papel anon), a partir dos
// privilégios e das políticas RLS do Postgres. Resultado por método (GET/POST/PATCH/DELETE):
//   false                      → sem privilégio (o PostgREST responde 401 "permission denied")
//   { using, check }           → using: filtro das linhas visíveis/alteráveis ('true', SQL ou
//                                null = nenhuma política: nenhuma linha); check: o que pode ser
//                                gravado ('true', SQL ou null = nenhuma política: recusa).
// Políticas que dependem do login do Supabase (auth.uid(), is_admin()…) nunca valem para anon.
function buildAccess() {
  const METHOD_BY_CMD = { SELECT: ['GET'], INSERT: ['POST'], UPDATE: ['PATCH'], DELETE: ['DELETE'], ALL: ['GET', 'POST', 'PATCH', 'DELETE'] };
  const LETTER = { GET: 'r', POST: 'a', PATCH: 'w', DELETE: 'd' };
  const needsLogin = (expr) => /auth\.|is_admin\(|current_collaborator_id\(|has_role\(/.test(expr);
  const result = {};
  for (const table of Object.keys(manifest)) {
    if (table.startsWith('radar_team_private_') || table.startsWith('auth_') || table.startsWith('_')) {
      result[table] = { GET: false, POST: false, PATCH: false, DELETE: false };
      continue;
    }
    const acl = snapshot.privileges.find((item) => item.table_name === table)?.acl || '';
    // Sem ACL explícita o Supabase concede tudo a anon e authenticated.
    const grant = acl ? (/(?:^|[{,])anon=(\w*)/.exec(acl)?.[1] ?? '') : 'arwd';
    const policies = snapshot.policies.filter((policy) => policy.table_name === table
      && /\b(anon|public)\b/.test(policy.roles));
    const rules = {};
    for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
      if (!grant.includes(LETTER[method])) {
        rules[method] = false;
        continue;
      }
      const mine = policies.filter((policy) => METHOD_BY_CMD[policy.cmd].includes(method));
      const combine = (exprs) => {
        const usable = exprs.filter((expr) => expr != null && !needsLogin(expr));
        if (!usable.length) return null;
        if (usable.some((expr) => expr.trim() === 'true')) return 'true';
        return usable.map((expr) => `(${translateExpr(expr)})`).join(' OR ');
      };
      rules[method] = {
        using: method === 'POST' ? null : combine(mine.map((policy) => policy.qual)),
        // Em UPDATE sem WITH CHECK, o Postgres usa a própria USING.
        check: method === 'GET' || method === 'DELETE' ? null
          : combine(mine.map((policy) => policy.with_check ?? (method === 'PATCH' ? policy.qual : null))),
      };
    }
    result[table] = rules;
  }
  return result;
}
