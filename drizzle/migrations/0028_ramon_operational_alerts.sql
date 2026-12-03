-- Depends on 0026 (alert taxonomy) and 0027 (unit-aware event keys).
-- The OAuth path is stricter than the legacy review API: it never queues an
-- unconfirmed association or writes to any public notice table.
alter table radar_team_private.client_alerts
  add column created_by_actor_id uuid,
  add column updated_by_actor_id uuid;

create function radar_team_private.stamp_ramon_alert_actor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and nullif(auth.jwt()->>'client_id','') is not null then
    if tg_op='INSERT' then new.created_by_actor_id := auth.uid(); end if;
    new.updated_by_actor_id := auth.uid();
  end if;
  return new;
end $$;
create trigger stamp_ramon_alert_actor before insert or update on radar_team_private.client_alerts
  for each row execute function radar_team_private.stamp_ramon_alert_actor();
revoke all on function radar_team_private.stamp_ramon_alert_actor() from public, anon, authenticated;

create or replace function public.ramon_oauth_upsert_alert(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_client_id uuid;
  v_client public.clients%rowtype;
  v_count integer;
  v_date date;
  v_existing radar_team_private.client_alerts%rowtype;
  v_payload jsonb := p;
  v_result jsonb;
  v_key text;
begin
  perform radar_team_private.require_ramon_oauth();
  if p is null or jsonb_typeof(p)<>'object' then
    return jsonb_build_object('ok',false,'outcome','refused','error','invalid_payload');
  end if;
  if exists (
    select 1 from jsonb_object_keys(p) k
    where k not in ('client_id','client_name','unit','alert_type','event_kind',
      'process_ref','summary','original_date','status','proven_deadline',
      'deadline_evidence','next_step','source_ref','historical')
  ) then return jsonb_build_object('ok',false,'outcome','refused','error','invalid_payload'); end if;
  if coalesce(p->>'client_id','') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' then
    return jsonb_build_object('ok',false,'outcome','refused','error','client_not_authorized');
  end if;
  v_client_id := (p->>'client_id')::uuid;
  select count(*) into v_count from public.clients c
    where c.is_active and c.client_type='AC'
      and radar_team_private.norm(c.name)=radar_team_private.norm(p->>'client_name');
  if v_count>1 then return jsonb_build_object('ok',false,'outcome','refused','error','ambiguous_client'); end if;
  select * into v_client from public.clients c where c.id=v_client_id and c.is_active and c.client_type='AC'
    and radar_team_private.norm(c.name)=radar_team_private.norm(p->>'client_name');
  if not found then return jsonb_build_object('ok',false,'outcome','refused','error','client_not_authorized'); end if;
  if not exists (select 1 from radar_team_private.confirmed_client_units u
    where u.client_id=v_client_id and u.unit_normalized=radar_team_private.norm(p->>'unit')) then
    return jsonb_build_object('ok',false,'outcome','refused','error','unit_not_authorized');
  end if;
  begin v_date := (p->>'original_date')::date;
  exception when others then return jsonb_build_object('ok',false,'outcome','refused','error','invalid_date'); end;
  if v_date is null then return jsonb_build_object('ok',false,'outcome','refused','error','invalid_date'); end if;
  if p->>'proven_deadline' is not null then
    if coalesce(btrim(p->>'deadline_evidence'),'')='' then
      return jsonb_build_object('ok',false,'outcome','refused','error','deadline_needs_evidence');
    end if;
    begin perform (p->>'proven_deadline')::date;
    exception when others then return jsonb_build_object('ok',false,'outcome','refused','error','invalid_date'); end;
  end if;

  v_key := 'v2:' || jsonb_build_array(v_client_id::text,radar_team_private.norm(p->>'unit'),
    radar_team_private.norm(p->>'process_ref'),p->>'alert_type',
    radar_team_private.norm(p->>'event_kind'),v_date::text)::text;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key,0));
  select count(*) into v_count from radar_team_private.client_alerts a where a.integration_id='ramon'
    and a.client_id=v_client_id and radar_team_private.norm(a.unit)=radar_team_private.norm(p->>'unit')
    and radar_team_private.norm(a.process_ref)=radar_team_private.norm(p->>'process_ref')
    and a.alert_type=p->>'alert_type' and radar_team_private.norm(a.event_kind)=radar_team_private.norm(p->>'event_kind')
    and a.original_date=v_date;
  if v_count>1 then return jsonb_build_object('ok',false,'outcome','refused','error','ambiguous_event'); end if;
  if v_count=1 then
    select * into v_existing from radar_team_private.client_alerts a where a.integration_id='ramon'
      and a.client_id=v_client_id and radar_team_private.norm(a.unit)=radar_team_private.norm(p->>'unit')
      and radar_team_private.norm(a.process_ref)=radar_team_private.norm(p->>'process_ref')
      and a.alert_type=p->>'alert_type' and radar_team_private.norm(a.event_kind)=radar_team_private.norm(p->>'event_kind')
      and a.original_date=v_date for update;
    if v_existing.review_state<>'published' then
      return jsonb_build_object('ok',false,'outcome','refused','error','association_requires_review');
    end if;
    if v_existing.proven_deadline is not null and p->>'proven_deadline' is not null
      and v_existing.proven_deadline<>(p->>'proven_deadline')::date then
      return jsonb_build_object('ok',false,'outcome','refused','error','deadline_conflict');
    end if;
    if v_existing.proven_deadline is not null and p->>'proven_deadline' is null then
      v_payload := v_payload || jsonb_build_object('proven_deadline',v_existing.proven_deadline,
        'deadline_evidence',v_existing.deadline_evidence);
    end if;
    if v_existing.summary=v_payload->>'summary' and v_existing.status=v_payload->>'status'
      and v_existing.next_step=v_payload->>'next_step'
      and v_existing.proven_deadline is not distinct from (v_payload->>'proven_deadline')::date then
      return jsonb_build_object('ok',true,'id',v_existing.id,'created',false,
        'outcome','already_existed','review_state',v_existing.review_state,
        'historical',v_existing.is_historical);
    end if;
  end if;
  v_result := public.ramon_upsert_alert(v_payload);
  if coalesce((v_result->>'ok')::boolean,false)=false then
    return v_result || jsonb_build_object('outcome','refused');
  end if;
  if v_result->>'review_state'<>'published' then
    raise exception 'ramon_oauth_write_outside_scope' using errcode='42501';
  end if;
  insert into radar_team_private.ramon_oauth_events(user_id,collaborator_id,action)
    select auth.uid(),g.collaborator_id,case when (v_result->>'created')::boolean then 'alert_created' else 'alert_updated' end
    from radar_team_private.ramon_oauth_grants g where g.user_id=auth.uid();
  return v_result || jsonb_build_object('outcome',case when (v_result->>'created')::boolean then 'created' else 'updated' end);
end $$;

revoke all on function public.ramon_oauth_upsert_alert(jsonb) from public, anon;
grant execute on function public.ramon_oauth_upsert_alert(jsonb) to authenticated;
