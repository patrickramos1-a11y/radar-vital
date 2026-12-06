// Monta um Postgres local (PGlite) com TODAS as migrações do Supabase do repositório.
// Usado para gerar o retrato do esquema e para os testes de equivalência Postgres × D1.
// PGLITE_MODULE deve apontar para @electric-sql/pglite/dist/index.js (versão >= 0.5).
// Base: ramos-financeiro-2026/cloudflare/tools/postgres-replay.mjs.
import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// No Radar o Lovable gravou parte do SQL aplicado em drizzle/migrations (veja AGENTS.md e o plano).
// shortcut: lê supabase/ e depois drizzle/; a ordem real entre as duas pastas é conferida na onda 2.
const MIGRATION_DIRS = ['supabase/migrations', 'drizzle/migrations'];

export async function openPglite() {
  const modulePath = process.env.PGLITE_MODULE;
  if (!modulePath) throw new Error('Defina PGLITE_MODULE com o caminho de @electric-sql/pglite/dist/index.js');
  const { PGlite } = await import(pathToFileURL(modulePath).href);
  const { pgcrypto } = await import(pathToFileURL(path.join(path.dirname(modulePath), 'contrib/pgcrypto.js')).href);
  return new PGlite({ extensions: { pgcrypto } });
}

export async function replayMigrations(db) {
  // O mínimo do Supabase de que as migrações dependem.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema extensions; create schema storage;
    create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb,
      raw_app_meta_data jsonb default '{}'::jsonb, created_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now());
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb, created_at timestamptz default now());
    create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
  `);
  const files = [];
  for (const folder of MIGRATION_DIRS) {
    const dir = path.join(ROOT, folder);
    for (const file of (await readdir(dir)).filter((name) => name.endsWith('.sql')).sort()) {
      const sql = await readFile(path.join(dir, file), 'utf8');
      try {
        await db.exec(sql);
      } catch (error) {
        throw new Error(`Migração ${folder}/${file} falhou: ${error.message}`);
      }
      files.push(`${folder}/${file}`);
    }
  }
  return files;
}
