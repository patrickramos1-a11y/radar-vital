import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import worker from '../worker/index.js';
import { sqliteD1 } from './d1-sqlite.mjs';

const ADMIN = '00000000-0000-4000-8000-000000000001';
const USER = '00000000-0000-4000-8000-000000000002';

test('PIN: matrícula só com código privado, consumo único e redefinição administrativa', async () => {
  const db = sqliteD1({ triggers: false });
  db.raw.prepare("INSERT INTO collaborators (id, name, initials, role) VALUES (?, 'Admin', 'AD', 'admin'), (?, 'Ana', 'AN', 'colaborador')").run(ADMIN, USER);
  db.raw.prepare('INSERT INTO radar_team_private_pin_accounts (collaborator_id, pin_hash) VALUES (?, ?)').run(ADMIN, await bcrypt.hash('4826', 10));
  const env = { DB: db, ASSETS: { fetch: async () => new Response('app') } };
  const rpc = async (name, args) => {
    const response = await worker.fetch(new Request(`https://radar.test/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: 'radar-vital-cloudflare', 'content-type': 'application/json' }, body: JSON.stringify(args),
    }), env);
    assert.equal(response.status, 200, name);
    return response.json();
  };
  const state = () => rpc('radar_team_pin_enrollment_state', { p_collaborator: USER });
  const enter = (pin, code) => rpc('radar_team_pin_enter', { p_collaborator: USER, p_pin: pin, p_code: code });
  const token = (await rpc('radar_team_pin_enter', { p_collaborator: ADMIN, p_pin: '4826' })).token;
  assert.deepEqual(await state(), { can_create: false });
  assert.deepEqual(await enter('2580'), { ok: false });
  assert.deepEqual(await rpc('radar_team_pin_issue_enrollment', { p_token: 'f'.repeat(64), p_collaborator: USER }), { ok: false });
  const first = await rpc('radar_team_pin_issue_enrollment', { p_token: token, p_collaborator: USER });
  assert.match(first.code, /^[0-9a-f]{48}$/);
  assert.deepEqual(await state(), { can_create: true });
  assert.deepEqual(await enter('2580'), { ok: false });
  assert.deepEqual(await enter('2580', 'f'.repeat(48)), { ok: false });
  assert.deepEqual(await enter('2580', first.code), { ok: false }); // PIN novo tem de 6 a 8 números
  assert.equal((await enter('258036', first.code)).ok, true);
  assert.deepEqual(await state(), { can_create: false });
  assert.deepEqual(await enter('963714', first.code), { ok: false });
  assert.equal((await enter('258036')).ok, true);
  const reset = await rpc('radar_team_pin_issue_enrollment', { p_token: token, p_collaborator: USER });
  assert.match(reset.code, /^[0-9a-f]{48}$/);
  assert.notEqual(reset.code, first.code);
  assert.deepEqual(await enter('258036'), { ok: false });
  assert.equal((await enter('963714', reset.code)).ok, true);
});

test('PIN: tentativas simultâneas não furam o bloqueio', async () => {
  const db = sqliteD1({ triggers: false });
  db.raw.prepare("INSERT INTO collaborators (id, name, initials) VALUES (?, 'Ana', 'AN')").run(USER);
  db.raw.prepare('INSERT INTO radar_team_private_pin_accounts (collaborator_id, pin_hash) VALUES (?, ?)').run(USER, await bcrypt.hash('4826', 4));
  const env = { DB: db, ASSETS: { fetch: async () => new Response('app') } };
  const enter = async (pin) => (await worker.fetch(new Request('https://radar.test/rest/v1/rpc/radar_team_pin_enter', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_collaborator: USER, p_pin: pin }),
  }), env)).json();
  const account = () => ({ ...db.raw.prepare('SELECT failures, blocked_until FROM radar_team_private_pin_accounts').get() });
  assert.deepEqual(await enter('1357'), { ok: false });
  assert.equal((await enter('4826')).ok, true);
  assert.deepEqual(account(), { failures: 0, blocked_until: null });
  const guesses = [...Array.from({ length: 39 }, (_, i) => String(5100 + i)), '4826'];
  const answers = await Promise.all(guesses.map(enter));
  assert.equal(answers.some((answer) => answer.ok), false);
  assert.equal(account().failures, 5);
  assert.deepEqual(await enter('4826'), { ok: false, blocked: true });
  db.raw.prepare("UPDATE radar_team_private_pin_accounts SET blocked_until = '2020-01-01T00:00:00+00:00'").run();
  assert.equal((await enter('4826')).ok, true);
});
