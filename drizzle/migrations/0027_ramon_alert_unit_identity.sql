-- Replaces only the private-alert write implementation; existing keys/IDs and read receipts stay intact.
-- Requires 0026. No table/backfill/role changes; never apply before the release gate.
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
  v_key text; v_legacy_key text; v_identity text; v_unit_key text;
  v_gmail boolean := coalesce((p->>'source_ref') ~ '^gmail-v1:[a-f0-9]{64}$',false);
  v_existing radar_team_private.client_alerts%rowtype; v_found boolean;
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
  if v_type is null or v_type not in ('notificacao','vistoria','protocolo','emissao','auto_infracao') then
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

  v_identity := coalesce(v_client_id::text,'?'||radar_team_private.norm(v_name));
  v_unit_key := radar_team_private.norm(v_unit);
  v_legacy_key := concat_ws('|', v_identity, radar_team_private.norm(v_process), v_type, v_kind, v_date::text);
  v_key := 'v2:' || jsonb_build_array(v_identity,v_unit_key,radar_team_private.norm(v_process),v_type,v_kind,v_date::text)::text;

  -- Serialize retries without changing historical keys, rows or receipts. A legacy key is
  -- eligible only for the same unit; another unit gets its own independently idempotent row.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key,0));
  select * into v_existing from radar_team_private.client_alerts
    where integration_id='ramon' and
      (event_key=v_key or (event_key=v_legacy_key and radar_team_private.norm(unit)=v_unit_key))
    order by (event_key=v_key) desc limit 1 for update;
  v_found := found;
  if v_found then
    -- Resends do not clear a proved deadline or replace a previously reviewed Gmail occurrence.
    if v_gmail and (
      (v_existing.source_ref ~ '^gmail-v1:[a-f0-9]{64}$' and v_existing.summary is distinct from p->>'summary')
      or (v_existing.proven_deadline is not null and v_deadline is not null and v_existing.proven_deadline<>v_deadline)
    ) then
      return jsonb_build_object('ok',false,'error','occurrence_requires_review');
    end if;
    if v_gmail and v_existing.review_state='published'
      and (v_deadline is null or v_deadline=v_existing.proven_deadline) then
      return jsonb_build_object('ok',true,'id',v_existing.id,'created',false,
        'review_state',v_existing.review_state,'review_reason',v_existing.review_reason,
        'historical',v_existing.is_historical);
    end if;
    update radar_team_private.client_alerts set
      unit=v_unit, summary=p->>'summary', status=p->>'status', proven_deadline=case when v_gmail then coalesce(v_deadline,proven_deadline) else v_deadline end,
      deadline_evidence=case when v_gmail and v_deadline is null then deadline_evidence else nullif(p->>'deadline_evidence','') end,
      next_step=p->>'next_step',
      source_ref=case when v_gmail then coalesce(source_ref,nullif(p->>'source_ref','')) else coalesce(nullif(p->>'source_ref',''),source_ref) end,
      review_state=case when review_state='discarded' then review_state else v_review end,
      review_reason=v_reason, updated_at=now()
    where id=v_existing.id returning id into v_id;
  else
    insert into radar_team_private.client_alerts (integration_id,event_key,client_id,client_name_reported,unit,process_ref,
      alert_type,event_kind,summary,original_date,status,proven_deadline,deadline_evidence,next_step,source_ref,
      review_state,review_reason,is_historical,notify)
    values ('ramon',v_key,v_client_id,coalesce(v_client.name,v_name),v_unit,v_process,v_type,v_kind,p->>'summary',v_date,
      p->>'status',v_deadline,nullif(p->>'deadline_evidence',''),p->>'next_step',nullif(p->>'source_ref',''),
      v_review,v_reason,v_hist,(v_review='published' and not v_hist))
    returning id into v_id;
  end if;
  update radar_team_private.integrations set last_used_at=now() where id='ramon';
  return jsonb_build_object('ok',true,'id',v_id,'created',not v_found,'review_state',
    (select review_state from radar_team_private.client_alerts where id=v_id),'review_reason',v_reason,
    'historical',(select is_historical from radar_team_private.client_alerts where id=v_id));
end $$;
