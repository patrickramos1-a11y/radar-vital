import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema radar_team_private;
  create table public.collaborators(id uuid primary key default gen_random_uuid(),
    name text not null, role text not null, is_active boolean not null default true);
  create table public.audits(id uuid primary key default gen_random_uuid(), status text not null);
  create table public.audit_client_items(id uuid primary key default gen_random_uuid(),
    audit_id uuid not null references public.audits(id), status text not null default 'pending',
    notes text, assignee_id uuid, started_at timestamptz, completed_at timestamptz,
    validated_at timestamptz, validated_by text);
  create table public.audit_client_results(id uuid primary key default gen_random_uuid(),
    audit_client_item_id uuid not null references public.audit_client_items(id), result text not null default 'pending');
  create table radar_team_private.test_sessions(token text primary key, collaborator_id uuid not null);
  create function radar_team_private.session_collaborator(p_token text) returns uuid
    language sql stable security definer as $$
      select collaborator_id from radar_team_private.test_sessions where token = p_token
    $$;
  create function public.update_audit_client_item_v2(p_item_id uuid,p_status text,
    p_notes text default null,p_assignee_id uuid default null,p_actor_name text default 'Sistema')
    returns void language plpgsql security definer as $$
    begin
      update public.audit_client_items set status=p_status,notes=p_notes,
        assignee_id=p_assignee_id where id=p_item_id;
    end $$;
  create function public.update_audit_client_item(p_item_id uuid,p_status text,
    p_notes text default null,p_actor_name text default 'Sistema')
    returns void language plpgsql security definer as $$
    begin update public.audit_client_items set status=p_status where id=p_item_id; end $$;
  create function public.update_audit_client_result(p_result_id uuid,p_result text,
    p_notes text default null,p_evidence_url text default null,p_actor_name text default 'Sistema')
    returns void language plpgsql security definer as $$
    declare v_item uuid;
    begin
      update public.audit_client_results set result=p_result where id=p_result_id
        returning audit_client_item_id into v_item;
      if not exists(select 1 from public.audit_client_results
        where audit_client_item_id=v_item and result='pending') then
        update public.audit_client_items set status='completed' where id=v_item;
      end if;
    end $$;
  grant execute on function public.update_audit_client_item(uuid,text,text,text) to anon,authenticated;
  grant execute on function public.update_audit_client_item_v2(uuid,text,text,uuid,text) to anon,authenticated;
  grant execute on function public.update_audit_client_result(uuid,text,text,text,text) to anon,authenticated;
  grant select on public.audit_client_items,public.audit_client_results to anon,authenticated;
`);

const one = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0];
const patrick = await one("insert into public.collaborators(name,role) values('Patrick Ramos','admin') returning id");
const worker = await one("insert into public.collaborators(name,role) values('Colaborador Fictício','colaborador') returning id");
await db.query("insert into radar_team_private.test_sessions values('patrick',$1),('worker',$2)",[patrick,worker]);
const audit = await one("insert into public.audits(status) values('active') returning id");
const item = await one('insert into public.audit_client_items(audit_id,notes) values($1,\'Original\') returning id',[audit]);
const result = await one('insert into public.audit_client_results(audit_client_item_id) values($1) returning id',[item]);

await db.exec(readFileSync(new URL('../../../drizzle/migrations/0026_audit_status_session_authorization.sql', import.meta.url),'utf8'));
await db.exec('set role anon');
const change = (status,token,notes='Alterada') => db.query(
  'select public.update_audit_client_item_v3($1,$2,$3,null,$4)',[item,status,notes,token]);
await change('in_progress','worker');
assert.equal(await one('select status from public.audit_client_items where id=$1',[item]),'in_progress');
assert.equal(await one('select notes from public.audit_client_items where id=$1',[item]),'Original',
  'collaborator cannot change observation through the status RPC');
await assert.rejects(change('completed','worker'),/patrick_completion_required/);
await assert.rejects(change('validated','worker'),/completion_required_before_validation/);
await assert.rejects(change('completed','missing'),/verified_session_required/);
await change('completed','patrick');
await change('validated','worker');
assert.equal(await one('select status from public.audit_client_items where id=$1',[item]),'validated');
await assert.rejects(db.query('select public.update_audit_client_result_v2($1,\'ok\',null,null,\'worker\')',[result]),
  /patrick_completion_required/);

await db.exec('reset role');
await db.exec(readFileSync(new URL('../../../drizzle/migrations/0027_retire_legacy_audit_writers.sql', import.meta.url),'utf8'));
await db.exec('set role anon');
await assert.rejects(db.query('select public.update_audit_client_item_v2($1,\'completed\')',[item]),/permission denied/);
await assert.rejects(db.query('select public.update_audit_client_result($1,\'ok\')',[result]),/permission denied/);
await change('in_progress','worker');
await db.exec('reset role');
console.log('OK: audit status requires a verified session; only Patrick completes; legacy writers are closed.');
