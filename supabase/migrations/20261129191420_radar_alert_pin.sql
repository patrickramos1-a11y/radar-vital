-- Separate authentication boundary for internal notices; does not change legacy profiles or their permissions.
begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema radar_team_private;
revoke all on schema radar_team_private from public, anon, authenticated;

create table radar_team_private.pin_accounts (
  collaborator_id uuid primary key references public.collaborators(id) on delete cascade,
  enabled boolean not null default true,
  pin_hash text,
  enrollment_hash bytea,
  enrollment_expires_at timestamptz,
  failures smallint not null default 0,
  blocked_until timestamptz
);

create table radar_team_private.sessions (
  token_hash bytea primary key,
  collaborator_id uuid not null references radar_team_private.pin_accounts(collaborator_id) on delete cascade,
  expires_at timestamptz not null
);
create index radar_team_sessions_collaborator_idx on radar_team_private.sessions(collaborator_id);

create table radar_team_private.alerts (
  external_key text primary key,
  client_name text not null check (char_length(client_name) between 1 and 140),
  category text not null check (char_length(category) between 1 and 65),
  title text not null check (char_length(title) between 1 and 140),
  summary text not null check (char_length(summary) between 1 and 1200),
  next_step text not null check (char_length(next_step) between 1 and 500),
  state text not null check (char_length(state) between 1 and 70),
  date_on date,
  date_kind text check (char_length(date_kind) between 1 and 90),
  updated_at timestamptz not null default now()
);
alter table radar_team_private.pin_accounts enable row level security;
alter table radar_team_private.sessions enable row level security;
alter table radar_team_private.alerts enable row level security;
revoke all on all tables in schema radar_team_private from public, anon, authenticated;

-- Privileged onboarding/reset by a verified operator, never by the anonymous profile picker.
-- A reset immediately revokes old sessions. Share only the high-entropy one-use code privately.
create function radar_team_private.issue_enrollment(p_collaborator uuid) returns text
language plpgsql security invoker set search_path = '' as $$
declare v_code text;
begin
  if not exists (select 1 from public.collaborators where id=p_collaborator and is_active) then
    raise exception 'inactive_collaborator';
  end if;
  v_code := pg_catalog.encode(extensions.gen_random_bytes(24), 'hex');
  insert into radar_team_private.pin_accounts (collaborator_id,enrollment_hash,enrollment_expires_at)
    values (p_collaborator,pg_catalog.sha256(pg_catalog.convert_to(v_code,'UTF8')),now()+interval '48 hours')
  on conflict (collaborator_id) do update
    set enabled=true,pin_hash=null,enrollment_hash=excluded.enrollment_hash,
      enrollment_expires_at=excluded.enrollment_expires_at,failures=0,blocked_until=null;
  delete from radar_team_private.sessions where collaborator_id=p_collaborator;
  return v_code;
end $$;
revoke all on function radar_team_private.issue_enrollment(uuid) from public, anon, authenticated;

create function public.radar_team_pin_enter(p_collaborator uuid,p_pin text,p_code text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_account radar_team_private.pin_accounts%rowtype; v_ok boolean := false; v_token text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{6,8}$' or (p_code is not null and p_code !~ '^[0-9a-f]{48}$') then
    return jsonb_build_object('ok',false);
  end if;
  select a.* into v_account from radar_team_private.pin_accounts a
    where a.collaborator_id=p_collaborator and a.enabled
      and exists (select 1 from public.collaborators c where c.id=a.collaborator_id and c.is_active)
    for update;
  if not found or v_account.blocked_until > now() then return jsonb_build_object('ok',false); end if;
  if p_code is not null then
    if v_account.pin_hash is null and v_account.enrollment_expires_at > now()
      and v_account.enrollment_hash=pg_catalog.sha256(pg_catalog.convert_to(p_code,'UTF8'))
      and p_pin !~ '^([0-9])\1+$'
      and pg_catalog.strpos('01234567890123456789',p_pin)=0
      and pg_catalog.strpos('98765432109876543210',p_pin)=0 then
      update radar_team_private.pin_accounts set pin_hash=extensions.crypt(p_pin,extensions.gen_salt('bf',10)),
        enrollment_hash=null,enrollment_expires_at=null where collaborator_id=p_collaborator;
      v_ok := true;
    end if;
  elsif v_account.pin_hash is not null then
    v_ok := extensions.crypt(p_pin,v_account.pin_hash)=v_account.pin_hash;
  end if;
  if not v_ok then
    update radar_team_private.pin_accounts
      set failures=case when coalesce(v_account.blocked_until <= now(),false) then 1 else v_account.failures+1 end,
        blocked_until=case when v_account.blocked_until is null and v_account.failures>=4 then now()+interval '15 minutes' else null end
      where collaborator_id=p_collaborator;
    return jsonb_build_object('ok',false);
  end if;
  update radar_team_private.pin_accounts set failures=0,blocked_until=null where collaborator_id=p_collaborator;
  delete from radar_team_private.sessions where collaborator_id=p_collaborator and expires_at<=now();
  v_token := pg_catalog.encode(extensions.gen_random_bytes(32),'hex');
  insert into radar_team_private.sessions values
    (pg_catalog.sha256(pg_catalog.convert_to(v_token,'UTF8')),p_collaborator,now()+interval '8 hours');
  return jsonb_build_object('ok',true,'token',v_token);
end $$;

create function public.radar_team_alerts_read(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_rows jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok',false); end if;
  select c.name into v_name from radar_team_private.sessions s
    join radar_team_private.pin_accounts a on a.collaborator_id=s.collaborator_id and a.enabled
    join public.collaborators c on c.id=s.collaborator_id and c.is_active
    where s.token_hash=pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8')) and s.expires_at > now();
  if not found then return jsonb_build_object('ok',false); end if;
  select coalesce(jsonb_agg(to_jsonb(d) order by d.date_on nulls last,d.updated_at desc,d.external_key),'[]'::jsonb)
    into v_rows from (select * from radar_team_private.alerts
      order by date_on nulls last,updated_at desc,external_key limit 300) d;
  return jsonb_build_object('ok',true,'name',v_name,'alerts',v_rows);
end $$;

create function public.radar_team_pin_exit(p_token text) returns void
language sql security definer set search_path = '' as $$
  delete from radar_team_private.sessions where token_hash=pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8'))
    and p_token ~ '^[0-9a-f]{64}$'
$$;

revoke all on function public.radar_team_pin_enter(uuid,text,text),public.radar_team_alerts_read(text),public.radar_team_pin_exit(text)
  from public, anon, authenticated;
grant execute on function public.radar_team_pin_enter(uuid,text,text),public.radar_team_alerts_read(text),public.radar_team_pin_exit(text)
  to anon, authenticated;
commit;
