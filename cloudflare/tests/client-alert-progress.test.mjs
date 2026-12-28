import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteD1 } from './d1-sqlite.mjs';
import { PIN_RPC, sha256Hex } from '../worker/rpc-pin.js';
import { ramonUpsertAlert } from '../worker/rpc-ramon.js';

const P = 'radar_team_private_';
const tokens = Object.fromEntries(['a', 'b', 'c', 'd'].map((x) => [x, x.repeat(64)]));
async function setup(t) {
  const db = sqliteD1();
  t.after(() => db.raw.close());
  const stmt = (sql, ...args) => db.prepare(sql).bind(...args);
  const ctx = { db, env: {}, stmt, first: (sql, ...args) => stmt(sql, ...args).first(),
    all: async (sql, ...args) => (await stmt(sql, ...args).all()).results };
  const run = (sql, ...args) => stmt(sql, ...args).run();
  for (const who of Object.keys(tokens)) {
    await run("INSERT INTO collaborators (id,name,initials,role) VALUES (?,?, 'TT', ?)", who, who, who === 'd' ? 'admin' : 'colaborador');
    await run(`INSERT INTO ${P}pin_accounts (collaborator_id) VALUES (?)`, who);
    await run(`INSERT INTO ${P}sessions (token_hash, collaborator_id, expires_at) VALUES (?, ?, '2099-01-01T00:00:00+00:00')`, await sha256Hex(tokens[who]), who);
  }
  for (const id of ['local', 'other', 'inactive']) {
    await run("INSERT INTO clients (id,name,initials,is_active) VALUES (?,?, 'TT', ?)", id, id, id === 'inactive' ? 0 : 1);
  }
  await run(`INSERT INTO ${P}alert_admins (collaborator_id) VALUES ('c')`);
  for (const who of ['a','b']) {
    for (const id of ['local','inactive']) await run(`INSERT INTO ${P}alert_client_access (client_id,collaborator_id) VALUES (?,?)`, id, who);
  }
  await run(`INSERT INTO ${P}integrations (id,label) VALUES ('fixture','Fixture')`);
  for (const [id, client, state, type] of [
    ['old','local','published','vistoria'], ['cross','other','published','auto_infracao'],
    ['review','local','in_review','notificacao'], ['disabled','inactive','published','emissao'],
  ]) {
    await run(`INSERT INTO ${P}client_alerts (id,integration_id,event_key,client_id,client_name_reported,unit,process_ref,alert_type,event_kind,
      summary,original_date,status,next_step,review_state,is_historical,notify)
      VALUES (?,'fixture',?,?,?,'Unidade fictícia','P-01',?,'teste','Exemplo','2026-01-01','Origem','Conferir',?,1,0)`, id,id,client,client,type,state);
  }
  const progress = (who, action, id='old') => PIN_RPC.radar_team_client_alerts_progress(ctx, { p_token: tokens[who], p_action: action, p_alert_id: id });
  const read = async (who, id='old') => (await PIN_RPC.radar_team_client_alerts_read(ctx, { p_token: tokens[who] })).alerts.find((a) => a.id === id);
  const events = () => ctx.all(`SELECT action,collaborator_id FROM ${P}client_alert_progress_events ORDER BY id`);
  const source = () => ctx.first(`SELECT * FROM ${P}client_alerts WHERE id='old'`);
  return { ctx, progress, read, events, run, source };
}

test('mark read/unread is private and idempotent', async (t) => {
  const { progress, read, events } = await setup(t);
  const marked = await progress('a','read');
  assert.equal(marked.ok,true);
  assert.ok(marked.read_at);
  assert.equal((await progress('a','read')).read_at,marked.read_at);
  assert.equal((await read('a')).read_at,marked.read_at);
  assert.equal((await read('b')).read_at,null);
  await progress('a','unread');
  await progress('a','unread');
  assert.equal((await read('a')).read_at,null);
  assert.deepEqual(await events(), [{action:'read',collaborator_id:'a'},{action:'unread',collaborator_id:'a'}]);
});

test('shared pin and completion: completing clears pin and preserves original alert', async (t) => {
  const { progress, read, events, source } = await setup(t);
  const before = await source();
  const pin = await progress('a','pin');
  assert.ok(pin.pinned_at);
  assert.equal((await progress('b','pin')).pinned_at,pin.pinned_at);
  const complete = await progress('b','complete');
  assert.ok(complete.completed_at);
  assert.equal(complete.pinned_at,null);
  assert.equal((await read('a')).completed_at,complete.completed_at);
  assert.equal((await progress('a','complete')).completed_at,complete.completed_at);
  assert.deepEqual(await progress('a','pin'), {ok:false,error:'already_completed'});
  assert.equal((await progress('c','reopen')).completed_at,null);
  assert.equal((await read('b')).pinned_at,null);
  await progress('a','pin');
  await progress('b','unpin');
  assert.deepEqual((await events()).map((e) => e.action),['pin','complete','reopen','pin','unpin']);
  assert.deepEqual(await source(),before);
});

test('cross-client, generic admin, review, inactive and revoked session are blocked; auto_infracao works', async (t) => {
  const { progress, read, events, run } = await setup(t);
  for (const id of ['cross','review','disabled','missing']) assert.deepEqual(await progress('a','pin',id),{ok:false,error:'not_found'});
  assert.deepEqual(await progress('d','pin'),{ok:false,error:'not_found'});
  assert.deepEqual(await progress('z','pin'),{ok:false,error:'forbidden'});
  assert.deepEqual(await progress('a','bad'),{ok:false,error:'invalid_action'});
  assert.deepEqual(await events(),[]);
  assert.equal((await read('a','disabled')).can_update_progress,false);
  assert.equal((await read('c','review')).can_update_progress,false);
  assert.equal((await read('c','cross')).alert_type,'auto_infracao');
  assert.equal((await progress('c','pin','cross')).ok,true);
  await run(`DELETE FROM ${P}alert_client_access WHERE collaborator_id='a'`);
  assert.deepEqual(await progress('a','complete'),{ok:false,error:'not_found'});
  await run(`UPDATE ${P}pin_accounts SET enabled=0 WHERE collaborator_id='c'`);
  assert.deepEqual(await progress('c','unpin','cross'),{ok:false,error:'forbidden'});
});

test('Ramon: new date or deadline reopens a completed alert; same data keeps it completed', async (t) => {
  const { ctx, progress, read, events, run } = await setup(t);
  const client = '00000000-0000-4000-8000-000000000010';
  await run("INSERT INTO clients (id,name,initials) VALUES (?, 'Fictício', 'TT')", client);
  await run(`INSERT INTO ${P}integrations (id,label) VALUES ('ramon','Ramon') ON CONFLICT DO NOTHING`);
  const ramon = Object.assign({}, ctx, { actorId: 'b', executor: 'gmail_projetos' });
  const send = (extra) => ramonUpsertAlert(ramon, { p: { client_id: client, client_name: 'Fictício', unit: '', process_ref: 'P-9', alert_type: 'vistoria',
    event_kind: 'vistoria', summary: 'Exemplo', original_date: '2027-01-10', status: 'Aberto', next_step: 'Conferir', source_ref: 'fonte-9', ...extra } });
  const { ok, id } = await send();
  assert.equal(ok, true);
  await progress('c', 'complete', id);
  assert.equal((await send({ summary: 'Só o texto mudou' })).id, id);
  assert.ok((await read('c', id)).completed_at);
  await send({ proven_deadline: '2027-01-20', deadline_evidence: 'Documento fictício' });
  assert.equal((await read('c', id)).completed_at, null);
  await progress('c', 'complete', id);
  await send({ original_date: '2027-01-12' });
  assert.equal((await read('c', id)).completed_at, null);
  assert.deepEqual((await events()).map((e) => [e.action, e.collaborator_id]), [['complete', 'c'], ['reopen', 'b'], ['complete', 'c'], ['reopen', 'b']]);
});
