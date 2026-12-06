// Reconstrói a estrutura EFETIVA do banco do Supabase a partir das migrações do
// repositório, num Postgres local (PGlite), e grava um retrato em JSON.
// Esse retrato é a fonte do gerador do D1 (generate-d1.mjs): assim o esquema da
// Cloudflare nasce do mesmo histórico de migrações, sem digitação manual.
//
// Uso: PGLITE_MODULE=<.../@electric-sql/pglite/dist/index.js> node cloudflare/tools/replay-postgres-schema.mjs
// Base: ramos-financeiro-2026/cloudflare/tools/replay-postgres-schema.mjs.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { openPglite, replayMigrations, ROOT } from './postgres-replay.mjs';

const db = await openPglite();
const files = await replayMigrations(db);

const q = async (sql) => (await db.query(sql)).rows;
// radar_team_private: PINs, sessões e autorizações do Ramon (vira radar_team_private_<tabela> no D1).
const SCHEMAS = "('public','radar_team_private')";
const snapshot = {
  generated_from: `${files.length} migrações (${files.at(-1)})`,
  columns: await q(`
    select c.table_schema, c.table_name, c.column_name, c.udt_name, c.is_nullable, c.column_default, c.ordinal_position
    from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
    where c.table_schema in ${SCHEMAS} and t.table_type = 'BASE TABLE' order by 1, 2, c.ordinal_position`),
  constraints: await q(`
    select n.nspname as table_schema, cl.relname as table_name, co.conname, co.contype, pg_get_constraintdef(co.oid) as def
    from pg_constraint co join pg_class cl on cl.oid = co.conrelid join pg_namespace n on n.oid = cl.relnamespace
    where n.nspname in ${SCHEMAS} order by 1, 2, 3`),
  indexes: await q(`select schemaname as table_schema, tablename as table_name, indexname, indexdef from pg_indexes where schemaname in ${SCHEMAS} order by 1, 2, 3`),
  enums: await q(`
    select t.typname, array_to_json(array_agg(e.enumlabel order by e.enumsortorder)) as labels
    from pg_type t join pg_enum e on e.enumtypid = t.oid where t.typnamespace = 'public'::regnamespace group by 1 order by 1`),
  triggers: await q(`
    select c.relname as table_name, t.tgname, pg_get_triggerdef(t.oid) as def
    from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal order by 1, 2`),
  policies: await q(`select tablename as table_name, policyname, cmd, roles::text as roles, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2`),
  rls: await q(`select relname as table_name, relrowsecurity as enabled from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`),
  // Privilégios explícitos (revoke/grant). Sem revogação, o Supabase concede tudo por padrão.
  privileges: await q(`
    select c.relname as table_name, coalesce(c.relacl::text, '') as acl
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1`),
  functions: await q(`
    select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer,
      coalesce(p.proacl::text, '') as acl
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' order by 1, 2`),
  // Visões (o supabase-js lê como tabela; no D1 viram VIEW ou consulta no Worker, onda 3).
  views: await q(`select table_name, view_definition from information_schema.views where table_schema = 'public' order by 1`),
  view_columns: await q(`
    select c.table_name, c.column_name, c.udt_name, c.ordinal_position
    from information_schema.columns c join information_schema.views v using (table_schema, table_name)
    where c.table_schema = 'public' order by 1, c.ordinal_position`),
};
await writeFile(path.join(ROOT, 'cloudflare/schema/postgres-schema.json'), `${JSON.stringify(snapshot, null, 1)}\n`);
const tables = new Set(snapshot.columns.map((column) => `${column.table_schema}.${column.table_name}`));
console.log(`Retrato salvo: ${files.length} migrações, ${tables.size} tabelas, ${snapshot.triggers.length} gatilhos, ${snapshot.policies.length} políticas.`);
await db.close();
