-- Freeze initial alert authorization in private tables: legacy public assignment/role writes cannot grant alert access.
create table radar_team_private.alert_admins (
 collaborator_id uuid primary key references public.collaborators(id)
);
create table radar_team_private.alert_client_access (
 client_id uuid not null references public.clients(id),
 collaborator_id uuid not null references public.collaborators(id),
 primary key (collaborator_id,client_id)
);
alter table radar_team_private.alert_admins enable row level security;
alter table radar_team_private.alert_client_access enable row level security;
revoke all on radar_team_private.alert_admins,radar_team_private.alert_client_access from public,anon,authenticated;
insert into radar_team_private.alert_admins select id from public.collaborators where role='admin' and is_active;
insert into radar_team_private.alert_client_access select client_id,collaborator_id from public.client_collaborator_assignments on conflict do nothing;
create or replace function public.radar_team_client_alerts_read(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid; v_admin boolean;
begin
  v_id := radar_team_private.session_collaborator(p_token);
  if v_id is null then return jsonb_build_object('ok',false); end if;
  select exists(select 1 from radar_team_private.alert_admins where collaborator_id=v_id) into v_admin;
  return jsonb_build_object('ok',true,'is_admin',coalesce(v_admin,false),'alerts',coalesce((
    select jsonb_agg(jsonb_build_object('id',a.id,'client_id',a.client_id,'client_name',a.client_name_reported,'unit',a.unit,
      'alert_type',a.alert_type,'event_kind',a.event_kind,'summary',a.summary,'original_date',a.original_date,'status',a.status,
      'proven_deadline',a.proven_deadline,'deadline_evidence',a.deadline_evidence,'next_step',a.next_step,
      'review_state',a.review_state,'review_reason',a.review_reason,'is_historical',a.is_historical,'notify',a.notify,
      'updated_at',a.updated_at) order by a.is_historical, a.original_date desc, a.updated_at desc)
    from (select * from radar_team_private.client_alerts a
      where a.review_state <> 'discarded'
        and (coalesce(v_admin,false) or (a.review_state='published' and a.client_id in
          (select x.client_id from radar_team_private.alert_client_access x where x.collaborator_id=v_id)))
      order by a.is_historical, a.original_date desc limit 400) a),'[]'::jsonb));
end $$;

create or replace function public.radar_team_client_alert_review(p_token text, p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_row radar_team_private.client_alerts%rowtype;
begin
  v_id := radar_team_private.session_collaborator(p_token);
  if v_id is null or not exists (select 1 from radar_team_private.alert_admins where collaborator_id=v_id) then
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
