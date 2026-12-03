import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { approvalDigest, createGmailReader, createRadarConnector, prepareAlerts, reviewSelected, scanGmail, submitApproved } from '../../../scripts/ramon-gmail/flow.mjs';
import { example, fixture, mailbox, policy, approvedTools } from '../../../scripts/ramon-gmail/demo.mjs';

const db = new PGlite();
const one = async (sql, params = []) => Object.values((await db.query(sql, params)).rows[0])[0];
const migration = (name, path) => db.exec(readFileSync(new URL(`${path}/${name}.sql`, import.meta.url), 'utf8'));
try {
  await db.exec(`
   create role anon; create role authenticated; create role service_role;
   create schema auth;
   create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user',true),'')::uuid $$;
   create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.claims',true),''),'{}')::jsonb $$;
   grant usage on schema auth to authenticated;
   create table public.clients(id uuid primary key default gen_random_uuid(),name text not null,is_active boolean not null default true,client_type text not null default 'AC',municipios text[]);
   create table public.collaborators(id uuid primary key default gen_random_uuid(),name text not null,role text not null default 'colaborador',is_active boolean not null default true);
   create table public.client_collaborator_assignments(client_id uuid,collaborator_id uuid);
   create schema radar_team_private;
   create function radar_team_private.session_collaborator(p_token text) returns uuid language sql as $$ select nullif(p_token,'')::uuid $$;
  `);
  for (const name of ['20261130210000_ramon_client_alerts', '20261130211000_ramon_alert_safety', '20261130212000_ramon_private_authorization']) {
    await migration(name, '../../migrations');
  }
  for (const name of ['0024_ramon_private_oauth_authorization', '0026_radar_alert_receipts']) await migration(name, '../../../drizzle/migrations');
  const admin = await one("insert into collaborators(name,role) values('Admin fictício','admin') returning id");
  await db.query('insert into radar_team_private.alert_admins values($1)', [admin]);
  const clientId = await one("insert into clients(name) values('Cliente Teste') returning id");
  await db.query("insert into radar_team_private.confirmed_client_units values($1,'unidade piloto'),($1,'unidade fluvial')", [clientId]);
  await db.query("select set_config('test.user',$1,false)", ['00000000-0000-4000-8000-000000000001']);
  await db.exec('set role authenticated');
  assert.equal((await one('select public.ramon_oauth_bind($1)', [admin])).ok, true);
  await db.query("select set_config('test.claims',$1,false)", [JSON.stringify({ client_id: 'oauth-ficticio' })]);
  const sqlUpsert = payload => one('select public.ramon_oauth_upsert_alert($1::jsonb)', [JSON.stringify(payload)]);
  const existing = await sqlUpsert({
    client_id: clientId, client_name: example.clientName, unit: example.unit, alert_type: 'vistoria',
    event_kind: example.kind, process_ref: example.processRef, summary: 'Registro anterior.',
    original_date: example.originalDate, status: 'Agendada', next_step: 'Conferir', proven_deadline: '2026-12-12',
    deadline_evidence: 'Documento oficial fictício.',
  });
  assert.equal(existing.created, true);
  await db.exec('reset role');
  await migration('0027_ramon_alert_unit_identity', '../../../drizzle/migrations');
  await db.exec('set role authenticated');

  const mails = [fixture, { ...fixture, id: 'demo-b' }];
  const reader = createGmailReader(async (name, args) => {
    if (name === 'gmail_get_profile') return { email: mailbox };
    if (name === 'gmail_search_emails') return { emails: mails };
    if (name === 'gmail_batch_read_email') return { responses: mails.filter(x => args.message_ids.includes(x.id)) };
    throw new Error('unexpected_gmail_tool');
  }, 'mailbox-demo');
  const radar = createRadarConnector({ tools: approvedTools, callTool: async (name, args) => {
    if (name === 'ramon_lookup_clients') return { clients: await one('select public.ramon_oauth_lookup_clients($1)', [args.query]) };
    if (name === 'ramon_upsert_alert') return sqlUpsert(args);
    throw new Error('unexpected_radar_tool');
  } });
  const scan = await scanGmail(reader, { expectedEmail: mailbox, after: 1796112000 });
  const facts = await reviewSelected(reader, scan, mails.map(x => x.id), async mail => mail.id === 'demo-a' ? [example] : [
    { ...example, unit: 'Unidade Fluvial' },
    { ...example, unit: 'Unidade Fluvial', kind: 'vistoria_remarcada', scheduledFor: '2026-12-11' },
  ]);
  const plan = await prepareAlerts(scan, facts, radar, policy);
  const approval = { enabled: true, approvedDigests: plan.ready.map(approvalDigest) };
  assert.equal((await submitApproved(plan, radar)).status, 'preview');
  const first = await submitApproved(plan, radar, approval);
  const again = await submitApproved(plan, radar, approval);
  assert.equal(first.status, 'confirmed');
  assert.deepEqual(first.sent.map(x => x.created), [false, true, true]);
  assert.equal(first.sent[0].radarId, existing.id);
  assert.equal(new Set(first.sent.map(x => x.radarId)).size, 3);
  assert.deepEqual(again.sent.map(x => x.radarId), first.sent.map(x => x.radarId));
  assert.ok(again.sent.every(x => !x.created));
  const conflict = await prepareAlerts(scan, [{ ...example, messageId: 'demo-b', unit: 'Unidade Fluvial', scheduledFor: '2026-12-10' }], radar, policy);
  assert.equal((await submitApproved(conflict, radar, { enabled: true, approvedDigests: conflict.ready.map(approvalDigest) })).status, 'write_unconfirmed');

  const history = await prepareAlerts(scan, [{ ...example, messageId: 'demo-a', kind: 'auto_lavrado',
    evidence: 'documento_oficial', originalDate: '2026-11-23', processRef: 'AUTO-FICTICIO' }], radar, { ...policy, mode: 'backfill' });
  const archive = await submitApproved(history, radar, { enabled: true, approvedDigests: history.ready.map(approvalDigest) });
  assert.equal(archive.sent[0].historical, true);
  await db.exec('reset role');
  const rows = (await db.query('select id,unit,event_kind,proven_deadline::text,summary,notify,is_historical from radar_team_private.client_alerts')).rows;
  assert.equal(rows.length, 4);
  assert.equal(rows.find(row => row.id === existing.id).proven_deadline, '2026-12-12');
  assert.match(rows.find(row => row.id === first.sent[1].radarId).summary, /2026-12-09/);
  assert.equal(rows.find(row => row.id === archive.sent[0].radarId).notify, false);
  console.log('OK: Gmail fictício → triagem → OAuth simulado → PostgreSQL isolado; 2 unidades, reenvio, remarcação, conflito, prazo e histórico.');
} finally {
  await db.close();
}
