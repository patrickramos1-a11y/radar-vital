// As consultas que as telas do Radar fazem, pelo MESMO supabase-js, contra o Worker + D1 em memória.
// Cobre o que o app usa (levantado em src/ em 06/12/2026): select de colunas, order, eq/neq/in,
// not is null, limit, single/maybeSingle, insert/update/delete com retorno, upsert por coluna
// única, listas (text[] → JSON), visões e as regras de acesso do papel anon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import worker from '../worker/index.js';
import { sha256Hex } from '../worker/rpc-pin.js';
import { sqliteD1 } from './d1-sqlite.mjs';

const ORIGIN = 'https://radar.test';
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function setup() {
  const db = sqliteD1({ triggers: false });
  const env = { DB: db, ASSETS: { fetch: async () => new Response('app') } };
  const fetcher = (input, init) => worker.fetch(new Request(input, init), env);
  const supabase = createClient(ORIGIN, 'radar-vital-cloudflare', { global: { fetch: fetcher }, auth: { persistSession: false, autoRefreshToken: false } });
  const run = (sql, ...args) => db.raw.prepare(sql).run(...args);
  run("INSERT INTO clients (id, name, initials, display_order) VALUES (?, 'Beta', 'BE', 2), (?, 'Alfa', 'AL', 1)", id(1), id(2));
  run("INSERT INTO collaborators (id, name, initials) VALUES (?, 'Ana', 'AN')", id(10));
  return { db, supabase, fetcher };
}

test('leitura: colunas, ordem, filtros e linha única', async () => {
  const { supabase } = setup();
  const list = await supabase.from('clients').select('id, name, initials').order('name');
  assert.equal(list.error, null);
  assert.deepEqual(list.data.map((row) => row.name), ['Alfa', 'Beta']);
  assert.deepEqual(Object.keys(list.data[0]), ['id', 'name', 'initials']);
  const desc = await supabase.from('clients').select('name').order('display_order', { ascending: false }).limit(1);
  assert.deepEqual(desc.data, [{ name: 'Beta' }]);
  const some = await supabase.from('clients').select('id').in('id', [id(1), id(99)]);
  assert.deepEqual(some.data, [{ id: id(1) }]);
  const other = await supabase.from('clients').select('name').neq('id', id(1));
  assert.deepEqual(other.data, [{ name: 'Alfa' }]);
  const one = await supabase.from('clients').select('*').eq('id', id(2)).single();
  assert.equal(one.data.name, 'Alfa');
  assert.equal(one.data.is_active, true); // booleano volta como booleano
  const none = await supabase.from('clients').select('*').eq('id', id(99)).maybeSingle();
  assert.equal(none.error, null);
  assert.equal(none.data, null);
});

test('escrita: insert/update/delete com retorno e listas em JSON', async () => {
  const { supabase } = setup();
  const created = await supabase.from('tasks').insert({ client_id: id(1), title: 'Nova', assigned_to: ['Ana'] }).select().single();
  assert.equal(created.error, null);
  assert.deepEqual(created.data.assigned_to, ['Ana']);
  assert.equal(created.data.completed, false);
  const changed = await supabase.from('tasks').update({ completed: true, completed_at: '2026-12-06T10:00:00+00:00' }).eq('id', created.data.id).select();
  assert.equal(changed.data[0].completed, true);
  const open = await supabase.from('tasks').select('id').eq('completed', false);
  assert.deepEqual(open.data, []);
  const comment = await supabase.from('client_comments').insert({ client_id: id(1), task_id: created.data.id, comment_text: 'oi', author_name: 'Ana' }).select('id').single();
  assert.equal(comment.error, null);
  const withTask = await supabase.from('client_comments').select('id, task_id').not('task_id', 'is', null);
  assert.deepEqual(withTask.data, [{ id: comment.data.id, task_id: created.data.id }]);
  const removed = await supabase.from('client_comments').delete().eq('id', comment.data.id);
  assert.equal(removed.error, null);
  assert.deepEqual((await supabase.from('client_comments').select('id')).data, []);
});

test('upsert pela coluna única (apelidos de PDF)', async () => {
  const { supabase } = setup();
  const first = await supabase.from('pdf_client_aliases').upsert({ alias_normalized: 'alfa ltda', client_id: id(1), created_by: 'Ana' }, { onConflict: 'alias_normalized' });
  assert.equal(first.error, null);
  const again = await supabase.from('pdf_client_aliases').upsert({ alias_normalized: 'alfa ltda', client_id: id(2), created_by: 'Ana' }, { onConflict: 'alias_normalized' });
  assert.equal(again.error, null);
  const rows = (await supabase.from('pdf_client_aliases').select('alias_normalized, client_id')).data;
  assert.deepEqual(rows, [{ alias_normalized: 'alfa ltda', client_id: id(2) }]);
});

test('regras de acesso do papel anon iguais às do Supabase', async () => {
  const { supabase, fetcher } = setup();
  // Visão: lê, não grava.
  const balances = await supabase.from('collaborator_star_balances').select('collaborator_name, balance');
  assert.deepEqual(balances.data, [{ collaborator_name: 'Ana', balance: 0 }]);
  const writeView = await supabase.from('challenge_summary').insert({ challenge_id: id(5) });
  assert.equal(writeView.error?.code, '42501');
  // Auditorias: só leitura (gravação vai pelas funções).
  assert.equal((await supabase.from('audits').select('id')).error, null);
  assert.equal((await supabase.from('audits').insert({ title: 'x' })).error?.code, '42501');
  // Tabela privada dos PINs: nem leitura.
  assert.equal((await supabase.from('radar_team_private_pin_accounts').select('*')).error?.code, '42501');
  // Tabela que não existe.
  assert.equal((await supabase.from('nao_existe').select('*')).error?.code, '42P01');
  // Login do Supabase não existe aqui: sem usuário.
  const auth = await fetcher(`${ORIGIN}/auth/v1/user`);
  assert.equal(auth.status, 401);
});

test('pessoas: papel, ativação, cadastro e exclusão exigem sessão de administrador', async () => {
  const { db, supabase } = setup();
  const run = (sql, ...args) => db.raw.prepare(sql).run(...args);
  const P = 'radar_team_private_';
  run("INSERT INTO collaborators (id, name, initials, role) VALUES (?, 'Chefe', 'CH', 'admin')", id(11));
  const tokens = { [id(10)]: 'a'.repeat(64), [id(11)]: 'b'.repeat(64) };
  for (const [who, token] of Object.entries(tokens)) {
    run(`INSERT INTO ${P}pin_accounts (collaborator_id) VALUES (?)`, who);
    run(`INSERT INTO ${P}sessions (token_hash, collaborator_id, expires_at) VALUES (?, ?, '2099-01-01T00:00:00+00:00')`, await sha256Hex(token), who);
  }
  const people = () => supabase.from('collaborators');
  const ana = () => db.raw.prepare('SELECT name, role, is_active, color FROM collaborators WHERE id = ?').get(id(10));
  const before = { ...ana() };
  const writes = (session) => [
    people().update({ role: 'admin' }).eq('id', id(10)),
    people().update({ color: '#000000', role: 'admin' }).eq('id', id(10)),
    people().update({ is_active: false }).eq('id', id(11)),
    people().update({ name: 'Patrick' }).eq('id', id(10)),
    people().insert({ name: 'Novo', initials: 'NO', role: 'admin' }),
    people().upsert({ id: id(10), name: 'Ana', initials: 'AN', role: 'admin' }),
    people().delete().eq('id', id(11)),
  ].map((query) => (session == null ? query : query.setHeader('x-radar-session', session)));
  for (const session of [null, '', 'f'.repeat(64), tokens[id(10)]]) {
    for (const query of writes(session)) {
      const { error, status } = await query;
      assert.equal(status, 403);
      assert.equal(error.code, '42501');
    }
  }
  assert.deepEqual({ ...ana() }, before);
  assert.equal(db.raw.prepare('SELECT count(*) AS n FROM collaborators').get().n, 2);

  assert.equal((await people().update({ color: '#123456', photo_url: null }).eq('id', id(10))).error, null);
  assert.equal(ana().color, '#123456');
  const admin = (query) => query.setHeader('x-radar-session', tokens[id(11)]);
  assert.equal((await admin(people().update({ role: 'admin', name: 'Ana B' }).eq('id', id(10)))).error, null);
  assert.equal(ana().role, 'admin');
  const created = await admin(people().insert({ name: 'Novo', initials: 'NO' }).select().single());
  assert.equal(created.data.role, 'colaborador');
  assert.equal((await admin(people().delete().eq('id', created.data.id))).error, null);
});
