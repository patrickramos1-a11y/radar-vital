-- Tabelas que existem no Supabase do Radar mas nunca foram criadas por uma migração do
-- repositório (o Lovable criou por fora, antes de 14/01/2026). Colunas tiradas de
-- src/integrations/supabase/types.ts (gerado do banco real). Aplicado antes das migrações
-- por cloudflare/tools/postgres-replay.mjs.

-- old_value/new_value chegam em 20260115220254.
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_name text not null,
  action_type text not null,
  entity_type text not null,
  entity_id text,
  entity_name text,
  client_name text,
  description text not null,
  created_at timestamptz not null default now()
);
alter table public.activity_logs enable row level security;

create table public.app_users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  display_name text not null,
  created_at timestamptz not null default now()
);
alter table public.app_users enable row level security;

-- Temporária: criada por fora e apagada em 20260318123507. Só as colunas que as migrações citam.
create table public.apt_demands (id uuid primary key default gen_random_uuid());
