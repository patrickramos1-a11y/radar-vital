-- Primeiro acesso só aparece após um administrador emitir comprovante de uso único.
begin;

create function public.radar_team_pin_enrollment_state(p_collaborator uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('can_create', exists (
    select 1 from radar_team_private.pin_accounts a
    join public.collaborators c on c.id = a.collaborator_id and c.is_active
    where a.collaborator_id = p_collaborator and a.enabled and a.pin_hash is null
      and a.enrollment_hash is not null and a.enrollment_expires_at > pg_catalog.now()
  ));
$$;

create function public.radar_team_pin_issue_enrollment(p_token text, p_collaborator uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_code text; v_admin uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return pg_catalog.jsonb_build_object('ok', false); end if;
  select s.collaborator_id into v_admin from radar_team_private.sessions s
    join radar_team_private.pin_accounts a on a.collaborator_id = s.collaborator_id and a.enabled
    join public.collaborators c on c.id = s.collaborator_id and c.is_active and c.role = 'admin'
    where s.token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
      and s.expires_at > pg_catalog.now();
  if v_admin is null then return pg_catalog.jsonb_build_object('ok', false); end if;
  if not exists (select 1 from public.collaborators c where c.id = p_collaborator and c.is_active)
  then return pg_catalog.jsonb_build_object('ok', false); end if;
  v_code := radar_team_private.issue_enrollment(p_collaborator);
  insert into public.activity_logs(user_name,action_type,entity_type,entity_id,entity_name,description)
    select a.name,'pin_reset','collaborator',t.id::text,t.name,'PIN de acesso redefinido por '||a.name
    from public.collaborators a, public.collaborators t where a.id=v_admin and t.id=p_collaborator;
  return pg_catalog.jsonb_build_object('ok', true, 'code', v_code);
end $$;

-- Mantém o nome anterior seguro para clientes que ainda o chamam.
create or replace function public.radar_team_pin_reset(p_token text, p_collaborator uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.radar_team_pin_issue_enrollment(p_token, p_collaborator)
$$;

create or replace function public.radar_team_pin_enter(p_collaborator uuid,p_pin text,p_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_account radar_team_private.pin_accounts%rowtype; v_token text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' or
    (p_code is not null and p_code !~ '^[0-9a-f]{48}$') then
    return pg_catalog.jsonb_build_object('ok', false);
  end if;
  perform 1 from public.collaborators where id=p_collaborator and is_active for update;
  if not found then return pg_catalog.jsonb_build_object('ok', false); end if;
  select * into v_account from radar_team_private.pin_accounts
    where collaborator_id=p_collaborator for update;
  if not found then return pg_catalog.jsonb_build_object('ok', false); end if;
  if not v_account.enabled or v_account.blocked_until > pg_catalog.now() then
    return pg_catalog.jsonb_build_object('ok', false, 'blocked', v_account.blocked_until > pg_catalog.now());
  end if;
  if v_account.pin_hash is null then
    if p_code is null or p_pin !~ '^[0-9]{6,8}$' or
      v_account.enrollment_expires_at <= pg_catalog.now() or
      v_account.enrollment_hash is distinct from pg_catalog.sha256(pg_catalog.convert_to(p_code,'UTF8')) then
      return pg_catalog.jsonb_build_object('ok', false);
    end if;
    if p_pin ~ '^([0-9])\1+$' or
      pg_catalog.strpos('01234567890123456789',p_pin)>0 or
      pg_catalog.strpos('98765432109876543210',p_pin)>0 then
      return pg_catalog.jsonb_build_object('ok', false, 'weak', true);
    end if;
    update radar_team_private.pin_accounts set
      pin_hash=extensions.crypt(p_pin,extensions.gen_salt('bf',10)),
      enrollment_hash=null,enrollment_expires_at=null,failures=0,blocked_until=null
      where collaborator_id=p_collaborator;
  elsif p_code is not null or extensions.crypt(p_pin,v_account.pin_hash) <> v_account.pin_hash then
    update radar_team_private.pin_accounts set
      failures=case when coalesce(v_account.blocked_until <= pg_catalog.now(),false) then 1 else v_account.failures+1 end,
      blocked_until=case when v_account.failures>=4 then pg_catalog.now()+interval '15 minutes' else null end
      where collaborator_id=p_collaborator;
    return pg_catalog.jsonb_build_object('ok', false);
  end if;
  update radar_team_private.pin_accounts set failures=0,blocked_until=null where collaborator_id=p_collaborator;
  v_token := pg_catalog.encode(extensions.gen_random_bytes(32),'hex');
  insert into radar_team_private.sessions values
    (pg_catalog.sha256(pg_catalog.convert_to(v_token,'UTF8')),p_collaborator,pg_catalog.now()+interval '30 days');
  return pg_catalog.jsonb_build_object('ok',true,'token',v_token,'collaborator_id',p_collaborator);
end $$;

revoke all on function public.radar_team_pin_enrollment_state(uuid), public.radar_team_pin_issue_enrollment(text,uuid)
from public, anon, authenticated;
grant execute on function public.radar_team_pin_enrollment_state(uuid), public.radar_team_pin_issue_enrollment(text,uuid)
to anon, authenticated;
commit;
