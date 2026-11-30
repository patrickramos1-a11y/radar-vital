// Fictitious data only. Run: bun supabase/tests/ramon_alerts/test.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const db = new PGlite();
const asSuper = async (fn) => { await db.exec('reset role'); const r = await fn(); await db.exec('set role service_role'); return r; };
const v = async (sql, params) => Object.values((await db.query(sql, params)).rows[0] || {})[0];
await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create table public.clients(id uuid primary key default gen_random_uuid(), name text not null, is_active boolean not null default true, client_type text not null default 'AC', municipios text[]);
  create table public.collaborators(id uuid primary key default gen_random_uuid(), name text not null, role text not null default 'colaborador', is_active boolean not null default true);
  create table public.client_collaborator_assignments(client_id uuid, collaborator_id uuid);
  create schema radar_team_private;
  -- test stub: the token is the collaborator id
  create function radar_team_private.session_collaborator(p_token text) returns uuid language sql as $$ select p_token::uuid $$;
`);
await db.exec(readFileSync(new URL('../../migrations/20261130210000_ramon_client_alerts.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../../migrations/20261130211000_ramon_alert_safety.sql', import.meta.url), 'utf8'));
await db.exec(readFileSync(new URL('../../migrations/20261130212000_ramon_private_authorization.sql', import.meta.url), 'utf8'));
const today = new Date().toISOString().slice(0,10);
const after = (n) => new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const A = await v(`insert into clients(name,municipios) values ('Cliente Ficticio Alfa','{"Manaus - AM"}') returning id`);
const B = await v(`insert into clients(name,municipios) values ('Cliente Ficticio Beta','{"Belém - PA"}') returning id`);
const OFF = await v(`insert into clients(name,is_active) values ('Cliente Ficticio Inativo',false) returning id`);
const admin = await v(`insert into collaborators(name,role) values ('Admin Teste','admin') returning id`);
const userB = await v(`insert into collaborators(name) values ('Colab Beta') returning id`);
await db.query('insert into radar_team_private.alert_admins values ($1)', [admin]);
await db.query('insert into radar_team_private.alert_client_access values ($1,$2)', [B,userB]);
await db.query(`insert into client_collaborator_assignments values ($1,$2)`, [B, userB]);
await db.query(`insert into radar_team_private.confirmed_client_units values ($1,'instalacao alfa')`, [A]);

await db.exec('set role service_role');
const up = async (o) => (await db.query('select public.ramon_upsert_alert($1::jsonb) r', [JSON.stringify(o)])).rows[0].r;
const base = { client_id: A, client_name: 'cliente ficticio alfa', unit: 'Instalação Alfa', alert_type: 'vistoria', event_kind: 'vistoria_agendada',
  process_ref: 'PROC-TESTE-001', summary: 'Vistoria fictícia agendada.', original_date: today, status: 'Agendada', next_step: 'Preparar documentos', source_ref: 'teste-1' };

assert.equal((await up({ ...base, client_id: B })).error, 'client_mismatch', 'wrong client refused');
assert.equal((await up({ ...base, client_id: OFF, client_name: 'Cliente Ficticio Inativo' })).error, 'client_inactive', 'inactive refused');
assert.equal((await up({ ...base, client_id: null, client_name: 'Cliente Ficticio Inativo' })).error, 'client_inactive', 'inactive by name refused');
assert.equal((await up({ ...base, summary: 'ver https://mail.google.com/x' })).error, 'private_data_not_allowed');
assert.equal((await up({ ...base, alert_type: 'licenca' })).error, 'invalid_alert_type');
const first = await up(base);
assert.equal(first.created, true); assert.equal(first.review_state, 'published');
const again = await up({ ...base, source_ref: 'teste-1-resposta' });
assert.equal(again.created, false, 'resend does not duplicate'); assert.equal(again.id, first.id);
const later = await up({ ...base, event_kind: 'vistoria_realizada', status: 'Realizada', original_date: after(2) });
assert.equal(later.created, true, 'distinct event preserved');
const old = await up({ ...base, event_kind: 'vistoria_remarcada', status: 'Remarcada', original_date: after(-2) });
assert.equal(old.historical, true, 'older event enters as history');
assert.equal(await asSuper(() => v(`select notify from radar_team_private.client_alerts where id=$1`, [old.id])), false);
assert.equal(await asSuper(() => v(`select is_historical from radar_team_private.client_alerts where id=$1`, [first.id])), true);
assert.equal(await asSuper(() => v(`select is_historical from radar_team_private.client_alerts where id=$1`, [later.id])), false, 'newest stays current');
const prot = await up({ ...base, alert_type: 'protocolo', event_kind: 'protocolo', status: 'Protocolado', original_date: after(3) });
assert.notEqual(prot.id, later.id, 'protocol is not an emission');
assert.equal((await up({ ...base, unit: 'Cidade Errada', process_ref: 'PROC-2' })).review_state, 'in_review', 'unconfirmed unit held');
assert.equal((await up({ ...base, client_id: null, process_ref: 'PROC-3' })).review_state, 'in_review', 'unconfirmed client held');
assert.equal((await db.query(`select public.ramon_lookup_clients('inativo') r`)).rows[0].r.length, 0, 'lookup hides inactive');
await db.exec('reset role');

await db.exec('set role anon');
await assert.rejects(db.query(`select public.ramon_upsert_alert('{}'::jsonb)`), 'anon cannot publish');
await assert.rejects(db.query(`select * from radar_team_private.client_alerts`), 'anon cannot read table');
const read = async (t) => (await db.query('select public.radar_team_client_alerts_read($1) r', [t])).rows[0].r;
assert.equal((await read(userB)).alerts.length, 0, 'unassigned profile does not see other client');
await db.exec('reset role');
await db.query("update collaborators set role='admin' where id=$1",[userB]);
await db.query('insert into client_collaborator_assignments values ($1,$2)',[A,userB]);
await db.exec('set role anon');
assert.equal((await read(userB)).alerts.length,0,'public role/assignment cannot grant private alert access');
assert.ok((await read(admin)).alerts.length >= 6, 'admin sees all');
assert.equal((await db.query('select public.radar_team_client_alert_review($1,$2,$3) r', [userB, first.id, 'discard'])).rows[0].r.ok, false);
assert.equal((await db.query('select public.radar_team_client_alert_review($1,$2,$3) r', [userB, first.id, 'confirm_unit'])).rows[0].r.ok, false);
await db.exec('reset role');
assert.ok(await v('select count(*)::int from radar_team_private.client_alert_events') >= 7, 'audit retained');
await db.exec("update radar_team_private.integrations set enabled=false where id='ramon'");
await db.exec('set role service_role');
assert.equal((await up(base)).error, 'integration_disabled', 'revocation blocks writing');
assert.equal((await db.query(`select public.ramon_lookup_clients('alfa') r`)).rows[0].r.length,0, 'revocation blocks reading');
console.log('OK: todos os cenários fictícios passaram.');
