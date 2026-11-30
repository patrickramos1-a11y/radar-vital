create or replace function public.radar_team_pin_enter(p_collaborator uuid,p_pin text,p_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_account radar_team_private.pin_accounts%rowtype; v_token text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{6,8}$' or p_code is not null then
    return jsonb_build_object('ok',false);
  end if;
  -- Lock the roster row so two simultaneous first accesses cannot claim one profile.
  perform 1 from public.collaborators where id=p_collaborator and is_active for update;
  if not found then return jsonb_build_object('ok',false); end if;
  insert into radar_team_private.pin_accounts(collaborator_id) values(p_collaborator)
    on conflict (collaborator_id) do nothing;
  select * into v_account from radar_team_private.pin_accounts
    where collaborator_id=p_collaborator for update;
  if not v_account.enabled or v_account.blocked_until > now() then
    return jsonb_build_object('ok',false);
  end if;
  if v_account.pin_hash is null then
    if p_pin ~ '^([0-9])\1+$' or
      pg_catalog.strpos('01234567890123456789',p_pin)>0 or
      pg_catalog.strpos('98765432109876543210',p_pin)>0 then
      return jsonb_build_object('ok',false);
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
    (pg_catalog.sha256(pg_catalog.convert_to(v_token,'UTF8')),p_collaborator,now()+interval '8 hours');
  return jsonb_build_object('ok',true,'token',v_token);
end $$;

create or replace function public.radar_team_alerts_read(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_name text; v_id uuid; v_rows jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok',false); end if;
  select c.id,c.name into v_id,v_name from radar_team_private.sessions s
    join radar_team_private.pin_accounts a on a.collaborator_id=s.collaborator_id and a.enabled
    join public.collaborators c on c.id=s.collaborator_id and c.is_active
    where s.token_hash=pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8')) and s.expires_at > now();
  if not found then return jsonb_build_object('ok',false); end if;
  select coalesce(jsonb_agg(to_jsonb(d) order by d.date_on nulls last,d.updated_at desc,d.external_key),'[]'::jsonb)
    into v_rows from (select * from radar_team_private.alerts
      order by date_on nulls last,updated_at desc,external_key limit 300) d;
  return jsonb_build_object('ok',true,'collaborator_id',v_id,'name',v_name,'alerts',v_rows);
end $$;