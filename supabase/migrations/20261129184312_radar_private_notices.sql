-- Isolated from the legacy unauthenticated profile selector. No memberships or notices are seeded.
begin;

create table public.radar_notice_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  can_publish boolean not null default false
);

create table public.radar_notices (
  id uuid primary key default gen_random_uuid(),
  external_key text not null unique check (external_key ~ '^[a-z0-9][a-z0-9_-]{2,79}$'),
  kind text not null check (kind in ('aviso', 'lembrete')),
  category text not null check (category in ('Ambiental', 'SST', 'Operacional')),
  priority text not null check (priority in ('alta', 'normal')),
  title text not null check (length(btrim(title)) between 1 and 140),
  summary text not null check (length(btrim(summary)) between 1 and 1000),
  next_step text check (length(btrim(next_step)) between 1 and 400),
  due_on date,
  created_at timestamptz not null default now(),
  check (kind <> 'lembrete' or due_on is not null)
);
create index radar_notices_latest_idx on public.radar_notices (created_at desc, id);

create table public.radar_notice_reads (
  user_id uuid not null references public.radar_notice_members(user_id) on delete cascade,
  notice_id uuid not null references public.radar_notices(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, notice_id)
);
create index radar_notice_reads_notice_idx on public.radar_notice_reads (notice_id);

alter table public.radar_notice_members enable row level security;
alter table public.radar_notices enable row level security;
alter table public.radar_notice_reads enable row level security;

revoke all on public.radar_notice_members, public.radar_notices, public.radar_notice_reads from public, anon, authenticated;
grant select on public.radar_notice_members, public.radar_notices, public.radar_notice_reads to authenticated;
grant insert (external_key, kind, category, priority, title, summary, next_step, due_on),
      update (external_key, kind, category, priority, title, summary, next_step, due_on)
  on public.radar_notices to authenticated;
grant insert (user_id, notice_id), delete on public.radar_notice_reads to authenticated;

create policy radar_notice_members_self on public.radar_notice_members
  for select to authenticated using (user_id = (select auth.uid()));

create policy radar_notices_member_read on public.radar_notices
  for select to authenticated using (
    exists (select 1 from public.radar_notice_members where user_id = (select auth.uid()))
  );
create policy radar_notices_publisher_insert on public.radar_notices
  for insert to authenticated with check (
    exists (select 1 from public.radar_notice_members where user_id = (select auth.uid()) and can_publish)
  );
create policy radar_notices_publisher_update on public.radar_notices
  for update to authenticated using (
    exists (select 1 from public.radar_notice_members where user_id = (select auth.uid()) and can_publish)
  ) with check (
    exists (select 1 from public.radar_notice_members where user_id = (select auth.uid()) and can_publish)
  );

create policy radar_notice_reads_self on public.radar_notice_reads
  for select to authenticated using (user_id = (select auth.uid()));
create policy radar_notice_reads_self_insert on public.radar_notice_reads
  for insert to authenticated with check (
    user_id = (select auth.uid()) and
    exists (select 1 from public.radar_notice_members where user_id = (select auth.uid()))
  );
create policy radar_notice_reads_self_delete on public.radar_notice_reads
  for delete to authenticated using (user_id = (select auth.uid()));

comment on table public.radar_notice_members is 'Explicit allowlist for radar notice readers and publishers; never derived from the operational profile selector.';
comment on table public.radar_notices is 'Short, reviewed team notices only; never store source emails, attachments, secrets, or personal data.';

commit;
