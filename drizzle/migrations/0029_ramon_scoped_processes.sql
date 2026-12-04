-- Requires 0026, 0027 and 0028. No scope is granted by this migration.
-- The OAuth account is the actor; the PIN holder only grants and revokes scope.
comment on column radar_team_private.ramon_oauth_events.collaborator_id is
  'PIN grantor collaborator, not the OAuth actor. user_id is the real actor.';

create or replace function public.ramon_oauth_bind(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_collaborator uuid;
begin
  if v_user is null or nullif(auth.jwt()->>'client_id','') is not null
    or exists (select 1 from public.collaborators c
      join radar_team_private.alert_admins a on a.collaborator_id=c.id
      where c.user_id=v_user)
  then return jsonb_build_object('ok',false,'error','dedicated_account_required'); end if;
  v_collaborator := radar_team_private.session_collaborator(p_token);
  if v_collaborator is null or not exists (
    select 1 from radar_team_private.alert_admins a
    join public.collaborators c on c.id=a.collaborator_id
    where a.collaborator_id=v_collaborator and c.is_active
  ) then return jsonb_build_object('ok',false,'error','verified_admin_required'); end if;
  insert into radar_team_private.ramon_oauth_grants(user_id,collaborator_id)
    values(v_user,v_collaborator) on conflict(user_id) do update
      set collaborator_id=excluded.collaborator_id,enabled=true,updated_at=now();
  insert into radar_team_private.ramon_oauth_events(user_id,collaborator_id,action)
    values(v_user,v_collaborator,'authorized');
  return jsonb_build_object('ok',true,'enabled',true);
end $$;
revoke all on function public.ramon_oauth_bind(text) from public,anon;
grant execute on function public.ramon_oauth_bind(text) to authenticated;

create or replace function radar_team_private.require_ramon_oauth() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or nullif(auth.jwt()->>'client_id','') is null
    or exists (select 1 from public.collaborators c
      join radar_team_private.alert_admins a on a.collaborator_id=c.id
      where c.user_id=auth.uid())
    or not exists (
      select 1 from radar_team_private.ramon_oauth_grants g
      join radar_team_private.alert_admins a on a.collaborator_id=g.collaborator_id
      join public.collaborators c on c.id=g.collaborator_id
      join radar_team_private.integrations i on i.id='ramon'
      where g.user_id=auth.uid() and g.enabled and c.is_active and i.enabled
    )
  then raise exception 'ramon_oauth_forbidden' using errcode='42501'; end if;
end $$;
revoke all on function radar_team_private.require_ramon_oauth() from public,anon,authenticated;

create or replace function public.ramon_oauth_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok',auth.uid() is not null,'enabled',exists (
    select 1 from radar_team_private.ramon_oauth_grants g
    join radar_team_private.alert_admins a on a.collaborator_id=g.collaborator_id
    join public.collaborators c on c.id=g.collaborator_id
    join radar_team_private.integrations i on i.id='ramon'
    where g.user_id=auth.uid() and g.enabled and c.is_active and i.enabled
      and not exists (select 1 from public.collaborators admin_account
        join radar_team_private.alert_admins admin_grant on admin_grant.collaborator_id=admin_account.id
        where admin_account.user_id=auth.uid())
  ))
$$;
revoke all on function public.ramon_oauth_status() from public,anon;
grant execute on function public.ramon_oauth_status() to authenticated;
create table radar_team_private.ramon_operation_scopes (
  user_id uuid not null references radar_team_private.ramon_oauth_grants(user_id),
  operation text not null check (operation in ('alert','process_create','process_comment')),
  client_id uuid not null references public.clients(id) on delete cascade,
  unit_normalized text not null,
  enabled boolean not null default true,
  granted_by uuid not null,
  updated_at timestamptz not null default now(),
  primary key (user_id,operation,client_id,unit_normalized)
);
alter table radar_team_private.ramon_operation_scopes enable row level security;
revoke all on radar_team_private.ramon_operation_scopes from public,anon,authenticated;

create table radar_team_private.ramon_operation_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  operation text not null,
  source_ref text,
  client_id uuid,
  unit_normalized text,
  target_id uuid,
  outcome text not null,
  created_at timestamptz not null default now()
);
alter table radar_team_private.ramon_operation_events enable row level security;
revoke all on radar_team_private.ramon_operation_events from public,anon,authenticated;

create function radar_team_private.ramon_refuse(
  p_operation text,p_source text,p_client uuid,p_unit text,p_error text
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  insert into radar_team_private.ramon_operation_events
    (user_id,operation,source_ref,client_id,unit_normalized,outcome)
  values (auth.uid(),p_operation,
    case when p_source ~ '^[A-Za-z0-9:_-]{1,200}$' then p_source else null end,p_client,
    case when exists(select 1 from radar_team_private.confirmed_client_units u
      where u.client_id=p_client and u.unit_normalized=radar_team_private.norm(p_unit))
      then radar_team_private.norm(p_unit) else null end,'refused:'||p_error);
  return jsonb_build_object('ok',false,'outcome','refused','error',p_error);
end $$;
revoke all on function radar_team_private.ramon_refuse(text,text,uuid,text,text) from public,anon,authenticated;

create table radar_team_private.ramon_process_requests (
  user_id uuid not null,
  source_ref text primary key,
  payload_hash text not null,
  client_id uuid not null,
  unit_normalized text not null,
  assignee_id uuid not null,
  deadline_evidence text,
  task_id uuid not null unique,
  created_at timestamptz not null default now()
);
alter table radar_team_private.ramon_process_requests enable row level security;
revoke all on radar_team_private.ramon_process_requests from public,anon,authenticated;

-- client_comments is publicly readable in the current schema. Ramon comments
-- therefore need an explicit private trail until a native internal audience exists.
create table radar_team_private.ramon_internal_process_comments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  source_ref text not null,
  payload_hash text not null,
  client_id uuid not null,
  unit_normalized text not null,
  task_id uuid not null,
  comment_text text not null,
  created_at timestamptz not null default now(),
  unique (source_ref)
);
create index ramon_internal_process_comments_task_idx
  on radar_team_private.ramon_internal_process_comments(task_id,created_at desc);
alter table radar_team_private.ramon_internal_process_comments enable row level security;
revoke all on radar_team_private.ramon_internal_process_comments from public,anon,authenticated;

create function radar_team_private.ramon_scope_allowed(p_operation text,p_client uuid,p_unit text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from radar_team_private.ramon_operation_scopes s
    join radar_team_private.ramon_oauth_grants g on g.user_id=s.user_id
    join radar_team_private.integrations i on i.id='ramon'
    where s.user_id=auth.uid() and s.operation=p_operation
      and s.client_id=p_client and s.unit_normalized=radar_team_private.norm(p_unit)
      and s.enabled and g.enabled and i.enabled
      and nullif(auth.jwt()->>'client_id','') is not null
      and not exists (select 1 from public.collaborators admin_account
        join radar_team_private.alert_admins a on a.collaborator_id=admin_account.id
        where admin_account.user_id=auth.uid())
      and exists (select 1 from public.clients c where c.id=p_client and c.is_active and c.client_type='AC')
      and exists (select 1 from radar_team_private.confirmed_client_units u
        where u.client_id=p_client and u.unit_normalized=s.unit_normalized)
  )
$$;
revoke all on function radar_team_private.ramon_scope_allowed(text,uuid,text) from public,anon,authenticated;

-- Called on the dedicated account after the human PinGate is verified.
create function public.ramon_oauth_set_scope(
  p_token text,p_operation text,p_client uuid,p_unit text,p_enabled boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := radar_team_private.session_collaborator(p_token);
begin
  if auth.uid() is null or nullif(auth.jwt()->>'client_id','') is not null
    or v_admin is null or p_operation not in ('alert','process_create','process_comment')
    or p_enabled is null or coalesce(radar_team_private.norm(p_unit),'')=''
    or exists (select 1 from public.collaborators c
      join radar_team_private.alert_admins a on a.collaborator_id=c.id
      where c.user_id=auth.uid()) then
    return jsonb_build_object('ok',false,'error','forbidden');
  end if;
  if not exists (select 1 from radar_team_private.alert_admins a
    join public.collaborators c on c.id=a.collaborator_id
    where a.collaborator_id=v_admin and c.is_active)
    or not exists (select 1 from radar_team_private.ramon_oauth_grants g
      where g.user_id=auth.uid() and g.enabled)
    or not exists (select 1 from public.clients c
      where c.id=p_client and c.is_active and c.client_type='AC')
    or not exists (select 1 from radar_team_private.confirmed_client_units u
      where u.client_id=p_client and u.unit_normalized=radar_team_private.norm(p_unit))
  then return jsonb_build_object('ok',false,'error','scope_not_confirmed'); end if;
  insert into radar_team_private.ramon_operation_scopes
    (user_id,operation,client_id,unit_normalized,enabled,granted_by)
  values (auth.uid(),p_operation,p_client,radar_team_private.norm(p_unit),p_enabled,v_admin)
  on conflict (user_id,operation,client_id,unit_normalized) do update
    set enabled=excluded.enabled,granted_by=excluded.granted_by,updated_at=now();
  insert into radar_team_private.ramon_operation_events
    (user_id,operation,client_id,unit_normalized,outcome)
  values (auth.uid(),p_operation,p_client,radar_team_private.norm(p_unit),
    case when p_enabled then 'scope_granted' else 'scope_revoked' end);
  return jsonb_build_object('ok',true,'enabled',p_enabled);
end $$;
revoke all on function public.ramon_oauth_set_scope(text,text,uuid,text,boolean) from public,anon;
grant execute on function public.ramon_oauth_set_scope(text,text,uuid,text,boolean) to authenticated;

create function public.ramon_oauth_scope_options(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_admin uuid := radar_team_private.session_collaborator(p_token);
begin
  if auth.uid() is null or nullif(auth.jwt()->>'client_id','') is not null
    or v_admin is null or not exists (
      select 1 from radar_team_private.alert_admins a
      join public.collaborators c on c.id=a.collaborator_id
      where a.collaborator_id=v_admin and c.is_active)
  then return jsonb_build_object('ok',false,'error','forbidden'); end if;
  return jsonb_build_object('ok',true,'clients',coalesce((
    select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'units',c.units) order by c.name)
    from (
      select cl.id,cl.name,jsonb_agg(u.unit_normalized order by u.unit_normalized) as units
      from public.clients cl join radar_team_private.confirmed_client_units u on u.client_id=cl.id
      where cl.is_active and cl.client_type='AC'
      group by cl.id,cl.name
    ) c
  ),'[]'::jsonb),'scopes',coalesce((
    select jsonb_agg(jsonb_build_object('operation',s.operation,'client_id',s.client_id,
      'unit',s.unit_normalized,'enabled',s.enabled))
    from radar_team_private.ramon_operation_scopes s where s.user_id=auth.uid()
  ),'[]'::jsonb));
end $$;
revoke all on function public.ramon_oauth_scope_options(text) from public,anon;
grant execute on function public.ramon_oauth_scope_options(text) to authenticated;

-- Keep the previously tested implementation private; the public RPC now checks
-- a per-operation, per-client, per-unit grant before even an idempotent replay.
alter function public.ramon_oauth_upsert_alert(jsonb) rename to ramon_oauth_upsert_alert_base;
revoke all on function public.ramon_oauth_upsert_alert_base(jsonb) from public,anon,authenticated;
create function public.ramon_oauth_upsert_alert(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_result jsonb; v_client uuid; v_source text := p->>'source_ref';
begin
  perform radar_team_private.require_ramon_oauth();
  begin v_client := (p->>'client_id')::uuid;
  exception when others then v_client := null; end;
  if v_client is null or coalesce(v_source,'') !~ '^[A-Za-z0-9:_-]{1,200}$' or
    not radar_team_private.ramon_scope_allowed('alert',v_client,p->>'unit') then
    v_result := jsonb_build_object('ok',false,'outcome','refused','error','scope_or_source_missing');
  else
    begin
      v_result := public.ramon_oauth_upsert_alert_base(p);
    exception when others then
      v_result := jsonb_build_object('ok',false,'outcome','refused','error','write_failed');
    end;
  end if;
  insert into radar_team_private.ramon_operation_events
    (user_id,operation,source_ref,client_id,unit_normalized,target_id,outcome)
  values (auth.uid(),'alert',
    case when v_source ~ '^[A-Za-z0-9:_-]{1,200}$' then v_source else null end,
    v_client,case when exists(select 1 from radar_team_private.confirmed_client_units u
      where u.client_id=v_client and u.unit_normalized=radar_team_private.norm(p->>'unit'))
      then radar_team_private.norm(p->>'unit') else null end,
    case when coalesce(v_result->>'id','') ~* '^[a-f0-9-]{36}$' then (v_result->>'id')::uuid else null end,
    coalesce(v_result->>'outcome','refused'));
  return v_result;
end $$;
revoke all on function public.ramon_oauth_upsert_alert(jsonb) from public,anon;
grant execute on function public.ramon_oauth_upsert_alert(jsonb) to authenticated;

create or replace function public.ramon_oauth_lookup_clients(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := radar_team_private.norm(p_query);
begin
  perform radar_team_private.require_ramon_oauth();
  if length(v_q)<2 or length(v_q)>140 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('client_id',c.id,'name',c.name,'units',c.units) order by c.name)
    from (
      select cl.id,cl.name,jsonb_agg(distinct u.unit_normalized) as units
      from public.clients cl
      join radar_team_private.ramon_operation_scopes s on s.client_id=cl.id
      join radar_team_private.confirmed_client_units u
        on u.client_id=s.client_id and u.unit_normalized=s.unit_normalized
      where s.user_id=auth.uid() and s.enabled and cl.is_active and cl.client_type='AC'
        and radar_team_private.norm(cl.name) like '%'||v_q||'%'
      group by cl.id,cl.name order by cl.name limit 10
    ) c
  ),'[]'::jsonb);
end $$;
revoke all on function public.ramon_oauth_lookup_clients(text) from public,anon;
grant execute on function public.ramon_oauth_lookup_clients(text) to authenticated;

create function public.ramon_oauth_lookup_assignees(p_client uuid,p_unit text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform radar_team_private.require_ramon_oauth();
  if not radar_team_private.ramon_scope_allowed('process_create',p_client,p_unit) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name)
    from public.collaborators c
    join public.client_collaborator_assignments a on a.collaborator_id=c.id
    where a.client_id=p_client and c.is_active
  ),'[]'::jsonb);
end $$;
revoke all on function public.ramon_oauth_lookup_assignees(uuid,text) from public,anon;
grant execute on function public.ramon_oauth_lookup_assignees(uuid,text) to authenticated;

create function public.ramon_oauth_create_process(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid; v_assignee uuid; v_name text; v_due date; v_weight integer;
  v_source text := p->>'source_ref'; v_unit text := radar_team_private.norm(p->>'unit');
  v_hash text := md5(p::text); v_existing radar_team_private.ramon_process_requests%rowtype;
  v_task uuid; v_result jsonb;
begin
  perform radar_team_private.require_ramon_oauth();
  if p is null or jsonb_typeof(p)<>'object' or exists (
    select 1 from jsonb_object_keys(p) k where k not in
      ('client_id','client_name','unit','title','description','assignee_id','due_date','deadline_evidence','weight','source_ref')
  ) then return radar_team_private.ramon_refuse('process_create',v_source,null,v_unit,'invalid_payload'); end if;
  begin
    v_client := (p->>'client_id')::uuid; v_assignee := (p->>'assignee_id')::uuid;
    v_due := nullif(p->>'due_date','')::date; v_weight := (p->>'weight')::integer;
  exception when others then return radar_team_private.ramon_refuse('process_create',v_source,null,v_unit,'invalid_id_date_or_weight'); end;
  if v_client is null or v_assignee is null or coalesce(v_unit,'')=''
    or coalesce(v_source,'') !~ '^[A-Za-z0-9:_-]{1,200}$'
    or coalesce(length(btrim(p->>'title')),0) not between 1 and 180
    or coalesce(length(btrim(p->>'description')),0) not between 1 and 4000
    or coalesce(v_weight,0) not between 1 and 5
    or (v_due is not null and coalesce(btrim(p->>'deadline_evidence'),'')='')
    or (v_due is null and p->>'deadline_evidence' is not null)
  then return radar_team_private.ramon_refuse('process_create',v_source,v_client,v_unit,'invalid_payload'); end if;
  if not radar_team_private.ramon_scope_allowed('process_create',v_client,v_unit)
    or (select count(*) from public.clients c where c.is_active and c.client_type='AC'
      and radar_team_private.norm(c.name)=radar_team_private.norm(p->>'client_name'))<>1
    or not exists (select 1 from public.clients c where c.id=v_client and c.is_active and c.client_type='AC'
      and radar_team_private.norm(c.name)=radar_team_private.norm(p->>'client_name'))
  then return radar_team_private.ramon_refuse('process_create',v_source,v_client,v_unit,'client_or_scope_not_confirmed'); end if;
  select c.name into v_name from public.collaborators c
    join public.client_collaborator_assignments a on a.collaborator_id=c.id and a.client_id=v_client
    where c.id=v_assignee and c.is_active;
  if v_name is null then return radar_team_private.ramon_refuse('process_create',v_source,v_client,v_unit,'assignee_not_confirmed'); end if;
  if concat_ws(' ',p->>'title',p->>'description',p->>'deadline_evidence') ~*
    '(https?://|www\.|mail\.google|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})'
  then return radar_team_private.ramon_refuse('process_create',v_source,v_client,v_unit,'private_data_not_allowed'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('process:'||v_source,0));
  select * into v_existing from radar_team_private.ramon_process_requests
    where source_ref=v_source for update;
  if found then
    if v_existing.payload_hash<>v_hash or v_existing.client_id<>v_client or v_existing.unit_normalized<>v_unit then
      v_result := jsonb_build_object('ok',false,'outcome','refused','error','idempotency_conflict');
    elsif not exists (select 1 from public.tasks t where t.id=v_existing.task_id and t.client_id=v_client) then
      v_result := jsonb_build_object('ok',false,'outcome','refused','error','process_no_longer_exists');
    else v_result := jsonb_build_object('ok',true,'outcome','already_existed','id',v_existing.task_id); end if;
  else
    insert into public.tasks(client_id,title,description,assigned_to,due_date,weight,recurrence,created_by)
      values (v_client,btrim(p->>'title'),btrim(p->>'description'),array[v_name],v_due,
        v_weight,'none','Ramon') returning id into v_task;
    insert into radar_team_private.ramon_process_requests
      (user_id,source_ref,payload_hash,client_id,unit_normalized,assignee_id,deadline_evidence,task_id)
      values (auth.uid(),v_source,v_hash,v_client,v_unit,v_assignee,
        nullif(btrim(p->>'deadline_evidence'),''),v_task);
    v_result := jsonb_build_object('ok',true,'outcome','created','id',v_task);
  end if;
  insert into radar_team_private.ramon_operation_events
    (user_id,operation,source_ref,client_id,unit_normalized,target_id,outcome)
    values (auth.uid(),'process_create',v_source,v_client,v_unit,coalesce(v_task,v_existing.task_id),v_result->>'outcome');
  return v_result;
end $$;
revoke all on function public.ramon_oauth_create_process(jsonb) from public,anon;
grant execute on function public.ramon_oauth_create_process(jsonb) to authenticated;

create function public.ramon_oauth_comment_process(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_client uuid; v_task uuid; v_source text := p->>'source_ref';
  v_unit text := radar_team_private.norm(p->>'unit'); v_hash text := md5(p::text);
  v_existing radar_team_private.ramon_internal_process_comments%rowtype;
  v_id uuid; v_result jsonb;
begin
  perform radar_team_private.require_ramon_oauth();
  if p is null or jsonb_typeof(p)<>'object' or exists (
    select 1 from jsonb_object_keys(p) k where k not in
      ('client_id','client_name','unit','task_id','comment','source_ref')
  ) then return radar_team_private.ramon_refuse('process_comment',v_source,null,v_unit,'invalid_payload'); end if;
  begin v_client := (p->>'client_id')::uuid; v_task := (p->>'task_id')::uuid;
  exception when others then return radar_team_private.ramon_refuse('process_comment',v_source,null,v_unit,'invalid_id'); end;
  if v_client is null or v_task is null or coalesce(v_unit,'')=''
    or coalesce(v_source,'') !~ '^[A-Za-z0-9:_-]{1,200}$'
    or coalesce(length(btrim(p->>'comment')),0) not between 1 and 2000
    or not radar_team_private.ramon_scope_allowed('process_comment',v_client,v_unit)
    or (select count(*) from public.clients c where c.is_active and c.client_type='AC'
      and radar_team_private.norm(c.name)=radar_team_private.norm(p->>'client_name'))<>1
    or not exists (select 1 from public.clients c where c.id=v_client and c.is_active and c.client_type='AC'
      and radar_team_private.norm(c.name)=radar_team_private.norm(p->>'client_name'))
    or not exists (
      select 1 from public.tasks t
      join radar_team_private.ramon_process_requests pr on pr.task_id=t.id
      where t.id=v_task and t.client_id=v_client and t.parent_task_id is null
        and pr.client_id=v_client and pr.unit_normalized=v_unit
    )
  then return radar_team_private.ramon_refuse('process_comment',v_source,v_client,v_unit,'process_or_scope_not_confirmed'); end if;
  if p->>'comment' ~* '(https?://|www\.|mail\.google|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})'
  then return radar_team_private.ramon_refuse('process_comment',v_source,v_client,v_unit,'private_data_not_allowed'); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('comment:'||v_source,0));
  select * into v_existing from radar_team_private.ramon_internal_process_comments
    where source_ref=v_source for update;
  if found then
    if v_existing.payload_hash<>v_hash or v_existing.client_id<>v_client
      or v_existing.unit_normalized<>v_unit or v_existing.task_id<>v_task then
      v_result := jsonb_build_object('ok',false,'outcome','refused','error','idempotency_conflict');
    else v_result := jsonb_build_object('ok',true,'outcome','already_existed','id',v_existing.id); end if;
  else
    insert into radar_team_private.ramon_internal_process_comments
      (user_id,source_ref,payload_hash,client_id,unit_normalized,task_id,comment_text)
      values (auth.uid(),v_source,v_hash,v_client,v_unit,v_task,btrim(p->>'comment'))
      returning id into v_id;
    v_result := jsonb_build_object('ok',true,'outcome','created','id',v_id);
  end if;
  insert into radar_team_private.ramon_operation_events
    (user_id,operation,source_ref,client_id,unit_normalized,target_id,outcome)
    values (auth.uid(),'process_comment',v_source,v_client,v_unit,coalesce(v_id,v_existing.id),v_result->>'outcome');
  return v_result;
end $$;
revoke all on function public.ramon_oauth_comment_process(jsonb) from public,anon;
grant execute on function public.ramon_oauth_comment_process(jsonb) to authenticated;

create function public.ramon_internal_process_comments_read(p_token text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_actor uuid := radar_team_private.session_collaborator(p_token); v_admin boolean;
begin
  if v_actor is null then return jsonb_build_object('ok',false,'error','forbidden'); end if;
  select exists(select 1 from radar_team_private.alert_admins where collaborator_id=v_actor) into v_admin;
  return jsonb_build_object('ok',true,'comments',coalesce((
    select jsonb_agg(jsonb_build_object('id',r.id,'client_id',r.client_id,'task_id',r.task_id,
      'author_name','Ramon','comment_text',r.comment_text,'created_at',r.created_at) order by r.created_at desc)
    from radar_team_private.ramon_internal_process_comments r
    where v_admin or exists(select 1 from radar_team_private.alert_client_access a
      where a.collaborator_id=v_actor and a.client_id=r.client_id)
  ),'[]'::jsonb));
end $$;
revoke all on function public.ramon_internal_process_comments_read(text) from public,anon,authenticated;
grant execute on function public.ramon_internal_process_comments_read(text) to anon,authenticated;
