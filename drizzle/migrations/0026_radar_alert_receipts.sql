-- Receipts belong to a verified Radar collaborator; they never mutate the alert.
create table radar_team_private.client_alert_reads (
  collaborator_id uuid not null references public.collaborators(id) on delete cascade,
  alert_id uuid not null references radar_team_private.client_alerts(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (collaborator_id, alert_id)
);
alter table radar_team_private.client_alert_reads enable row level security;
revoke all on radar_team_private.client_alert_reads from public, anon, authenticated;
create index client_alert_reads_alert_idx on radar_team_private.client_alert_reads(alert_id);

create function radar_team_private.client_alert_visible(p_who uuid, p_admin boolean,
  p_client uuid, p_unit text, p_state text) returns boolean
language sql stable set search_path = '' as $$
  select p_who is not null and p_state<>'discarded' and (
    p_state='published' and exists (
      select 1 from radar_team_private.confirmed_client_units u join public.clients c on c.id=u.client_id
      where u.client_id=p_client and u.unit_normalized=radar_team_private.norm(p_unit)
        and c.is_active and c.client_type='AC'
    ) and (p_admin or exists (
      select 1 from radar_team_private.alert_client_access x where x.collaborator_id=p_who and x.client_id=p_client
    ))
    or p_state='in_review' and p_admin
  )
$$;
revoke all on function radar_team_private.client_alert_visible(uuid,boolean,uuid,text,text) from public, anon, authenticated;

create function public.radar_team_alert_inbox(
  p_token text, p_view text, p_kind text, p_search text, p_from date, p_to date, p_offset integer
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid := radar_team_private.session_collaborator(p_token);
  v_admin boolean;
  v_q text := radar_team_private.norm(left(coalesce(p_search,''),120));
begin
  if v_id is null then return jsonb_build_object('ok',false,'error','forbidden'); end if;
  if p_view is null or p_view not in ('unread','history','review') or p_from>p_to then
    return jsonb_build_object('ok',false,'error','invalid_filter');
  end if;
  select exists(select 1 from radar_team_private.alert_admins x where x.collaborator_id=v_id) into v_admin;
  return (
    with visible as materialized (
      select a.id,a.client_name_reported as client_name,a.unit,a.process_ref,a.alert_type,a.event_kind,
        a.original_date,a.status,a.proven_deadline,a.deadline_evidence,a.summary,a.next_step,
        a.review_state,a.review_reason,a.is_historical,r.read_at,
        case when a.review_state='in_review' then 'review'
             when a.is_historical or r.read_at is not null then 'history'
             else 'unread' end as pane
      from radar_team_private.client_alerts a
      left join radar_team_private.client_alert_reads r on r.alert_id=a.id and r.collaborator_id=v_id
      where radar_team_private.client_alert_visible(v_id,v_admin,a.client_id,a.unit,a.review_state)
    ),
    hits as materialized (
      select * from visible v
      where v.pane=p_view and (p_kind is null or p_kind='' or v.alert_type=p_kind)
        and (p_from is null or v.original_date>=p_from) and (p_to is null or v.original_date<=p_to)
        and (v_q='' or strpos(radar_team_private.norm(concat_ws(' ',v.client_name,v.unit,v.process_ref)),v_q)>0)
    ),
    page as (
      select * from hits order by original_date desc,id desc
      limit 30 offset greatest(coalesce(p_offset,0),0)
    )
    select jsonb_build_object('ok',true,'is_admin',v_admin,
      'review_count',(select count(*) from visible where pane='review'),
      'counts',coalesce((select jsonb_object_agg(t.alert_type,t.n) from
        (select alert_type,count(*) n from visible where pane='unread' group by alert_type) t),'{}'::jsonb),
      'total',(select count(*) from hits),
      'alerts',coalesce((select jsonb_agg(to_jsonb(page)-'pane' order by original_date desc,id desc) from page),'[]'::jsonb))
  );
end $$;

create function public.radar_team_alert_mark_read(p_token text,p_id uuid,p_read boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := radar_team_private.session_collaborator(p_token);
  v_admin boolean;
  v_alert uuid;
begin
  if v_id is null or p_read is null then return jsonb_build_object('ok',false,'error','forbidden'); end if;
  select exists(select 1 from radar_team_private.alert_admins x where x.collaborator_id=v_id) into v_admin;
  select a.id into v_alert from radar_team_private.client_alerts a
    where a.id=p_id and a.review_state='published' and not a.is_historical
      and radar_team_private.client_alert_visible(v_id,v_admin,a.client_id,a.unit,a.review_state)
    for share of a;
  if v_alert is null then return jsonb_build_object('ok',false,'error','forbidden'); end if;
  if p_read then
    insert into radar_team_private.client_alert_reads(collaborator_id,alert_id) values(v_id,v_alert)
      on conflict do nothing;
  else
    delete from radar_team_private.client_alert_reads where collaborator_id=v_id and alert_id=v_alert;
  end if;
  return jsonb_build_object('ok',true);
end $$;

revoke all on function public.radar_team_alert_inbox(text,text,text,text,date,date,integer),
  public.radar_team_alert_mark_read(text,uuid,boolean) from public, anon, authenticated;
grant execute on function public.radar_team_alert_inbox(text,text,text,text,date,date,integer),
  public.radar_team_alert_mark_read(text,uuid,boolean) to anon, authenticated;

-- Widen the documented event taxonomy without converting any existing records.
alter table radar_team_private.client_alerts drop constraint client_alerts_alert_type_check,
  add constraint client_alerts_alert_type_check check
    (alert_type in ('notificacao','vistoria','protocolo','emissao','auto_infracao'));

-- Preserve the review guard, but only an explicit backfill starts in history.
create or replace function radar_team_private.guard_client_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.client_id is not null and not exists (select 1 from public.clients where id=new.client_id and is_active and client_type='AC') then
    raise exception 'client_not_active_ac';
  end if;
  if new.review_state<>'discarded' and not exists (
    select 1 from radar_team_private.confirmed_client_units u
    where u.client_id=new.client_id and u.unit_normalized=radar_team_private.norm(new.unit)
  ) then
    new.review_state := 'in_review'; new.review_reason := case when new.client_id is null then 'client_not_confirmed' else 'unit_not_confirmed' end;
  elsif new.review_state<>'discarded' and new.client_id is not null then
    new.review_state := 'published'; new.review_reason := null;
  end if;
  if new.review_state<>'published' or new.is_historical then new.notify := false; end if;
  if TG_OP='UPDATE' then new.notify := false; end if;
  return new;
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

  v_key := concat_ws('|', coalesce(v_client_id::text,'?'||radar_team_private.norm(v_name)),
    radar_team_private.norm(v_process), v_type, v_kind, v_date::text);

  -- Occurrence date orders cards, but does not decide whether an event was read.
  select * into v_existing from radar_team_private.client_alerts where integration_id='ramon' and event_key=v_key for update;
  v_found := found;
  if v_found then
    update radar_team_private.client_alerts set
      unit=v_unit, summary=p->>'summary', status=p->>'status', proven_deadline=v_deadline,
      deadline_evidence=nullif(p->>'deadline_evidence',''), next_step=p->>'next_step',
      source_ref=coalesce(nullif(p->>'source_ref',''),source_ref),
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
