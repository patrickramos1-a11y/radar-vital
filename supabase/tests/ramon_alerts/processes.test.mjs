import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const one = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0];
await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create schema auth;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.claims',true),''),'{}')::jsonb $$;
 create table public.clients(id uuid primary key default gen_random_uuid(),name text not null,is_active boolean not null default true,client_type text not null default 'AC',municipios text[]);
 create table public.collaborators(id uuid primary key default gen_random_uuid(),name text not null,role text not null default 'colaborador',is_active boolean not null default true,user_id uuid);
 create table public.client_collaborator_assignments(client_id uuid,collaborator_id uuid);
 create table public.tasks(
   id uuid primary key default gen_random_uuid(),client_id uuid not null references public.clients(id),
   title text not null,description text,assigned_to text[] not null default '{}',due_date date,
   weight integer not null default 2,recurrence text not null default 'none',created_by text,
   parent_task_id uuid references public.tasks(id)
 );
 grant select,insert,update,delete on public.tasks to anon,authenticated;
 create schema radar_team_private;
 create table radar_team_private.test_sessions(token text primary key,collaborator_id uuid);
 create function radar_team_private.session_collaborator(p_token text) returns uuid language sql stable as
 $$ select collaborator_id from radar_team_private.test_sessions where token=p_token $$;
`);
for (const path of ['20261130210000_ramon_client_alerts.sql', '20261130211000_ramon_alert_safety.sql',
  '20261130212000_ramon_private_authorization.sql']) {
  await db.exec(readFileSync(new URL(`../../migrations/${path}`, import.meta.url), 'utf8'));
}
for (const path of ['0024_ramon_private_oauth_authorization.sql', '0026_radar_alert_receipts.sql',
  '0027_ramon_alert_unit_identity.sql', '0028_ramon_operational_alerts.sql',
  '0029_ramon_scoped_processes.sql']) {
  await db.exec(readFileSync(new URL(`../../../drizzle/migrations/${path}`, import.meta.url), 'utf8'));
}
const admin = await one("insert into collaborators(name,role) values('Administrador fictício','admin') returning id");
const assignee = await one("insert into collaborators(name) values('Responsável fictício') returning id");
await db.query('insert into radar_team_private.alert_admins values($1)', [admin]);
await db.query("insert into radar_team_private.test_sessions values('admin-ficticio',$1)", [admin]);
const client = await one("insert into clients(name) values('Cliente Teste') returning id");
const other = await one("insert into clients(name) values('Outro Cliente Teste') returning id");
await db.query("insert into radar_team_private.confirmed_client_units values($1,'unidade piloto')", [client]);
await db.query("insert into radar_team_private.confirmed_client_units values($1,'outra unidade')", [client]);
await db.query("insert into radar_team_private.confirmed_client_units values($1,'unidade piloto')", [other]);
await db.query("insert into client_collaborator_assignments(client_id,collaborator_id) values($1,$2)", [client,assignee]);
const account = '00000000-0000-4000-8000-000000000011';
const identity = async (oauth, user = account) => {
  await db.query("select set_config('test.user',$1,false)", [user]);
  await db.query("select set_config('test.claims',$1,false)", [JSON.stringify(oauth ? { client_id: 'client-demo' } : {})]);
};
const rpc = async (name, params = []) =>
  one(`select public.${name}(${params.map((_, i) => `$${i + 1}`).join(',')})`, params);
const call = (name, payload) => rpc(name, [JSON.stringify(payload)]);
const privateOne = async (sql, params = []) => {
  await db.exec('reset role');
  try { return await one(sql, params); }
  finally { await db.exec('set role authenticated'); }
};
const scope = (operation, enabled = true) =>
  rpc('ramon_oauth_set_scope', ['admin-ficticio',operation,client,'Unidade Piloto',enabled]);
await db.exec('set role authenticated');
await identity(false);
assert.equal((await rpc('ramon_oauth_bind', ['admin-ficticio'])).ok,true);
await identity(true);
assert.deepEqual(await rpc('ramon_oauth_lookup_clients',['Cliente Teste']),[], 'no implicit client grant');
const alert = {
  client_id:client,client_name:'Cliente Teste',unit:'Unidade Piloto',
  alert_type:'vistoria',event_kind:'vistoria_agendada',process_ref:'PROC-TESTE-001',
  summary:'Vistoria fictícia agendada.',original_date:'2026-12-03',
  status:'Agendada',next_step:'Conferir documentos fictícios.',source_ref:'origem-alerta-001'
};
assert.equal((await call('ramon_oauth_upsert_alert',alert)).error,'scope_or_source_missing');
const process = {
  client_id: client,client_name: 'Cliente Teste',unit: 'Unidade Piloto',
  title: 'Processo fictício',description: 'Conferir documento fictício.',
  assignee_id: assignee,weight: 5,due_date: '2026-12-10',
  deadline_evidence: 'Documento fictício confirmado.',source_ref: 'ordem-processo-001'
};
assert.equal((await call('ramon_oauth_create_process',process)).error,'client_or_scope_not_confirmed');
await identity(false);
assert.equal((await scope('process_create')).ok,true);
assert.equal((await scope('process_comment')).ok,true);
assert.equal((await scope('alert')).ok,true);
assert.equal((await rpc('ramon_oauth_set_scope', ['admin-ficticio','process_comment',client,'Outra Unidade',true])).ok,true);
await identity(true);
const lookup = await rpc('ramon_oauth_lookup_clients',['Cliente Teste']);
assert.equal(lookup.length,1);
assert.deepEqual([...lookup[0].units].sort(),['outra unidade','unidade piloto']);
assert.deepEqual(await rpc('ramon_oauth_lookup_assignees',[client,'Unidade Piloto']),
  [{id:assignee,name:'Responsável fictício'}]);
const alertCreated = await call('ramon_oauth_upsert_alert',alert);
assert.equal(alertCreated.outcome,'created');
assert.equal((await call('ramon_oauth_upsert_alert',alert)).id,alertCreated.id);
assert.equal((await call('ramon_oauth_upsert_alert',{...alert,source_ref:null})).error,'scope_or_source_missing');
assert.equal(await privateOne('select count(*)::int from radar_team_private.client_alert_events'),1,
  'alert replay cannot create another notification');
const created = await call('ramon_oauth_create_process',process);
assert.equal(created.outcome,'created');
const replay = await call('ramon_oauth_create_process',process);
assert.equal(replay.outcome,'already_existed');
assert.equal(replay.id,created.id);
assert.equal((await call('ramon_oauth_create_process',{...process,title:'Alterado'})).error,'idempotency_conflict');
assert.equal((await call('ramon_oauth_create_process',{...process,source_ref:'ordem-002',client_id:other,client_name:'Outro Cliente Teste'})).error,'client_or_scope_not_confirmed');
assert.equal((await call('ramon_oauth_create_process',{...process,source_ref:'ordem-003',unit:'Outra Unidade'})).error,'client_or_scope_not_confirmed');
assert.equal((await call('ramon_oauth_create_process',{...process,source_ref:'ordem-004',publish_public:true})).error,'invalid_payload');
assert.equal((await call('ramon_oauth_create_process',{...process,source_ref:'ordem-008',author:'Patrick'})).error,'invalid_payload');
assert.equal((await call('ramon_oauth_create_process',{...process,source_ref:'ordem-006',deadline_evidence:null})).error,'invalid_payload');
assert.equal((await call('ramon_oauth_create_process',{...process,source_ref:'ordem-007',weight:'errado'})).error,'invalid_id_date_or_weight');
assert.equal(await one("select count(*)::int from tasks where created_by='Ramon'"),1);
assert.equal(await one('select weight from tasks where id=$1',[created.id]),5);
assert.equal(await privateOne('select assignee_id from radar_team_private.ramon_process_requests where task_id=$1',[created.id]),assignee);
assert.equal(await privateOne('select deadline_evidence from radar_team_private.ramon_process_requests where task_id=$1',[created.id]),'Documento fictício confirmado.');
const comment = {
  client_id:client,client_name:'Cliente Teste',unit:'Unidade Piloto',
  task_id:created.id,comment:'Acompanhamento interno fictício.',source_ref:'ordem-comentario-001'
};
const written = await call('ramon_oauth_comment_process',comment);
assert.equal(written.outcome,'created');
assert.equal((await call('ramon_oauth_comment_process',comment)).id,written.id);
assert.equal((await call('ramon_oauth_comment_process',{...comment,source_ref:'comentario-002',client_id:other,client_name:'Outro Cliente Teste'})).error,'process_or_scope_not_confirmed');
assert.equal((await call('ramon_oauth_comment_process',{...comment,source_ref:'comentario-003',external_channel:true})).error,'invalid_payload');
assert.equal((await call('ramon_oauth_comment_process',{...comment,source_ref:'comentario-006',author:'Patrick'})).error,'invalid_payload');
assert.equal((await call('ramon_oauth_comment_process',{...comment,source_ref:'comentario-007',unit:'Outra Unidade'})).error,'process_or_scope_not_confirmed',
  'a grant on another unit of the same client cannot attach a comment to this task');
const nativeTask = await one('insert into tasks(client_id,title) values($1,$2) returning id',[client,'Processo sem unidade verificada']);
assert.equal((await call('ramon_oauth_comment_process',{...comment,source_ref:'comentario-008',task_id:nativeTask})).error,'process_or_scope_not_confirmed',
  'a native task without unit provenance cannot receive a Ramon comment');
await identity(false);
assert.equal((await rpc('ramon_oauth_set_scope',['admin-ficticio','process_comment',other,'Unidade Piloto',true])).ok,true);
await identity(true);
assert.equal((await call('ramon_oauth_comment_process',{...comment,source_ref:'comentario-005',client_id:other,client_name:'Outro Cliente Teste'})).error,'process_or_scope_not_confirmed',
  'a grant on another client still cannot attach its comment to this task');
await db.exec('reset role');
assert.equal(await one('select count(*)::int from radar_team_private.ramon_internal_process_comments'),1);
const audit = await db.query("select user_id,operation,source_ref,outcome from radar_team_private.ramon_operation_events where operation='process_create' order by created_at");
assert.ok(audit.rows.some(row => row.user_id===account && row.source_ref==='ordem-processo-001' && row.outcome==='created'));
assert.ok(audit.rows.some(row => row.outcome==='refused:invalid_payload'));
await db.exec('set role authenticated');
const visible = await rpc('ramon_internal_process_comments_read',['admin-ficticio']);
assert.equal(visible.comments[0].task_id,created.id);
assert.equal(visible.comments[0].author_name,'Ramon');
assert.equal((await rpc('ramon_internal_process_comments_read',['token-ausente'])).ok,false);
await db.exec('reset role');
const viewer = await one("insert into collaborators(name) values('Leitor de outro cliente') returning id");
await db.query("insert into radar_team_private.test_sessions values('leitor-outro',$1)",[viewer]);
await db.query('insert into radar_team_private.alert_client_access values($1,$2)',[other,viewer]);
await db.exec('set role authenticated');
assert.deepEqual((await rpc('ramon_internal_process_comments_read',['leitor-outro'])).comments,[],
  'a reader of another client cannot see the internal comment');
await identity(false);
assert.equal((await scope('process_comment',false)).enabled,false);
await identity(true);
assert.equal((await call('ramon_oauth_comment_process',{...comment,source_ref:'comentario-004'})).error,'process_or_scope_not_confirmed');
await identity(false);
assert.equal((await rpc('ramon_oauth_revoke')).enabled,false);
await identity(true);
await assert.rejects(call('ramon_oauth_create_process',{...process,source_ref:'ordem-005'}));
const replacementAccount = '00000000-0000-4000-8000-000000000022';
await identity(false,replacementAccount);
assert.equal((await rpc('ramon_oauth_bind',['admin-ficticio'])).ok,true);
assert.equal((await scope('process_create')).ok,true);
assert.equal((await scope('process_comment')).ok,true);
await identity(true,replacementAccount);
assert.equal((await call('ramon_oauth_create_process',process)).id,created.id,
  'replacing the OAuth account does not duplicate a process');
assert.equal((await call('ramon_oauth_comment_process',comment)).id,written.id,
  'replacing the OAuth account does not duplicate an internal comment');
assert.equal(await one("select count(*)::int from tasks where created_by='Ramon'"),1);
assert.equal(await privateOne('select count(*)::int from radar_team_private.ramon_internal_process_comments'),1);
await db.exec('reset role');
await db.query('update collaborators set user_id=$1 where id=$2',[replacementAccount,admin]);
await db.exec('set role authenticated');
await identity(false,replacementAccount);
assert.equal((await scope('alert')).error,'forbidden','an administrator account cannot receive Ramon scope');
assert.equal((await rpc('ramon_oauth_bind',['admin-ficticio'])).error,'dedicated_account_required');
assert.equal((await rpc('ramon_oauth_status')).enabled,false);
await identity(true,replacementAccount);
await assert.rejects(call('ramon_oauth_create_process',{...process,source_ref:'ordem-009'}));
await db.close();
console.log('OK: escopo por operação/cliente/unidade, processo V2, replay, comentário interno e revogação em PostgreSQL fictício.');
