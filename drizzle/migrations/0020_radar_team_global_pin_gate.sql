create or replace function public.radar_team_pin_enter(p_collaborator uuid,p_pin text,p_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_account radar_team_private.pin_accounts%rowtype; v_token text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' or p_code is not null then
    return jsonb_build_object('ok',false);
  end if;
  perform 1 from public.collaborators where id=p_collaborator and is_active for update;
  if not found then return jsonb_build_object('ok',false); end if;
  insert into radar_team_private.pin_accounts(collaborator_id) values(p_collaborator)
    on conflict (collaborator_id) do nothing;
  select * into v_account from radar_team_private.pin_accounts
    where collaborator_id=p_collaborator for update;
  if not v_account.enabled or v_account.blocked_until > now() then
    return jsonb_build_object('ok',false,'blocked',v_account.blocked_until > now());
  end if;
  if v_account.pin_hash is null then
    if p_pin ~ '^([0-9])\1+$' or
      pg_catalog.strpos('01234567890123456789',p_pin)>0 or
      pg_catalog.strpos('98765432109876543210',p_pin)>0 then
      return jsonb_build_object('ok',false,'weak',true);
    end if;
    update radar_team_private.pin_accounts set
      pin_hash=extensions.crypt(p_pin,extensions.gen_salt('bf',10)),
      enrollment_hash=null,enrollment_expires_at=null,failures=0,blocked_until=null
      where collaborator_id=p_collaborator;
  elsif extensions.crypt(p_pin,v_account.pin_hash) <> v_account.pin_hash then
    update radar_team_private.pin_accounts set
      failures=case when coalesce(v_account.blocked_until <= now(),false) then 1 else v_account.failures+1 end,
      blocked_until=case when v_account.failures>=4 then now()+interval '15 minutes' else null end
      where collaborator_id=p_collaborator;
    return jsonb_build_object('ok',false);
  end if;
  update radar_team_private.pin_accounts set failures=0,blocked_until=null
    where collaborator_id=p_collaborator;
  v_token := pg_catalog.encode(extensions.gen_random_bytes(32),'hex');
  insert into radar_team_private.sessions values
    (pg_catalog.sha256(pg_catalog.convert_to(v_token,'UTF8')),p_collaborator,now()+interval '30 days');
  return jsonb_build_object('ok',true,'token',v_token,'collaborator_id',p_collaborator);
end $$;

create or replace function radar_team_private.session_collaborator(p_token text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from radar_team_private.sessions s
    join radar_team_private.pin_accounts a on a.collaborator_id=s.collaborator_id and a.enabled
    join public.collaborators c on c.id=s.collaborator_id and c.is_active
    where p_token ~ '^[0-9a-f]{64}$'
      and s.token_hash=pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8')) and s.expires_at > now()
$$;
revoke all on function radar_team_private.session_collaborator(text) from public, anon, authenticated;

create or replace function public.radar_team_session(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  v_id := radar_team_private.session_collaborator(p_token);
  if v_id is null then return jsonb_build_object('ok',false); end if;
  return jsonb_build_object('ok',true,'collaborator_id',v_id);
end $$;

create or replace function public.radar_team_pin_status(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid; v_rows jsonb;
begin
  v_id := radar_team_private.session_collaborator(p_token);
  if v_id is null or not exists (select 1 from public.collaborators where id=v_id and role='admin') then
    return jsonb_build_object('ok',false);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('collaborator_id',c.id,'name',c.name,
      'has_pin',a.pin_hash is not null,'blocked',coalesce(a.blocked_until > now(),false)) order by c.name),'[]'::jsonb)
    into v_rows from public.collaborators c
    left join radar_team_private.pin_accounts a on a.collaborator_id=c.id
    where c.is_active;
  return jsonb_build_object('ok',true,'people',v_rows);
end $$;

create or replace function public.radar_team_pin_reset(p_token text, p_collaborator uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  v_id := radar_team_private.session_collaborator(p_token);
  if v_id is null or not exists (select 1 from public.collaborators where id=v_id and role='admin') then
    return jsonb_build_object('ok',false);
  end if;
  update radar_team_private.pin_accounts set pin_hash=null,failures=0,blocked_until=null,
    enrollment_hash=null,enrollment_expires_at=null where collaborator_id=p_collaborator;
  delete from radar_team_private.sessions where collaborator_id=p_collaborator;
  insert into public.activity_logs(user_name,action_type,entity_type,entity_id,entity_name,description)
    select a.name,'pin_reset','collaborator',t.id::text,t.name,'PIN de acesso redefinido por '||a.name
    from public.collaborators a, public.collaborators t where a.id=v_id and t.id=p_collaborator;
  return jsonb_build_object('ok',true);
end $$;

grant execute on function public.radar_team_session(text) to anon, authenticated;
grant execute on function public.radar_team_pin_status(text) to anon, authenticated;
grant execute on function public.radar_team_pin_reset(text, uuid) to anon, authenticated;