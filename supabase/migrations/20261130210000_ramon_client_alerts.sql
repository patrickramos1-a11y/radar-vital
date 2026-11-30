-- Private integration for Ramon (ChatGPT): publishes internal client alerts only through narrow RPCs.
-- RPCs prefixed ramon_ are callable only by service_role (the ramon-alerts edge function, which checks its own revocable token).
create schema if not exists radar_team_private;
revoke all on schema radar_team_private from public, anon, authenticated;

create table if not exists radar_team_private.integrations (
  id text primary key,
  label text not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
insert into radar_team_private.integrations (id,label) values ('ramon','Ramon (ChatGPT)') on conflict (id) do nothing;

create table if not exists radar_team_private.client_alerts (
  id uuid primary key default gen_random_uuid(),
  integration_id text not null references radar_team_private.integrations(id),
  event_key text not null,
  client_id uuid references public.clients(id) on delete set null,
  client_name_reported text not null check (char_length(client_name_reported) between 1 and 140),
  unit text not null check (char_length(unit) between 1 and 140),
  process_ref text not null check (char_length(process_ref) between 1 and 120),
  alert_type text not null check (alert_type in ('notificacao','vistoria','protocolo','emissao')),
  event_kind text not null check (char_length(event_kind) between 1 and 60),
  summary text not null check (char_length(summary) between 1 and 1200),
  original_date date not null,
  status text not null check (char_length(status) between 1 and 70),
  proven_deadline date,
  deadline_evidence text check (char_length(deadline_evidence) <= 300),
  next_step text not null check (char_length(next_step) between 1 and 500),
  source_ref text check (char_length(source_ref) <= 200),
  review_state text not null check (review_state in ('published','in_review','discarded')),
  review_reason text,
  is_historical boolean not null default false,
  notify boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (integration_id, event_key)
);
create index if not exists client_alerts_client_idx on radar_team_private.client_alerts (client_id, original_date desc);
create index if not exists client_alerts_process_idx on radar_team_private.client_alerts (integration_id, process_ref);
alter table radar_team_private.integrations enable row level security;
alter table radar_team_private.client_alerts enable row level security;
revoke all on radar_team_private.integrations, radar_team_private.client_alerts from public, anon, authenticated;

create or replace function radar_team_private.norm(p text) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.btrim(pg_catalog.regexp_replace(pg_catalog.lower(pg_catalog.translate(coalesce(p,''),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
    'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g'))
$$;

-- Lookup: only active clients, only id, name and units.
create or replace function public.ramon_lookup_clients(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := radar_team_private.norm(p_query);
begin
  if char_length(v_q) < 2 or char_length(v_q) > 140 then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('client_id',c.id,'name',c.name,'units',coalesce(c.municipios,'{}')) order by c.name)
    from (select * from public.clients c where c.is_active
      and radar_team_private.norm(c.name) like '%'||v_q||'%' order by c.name limit 10) c),'[]'::jsonb);
end $$;

create or replace function public.ramon_upsert_alert(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_client public.clients%rowtype;
  v_client_id uuid := null;
  v_name text := pg_catalog.btrim(coalesce(p->>'client_name',''));
  v_unit text := pg_catalog.btrim(coalesce(p->>'unit',''));
  v_type text := p->>'alert_type';
  v_kind text := radar_team_private.norm(p->>'event_kind');
  v_process text := pg_catalog.btrim(coalesce(p->>'process_ref',''));
  v_date date; v_deadline date;
  v_review text := 'published'; v_reason text := null;
  v_key text; v_existing radar_team_private.client_alerts%rowtype; v_found boolean;
  v_hist boolean := coalesce((p->>'historical')::boolean,false);
  v_id uuid; v_visible text;
begin
  if not exists (select 1 from radar_team_private.integrations where id='ramon' and enabled) then
    return jsonb_build_object('ok',false,'error','integration_disabled');
  end if;
  begin
    v_date := (p->>'original_date')::date;
    v_deadline := nullif(p->>'proven_deadline','')::date;
  exception when others then return jsonb_build_object('ok',false,'error','invalid_date'); end;
  if v_name='' or v_unit='' or v_process='' or v_kind='' or v_date is null
    or coalesce(p->>'summary','')='' or coalesce(p->>'status','')='' or coalesce(p->>'next_step','')='' then
    return jsonb_build_object('ok',false,'error','missing_fields');
  end if;
  if v_type is null or v_type not in ('notificacao','vistoria','protocolo','emissao') then
    return jsonb_build_object('ok',false,'error','invalid_alert_type');
  end if;
  if v_deadline is not null and coalesce(pg_catalog.btrim(p->>'deadline_evidence'),'')='' then
    return jsonb_build_object('ok',false,'error','deadline_needs_evidence');
  end if;
  -- Nothing shown on the panel may carry links, e-mail addresses or long digit runs (CPF, phone).
  v_visible := concat_ws(' ', v_unit, v_process, v_kind, p->>'summary', p->>'status', p->>'next_step', p->>'deadline_evidence');
  if v_visible ~* '(https?://|www\.|mail\.google|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\(?\d{2}\)?\s?9?\d{4}-?\d{4})' then
    return jsonb_build_object('ok',false,'error','private_data_not_allowed');
  end if;

  if nullif(p->>'client_id','') is not null then
    begin v_client_id := (p->>'client_id')::uuid;
    exception when others then return jsonb_build_object('ok',false,'error','client_not_found'); end;
    select * into v_client from public.clients where id=v_client_id;
    if not found then return jsonb_build_object('ok',false,'error','client_not_found'); end if;
    if not v_client.is_active then return jsonb_build_object('ok',false,'error','client_inactive'); end if;
    if radar_team_private.norm(v_client.name) <> radar_team_private.norm(v_name) then
      return jsonb_build_object('ok',false,'error','client_mismatch','expected_name',v_client.name);
    end if;
    if not exists (select 1 from unnest(coalesce(v_client.municipios,'{}')) m
      where radar_team_private.norm(m)=radar_team_private.norm(v_unit)
         or radar_team_private.norm(split_part(m,' - ',1))=radar_team_private.norm(v_unit)) then
      v_review := 'in_review'; v_reason := 'unit_not_confirmed';
    end if;
  else
    if exists (select 1 from public.clients where not is_active and radar_team_private.norm(name)=radar_team_private.norm(v_name)) then
      return jsonb_build_object('ok',false,'error','client_inactive');
    end if;
    v_review := 'in_review'; v_reason := 'client_not_confirmed';
  end if;

  v_key := concat_ws('|', coalesce(v_client_id::text,'?'||radar_team_private.norm(v_name)),
    radar_team_private.norm(v_process), v_type, v_kind, v_date::text);

  -- An older event than one already stored for the same process is history: no notification.
  if exists (select 1 from radar_team_private.client_alerts a where a.integration_id='ramon'
      and a.event_key <> v_key and radar_team_private.norm(a.process_ref)=radar_team_private.norm(v_process)
      and a.client_id is not distinct from v_client_id
      and (v_client_id is not null or radar_team_private.norm(a.client_name_reported)=radar_team_private.norm(v_name))
      and a.original_date > v_date) then
    v_hist := true;
  end if;

  select * into v_existing from radar_team_private.client_alerts where integration_id='ramon' and event_key=v_key for update;
  v_found := found;
  if v_found then
    update radar_team_private.client_alerts set
      unit=v_unit, summary=p->>'summary', status=p->>'status', proven_deadline=v_deadline,
      deadline_evidence=nullif(p->>'deadline_evidence',''), next_step=p->>'next_step',
      source_ref=coalesce(nullif(p->>'source_ref',''),source_ref),
      review_state=case when review_state='discarded' then review_state else v_review end,
      review_reason=v_reason, is_historical=is_historical or v_hist, updated_at=now()
    where id=v_existing.id returning id into v_id;
  else
    insert into radar_team_private.client_alerts (integration_id,event_key,client_id,client_name_reported,unit,process_ref,
      alert_type,event_kind,summary,original_date,status,proven_deadline,deadline_evidence,next_step,source_ref,
      review_state,review_reason,is_historical,notify)
    values ('ramon',v_key,v_client_id,coalesce(v_client.name,v_name),v_unit,v_process,v_type,v_kind,p->>'summary',v_date,
      p->>'status',v_deadline,nullif(p->>'deadline_evidence',''),p->>'next_step',nullif(p->>'source_ref',''),
      v_review,v_reason,v_hist,(v_review='published' and not v_hist))
    returning id into v_id;
    if not v_hist then
      update radar_team_private.client_alerts a set is_historical=true, notify=false
        where a.integration_id='ramon' and a.id<>v_id and a.client_id is not distinct from v_client_id
          and radar_team_private.norm(a.process_ref)=radar_team_private.norm(v_process) and a.original_date < v_date;
    end if;
  end if;
  update radar_team_private.integrations set last_used_at=now() where id='ramon';
  return jsonb_build_object('ok',true,'id',v_id,'created',not v_found,'review_state',
    (select review_state from radar_team_private.client_alerts where id=v_id),'review_reason',v_reason,
    'historical',(select is_historical from radar_team_private.client_alerts where id=v_id));
end $$;

-- Panel read: admins see everything (incl. review queue); others only published alerts of their assigned clients.
create or replace function public.radar_team_client_alerts_read(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid; v_admin boolean;
begin
  v_id := radar_team_private.session_collaborator(p_token);
  if v_id is null then return jsonb_build_object('ok',false); end if;
  select role='admin' into v_admin from public.collaborators where id=v_id;
  return jsonb_build_object('ok',true,'is_admin',coalesce(v_admin,false),'alerts',coalesce((
    select jsonb_agg(jsonb_build_object('id',a.id,'client_id',a.client_id,'client_name',a.client_name_reported,'unit',a.unit,
      'alert_type',a.alert_type,'event_kind',a.event_kind,'summary',a.summary,'original_date',a.original_date,'status',a.status,
      'proven_deadline',a.proven_deadline,'deadline_evidence',a.deadline_evidence,'next_step',a.next_step,
      'review_state',a.review_state,'review_reason',a.review_reason,'is_historical',a.is_historical,'notify',a.notify,
      'updated_at',a.updated_at) order by a.is_historical, a.original_date desc, a.updated_at desc)
    from (select * from radar_team_private.client_alerts a
      where a.review_state <> 'discarded'
        and (coalesce(v_admin,false) or (a.review_state='published' and a.client_id in
          (select x.client_id from public.client_collaborator_assignments x where x.collaborator_id=v_id)))
      order by a.is_historical, a.original_date desc limit 400) a),'[]'::jsonb));
end $$;

create or replace function public.radar_team_client_alert_review(p_token text, p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_row radar_team_private.client_alerts%rowtype;
begin
  v_id := radar_team_private.session_collaborator(p_token);
  if v_id is null or not exists (select 1 from public.collaborators where id=v_id and role='admin') then
    return jsonb_build_object('ok',false,'error','forbidden');
  end if;
  select * into v_row from radar_team_private.client_alerts where id=p_id for update;
  if not found then return jsonb_build_object('ok',false,'error','not_found'); end if;
  if p_action='discard' then
    update radar_team_private.client_alerts set review_state='discarded', notify=false, updated_at=now() where id=p_id;
  elsif p_action='publish' then
    if v_row.client_id is null or not exists (select 1 from public.clients where id=v_row.client_id and is_active) then
      return jsonb_build_object('ok',false,'error','client_not_confirmed');
    end if;
    update radar_team_private.client_alerts set review_state='published', review_reason=null, updated_at=now() where id=p_id;
  else return jsonb_build_object('ok',false,'error','invalid_action'); end if;
  return jsonb_build_object('ok',true);
end $$;

revoke all on function public.ramon_lookup_clients(text), public.ramon_upsert_alert(jsonb),
  public.radar_team_client_alerts_read(text), public.radar_team_client_alert_review(text,uuid,text) from public, anon, authenticated;
grant execute on function public.ramon_lookup_clients(text), public.ramon_upsert_alert(jsonb) to service_role;
grant execute on function public.radar_team_client_alerts_read(text), public.radar_team_client_alert_review(text,uuid,text) to anon, authenticated;
