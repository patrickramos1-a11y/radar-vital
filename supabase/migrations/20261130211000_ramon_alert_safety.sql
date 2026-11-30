-- Explicit unit confirmation, immutable audit history and safe historical handling.
create table radar_team_private.confirmed_client_units (
  client_id uuid not null references public.clients(id),
  unit_normalized text not null,
  primary key (client_id, unit_normalized)
);
create table radar_team_private.client_alert_events (
  id bigint generated always as identity primary key,
  alert_id uuid not null,
  operation text not null,
  before_data jsonb,
  after_data jsonb not null,
  created_at timestamptz not null default now()
);
alter table radar_team_private.confirmed_client_units enable row level security;
alter table radar_team_private.client_alert_events enable row level security;
revoke all on radar_team_private.confirmed_client_units, radar_team_private.client_alert_events from public, anon, authenticated;

create function radar_team_private.guard_client_alert() returns trigger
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
  if new.original_date < current_date then new.is_historical := true; end if;
  if new.review_state<>'published' or new.is_historical then new.notify := false; end if;
  if TG_OP='UPDATE' then new.notify := false; end if;
  return new;
end $$;
create trigger guard_client_alert before insert or update on radar_team_private.client_alerts
for each row execute function radar_team_private.guard_client_alert();

create function radar_team_private.audit_client_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into radar_team_private.client_alert_events(alert_id,operation,before_data,after_data)
    values(new.id,TG_OP,case when TG_OP='UPDATE' then to_jsonb(old) else null end,to_jsonb(new));
  return new;
end $$;
create trigger audit_client_alert after insert or update on radar_team_private.client_alerts
for each row execute function radar_team_private.audit_client_alert();
revoke all on function radar_team_private.guard_client_alert(),radar_team_private.audit_client_alert() from public, anon, authenticated;

create or replace function public.ramon_lookup_clients(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := radar_team_private.norm(p_query);
begin
  if char_length(v_q)<2 or char_length(v_q)>140 or not exists
    (select 1 from radar_team_private.integrations where id='ramon' and enabled) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('client_id',c.id,'name',c.name,'units',coalesce((select jsonb_agg(u.unit_normalized) from radar_team_private.confirmed_client_units u where u.client_id=c.id),'[]'::jsonb)) order by c.name)
    from (select id,name,municipios from public.clients c where c.is_active and c.client_type='AC'
      and strpos(radar_team_private.norm(c.name),v_q)>0 order by c.name limit 10) c),'[]'::jsonb);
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
  elsif p_action='confirm_unit' then
    if v_row.client_id is null or not exists (select 1 from public.clients where id=v_row.client_id and is_active and client_type='AC') then
      return jsonb_build_object('ok',false,'error','client_not_confirmed');
    end if;
    insert into radar_team_private.confirmed_client_units(client_id,unit_normalized)
      values(v_row.client_id,radar_team_private.norm(v_row.unit)) on conflict do nothing;
    update radar_team_private.client_alerts set review_state='published',review_reason=null,updated_at=now() where id=p_id;
  else return jsonb_build_object('ok',false,'error','invalid_action'); end if;
  return jsonb_build_object('ok',true);
end $$;
