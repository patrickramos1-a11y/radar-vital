// Monta um Postgres local (PGlite) com as migrações do Supabase do Radar, na ordem em que
// entraram no banco real. Usado para gerar o retrato do esquema e para os testes de
// equivalência Postgres × D1. PGLITE_MODULE deve apontar para @electric-sql/pglite/dist/index.js.
// Base: ramos-financeiro-2026/cloudflare/tools/postgres-replay.mjs.
//
// O histórico do Radar tem três fontes (veja docs/cloudflare/PLANO-MIGRACAO-CLOUDFLARE.md):
// • supabase/migrations com nome de código (uuid): aplicadas pelo Lovable;
// • drizzle/migrations: aplicadas pelo Lovable a partir de 10/2026 (datas em meta/_journal.json);
// • supabase/migrations com nome legível: escritas no repositório. Várias têm uma cópia
//   aplicada pelo Lovable (acima); essas ficam de fora (SKIP) para não rodar duas vezes.
// O resultado é conferido contra src/integrations/supabase/types.ts (check-schema.mjs).
import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Migrações do repositório que não entraram no banco como estão.
export const SKIP = new Map([
  // SQL inválido (LATERAL citando a tabela de fora); a versão aplicada é 20260731025341.
  ['20260731012821_performance_aggregates.sql', 'SQL inválido; aplicada como 20260731025341'],
  // Cópias aplicadas pelo Lovable (mesmo conteúdo, ou ≥ 80% dos comandos iguais).
  ['20260730130000_universo_ramos.sql', 'aplicada como 20260731024831'],
  ['20260730140000_audits.sql', 'aplicada como 20260731024938'],
  ['20260731010205_challenges.sql', 'aplicada como 20260731025034'],
  ['20260731011448_star_treasury.sql', 'aplicada como 20260731025230'],
  ['20260825133000_task_priority_automation.sql', 'aplicada como 20260825202212'],
  ['20261018050305_client_workspace_upgrade.sql', 'aplicada como drizzle 0002'],
  ['20261020122446_task_replanning.sql', 'aplicada como drizzle 0003'],
  ['20261021180000_priority_deliverables_from_completion_date.sql', 'aplicada como drizzle 0004'],
  ['20261025004456_master_plan_document.sql', 'aplicada como drizzle 0005'],
  ['20261029123000_priority_task_tree_integrity.sql', 'aplicada como drizzle 0015'],
  ['20261029143000_task_links_universe_priorities_single_assignee.sql', 'aplicada como drizzle 0014'],
  ['20261101165458_reset_priority_aging_clock.sql', 'aplicada como drizzle 0016'],
  ['20261125180000_processos_v2.sql', 'aplicada como drizzle 0017'],
  ['20261126120000_acompanhamentos_recorrentes.sql', 'aplicada como drizzle 0018'],
  ['20261130210000_ramon_client_alerts.sql', 'aplicada como drizzle 0021'],
  ['20261130211000_ramon_alert_safety.sql', 'aplicada como drizzle 0022'],
  ['20261130212000_ramon_private_authorization.sql', 'aplicada como drizzle 0023'],
  // Todas as funções/tabelas estão nas cópias do Lovable, em versão diferente (ex.: retorno integer, não void).
  ['20260801140000_challenge_completion_modes.sql', 'aplicada dentro de 20260802001601'],
  ['20261025230000_consolidate_team_training_state.sql', 'aplicada dentro das drizzle 0008–0012'],
  ['20261025234500_enforce_responsibility_capability_readiness.sql', 'aplicada dentro da drizzle 0008'],
  ['20261026102000_responsibility_claim_selected_profile.sql', 'aplicada dentro da drizzle 0008'],
  // Versão aplicada: drizzle 0006 "compatible" (set_auth_enforced(p_enabled), não (enabled)).
  ['20260730120000_auth_foundation.sql', 'aplicada como drizzle 0006 (versão compatível)'],
  ['20260730121000_conditional_rls_cutover.sql', 'depende da auth_foundation que não entrou'],
  // Só cargas de dados do catálogo do Plano Mestre (sem CREATE/ALTER); os dados vêm pela exportação.
  ['20261027023000_responsabilidades_4_capabilities_and_competencies.sql', 'só dados'],
  ['20261027133000_master_plan_capability_assessment_matrix.sql', 'só dados'],
  ['20261027213000_responsabilidades_6_new_capabilities.sql', 'só dados'],
  // Nunca rodaram: as colunas não existem no banco real (conferido pela API em 06/12/2026).
  ['20260723150142_add_client_marker_reasons.sql', 'clients.priority_reason não existe no banco real'],
  ['20260825183000_ficha_visita_external_source.sql', 'tasks.source_visit_id não existe no banco real'],
]);
// Drizzle com número repetido, fora do _journal.json, mas aplicadas (as tabelas existem no
// banco real): entram logo depois da irmã de mesmo número.
const DRIZZLE_EXTRA = new Map([
  ['0012_master_plan_team_certifications', '0012_client_priority_tasks'],
  ['0013_master_plan_team_training_requests', '0013_master_plan_manual_catalog'],
]);

export async function openPglite() {
  const modulePath = process.env.PGLITE_MODULE;
  if (!modulePath) throw new Error('Defina PGLITE_MODULE com o caminho de @electric-sql/pglite/dist/index.js');
  const { PGlite } = await import(pathToFileURL(modulePath).href);
  const { pgcrypto } = await import(pathToFileURL(path.join(path.dirname(modulePath), 'contrib/pgcrypto.js')).href);
  return new PGlite({ extensions: { pgcrypto } });
}

// Lista única, em ordem de tempo: { when, file } (file relativo à raiz do projeto).
export async function migrationTimeline() {
  const list = [];
  for (const file of (await readdir(path.join(ROOT, 'supabase/migrations'))).filter((name) => name.endsWith('.sql'))) {
    if (SKIP.has(file)) continue;
    const stamp = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/.exec(file);
    list.push({ when: Date.UTC(stamp[1], stamp[2] - 1, stamp[3], stamp[4], stamp[5], stamp[6]), file: `supabase/migrations/${file}` });
  }
  const journal = JSON.parse(await readFile(path.join(ROOT, 'drizzle/migrations/meta/_journal.json'), 'utf8'));
  for (const entry of journal.entries) list.push({ when: entry.when, file: `drizzle/migrations/${entry.tag}.sql` });
  for (const [tag, sibling] of DRIZZLE_EXTRA) {
    const when = journal.entries.find((entry) => entry.tag === sibling).when + 1;
    list.push({ when, file: `drizzle/migrations/${tag}.sql` });
  }
  return list.sort((a, b) => a.when - b.when || a.file.localeCompare(b.file));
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
    create publication supabase_realtime;
  `);
  // Tabelas que o Lovable criou fora das migrações (veja o arquivo).
  await db.exec(await readFile(path.join(ROOT, 'cloudflare/schema/supabase-base.sql'), 'utf8'));
  const files = [];
  for (const { file } of await migrationTimeline()) {
    // Migração de dados que exige o cliente interno, como em produção (some no retrato: só esquema).
    if (file === 'drizzle/migrations/0017_processos_v2.sql') {
      await db.exec(`insert into public.clients(name, initials) values ('RAMOS ENGENHARIA', 'RE')`);
    }
    try {
      await db.exec(await readFile(path.join(ROOT, file), 'utf8'));
    } catch (error) {
      throw new Error(`Migração ${file} falhou: ${error.message}`);
    }
    files.push(file);
  }
  return files;
}
