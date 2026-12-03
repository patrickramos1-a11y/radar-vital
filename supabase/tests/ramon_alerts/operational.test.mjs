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
 create table public.collaborators(id uuid primary key default gen_random_uuid(),name text not null,role text not null default 'colaborador',is_active boolean not null default true);
 create table public.client_collaborator_assignments(client_id uuid,collaborator_id uuid);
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
  '0027_ramon_alert_unit_identity.sql', '0028_ramon_operational_alerts.sql']) {
  await db.exec(readFileSync(new URL(`../../../drizzle/migrations/${path}`, import.meta.url), 'utf8'));
}

const admin = await one("insert into collaborators(name,role) values('Administrador fictício','admin') returning id");
await db.query('insert into radar_team_private.alert_admins values($1)', [admin]);
await db.query("insert into radar_team_private.test_sessions values('admin-ficticio',$1)", [admin]);
const client = await one("insert into clients(name) values('Cliente Teste') returning id");
const other = await one("insert into clients(name) values('Outro Cliente Teste') returning id");
await db.query("insert into radar_team_private.confirmed_client_units values($1,'unidade piloto')", [client]);
const account = '00000000-0000-4000-8000-000000000011';
const setIdentity = async (oauth) => {
  await db.query("select set_config('test.user',$1,false)", [account]);
  await db.query("select set_config('test.claims',$1,false)", [JSON.stringify(oauth ? { client_id: 'client-demo' } : {})]);
};
const rpc = (name, params = []) => one(`select public.${name}(${params.map((_, i) => `$${i + 1}`).join(',')})`, params);
const upsert = (payload) => rpc('ramon_oauth_upsert_alert', [JSON.stringify(payload)]);
const privateQuery = async (sql, params = []) => {
  await db.exec('reset role');
  try { return await db.query(sql, params); }
  finally { await db.exec('set role authenticated'); }
};
const privateOne = async (sql, params = []) => Object.values((await privateQuery(sql, params)).rows[0])[0];
const today = await one('select current_date::text');
const event = {
  client_id: client, client_name: 'Cliente Teste', unit: 'Unidade Piloto', alert_type: 'vistoria',
  event_kind: 'vistoria_agendada', process_ref: 'TESTE-RAMON-000',
  summary: 'Vistoria agendada na unidade piloto.', original_date: today,
  status: 'Agendada', next_step: 'Conferir documentos antes da visita.', source_ref: 'evento-ficticio-001',
};

await db.exec('set role authenticated');
await setIdentity(false);
await assert.rejects(upsert(event), 'grant and OAuth claim required before any write');
assert.equal((await rpc('ramon_oauth_bind', ['admin-ficticio'])).ok, true);
await setIdentity(true);
const lookup = await rpc('ramon_oauth_lookup_clients', ['Cliente Teste']);
assert.equal(lookup.length, 2);
assert.deepEqual(lookup.find(c => c.client_id === client).units, ['unidade piloto']);

const first = await upsert(event);
assert.equal(first.outcome, 'created');
assert.equal(first.created, true);
assert.equal(first.review_state, 'published');
const repeat = await upsert(event);
assert.equal(repeat.outcome, 'already_existed');
assert.equal(repeat.id, first.id);
assert.equal(await privateOne('select count(*)::int from radar_team_private.client_alerts'), 1);
assert.equal(await privateOne('select count(*)::int from radar_team_private.client_alert_events'), 1,
  'replay cannot generate another alert or notification');

const changed = await upsert({ ...event, status: 'Confirmada' });
assert.equal(changed.outcome, 'updated');
assert.equal(changed.id, first.id);
const deadline = await one("select (current_date+5)::text");
const withDeadline = await upsert({ ...event, status: 'Confirmada', proven_deadline: deadline,
  deadline_evidence: 'Documento de teste confirmado.' });
assert.equal(withDeadline.outcome, 'updated');
assert.equal((await upsert({ ...event, status: 'Confirmada' })).outcome, 'already_existed');
assert.equal(await privateOne('select proven_deadline::text from radar_team_private.client_alerts where id=$1', [first.id]), deadline,
  'an incomplete resend cannot erase a proved deadline');
const rescheduled = await upsert({ ...event, event_kind: 'vistoria_remarcada', original_date: today,
  status: 'Remarcada', summary: 'Vistoria remarcada para nova data.' });
assert.equal(rescheduled.outcome, 'created');
assert.notEqual(rescheduled.id, first.id);

assert.equal((await upsert({ ...event, unit: 'Unidade não autorizada' })).error, 'unit_not_authorized');
assert.equal((await upsert({ ...event, client_id: other, client_name: 'Outro Cliente Teste' })).error, 'unit_not_authorized');
assert.equal((await upsert({ ...event, client_id: null })).error, 'client_not_authorized');
assert.equal((await upsert({ ...event, publish_public: true })).error, 'invalid_payload');
assert.equal((await upsert({ ...event, proven_deadline: today })).error, 'deadline_needs_evidence');
await db.exec('reset role');
const duplicateName = await one("insert into clients(name) values('Cliente Teste') returning id");
await db.exec('set role authenticated');
assert.equal((await upsert({ ...event, client_id: duplicateName })).error, 'ambiguous_client');
assert.equal(await privateOne('select count(*)::int from radar_team_private.client_alerts'), 2);

const author = await privateQuery('select integration_id,created_by_actor_id,updated_by_actor_id,notify from radar_team_private.client_alerts where id=$1', [first.id]);
assert.equal(author.rows[0].integration_id, 'ramon');
assert.equal(author.rows[0].created_by_actor_id, account);
assert.equal(author.rows[0].updated_by_actor_id, account);
assert.notEqual(author.rows[0].created_by_actor_id, admin, 'Ramon never impersonates the administrator');
const inbox = await rpc('radar_team_alert_inbox', ['admin-ficticio', 'unread', null, null, null, null, 0]);
assert.equal(inbox.ok, true);
assert.ok(inbox.alerts.some(alert => alert.id === first.id), 'the alert appears in the internal inbox');

await setIdentity(false);
assert.equal((await rpc('ramon_oauth_revoke')).enabled, false);
await setIdentity(true);
await assert.rejects(upsert(event), 'revocation blocks writes immediately');
await assert.rejects(rpc('ramon_oauth_lookup_clients', ['Cliente Teste']), 'revocation blocks reads immediately');
assert.equal(await privateOne('select count(*)::int from radar_team_private.client_alerts'), 2);
await db.close();
console.log('OK: consulta, autoria Ramon, criação, replay, remarcação, escopo e revogação em banco fictício.');
