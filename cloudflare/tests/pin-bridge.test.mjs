// Ponte do PIN (onda 6): quem ainda não tem conta de PIN no D1 tem o PIN conferido no Supabase
// antigo (aqui simulado) e passa a entrar só pelo D1. Supabase fora do ar nunca cadastra PIN novo.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { sqliteD1 } from './d1-sqlite.mjs';

const ANA = '00000000-0000-4000-8000-000000000010';
const LEGACY = 'https://antigo.supabase.test';

function setup(legacy) {
  const db = sqliteD1({ triggers: false });
  db.raw.prepare("INSERT INTO collaborators (id, name, initials) VALUES (?, 'Ana', 'AN')").run(ANA);
  const env = { DB: db, ASSETS: { fetch: async () => new Response('app') }, LEGACY_SUPABASE_URL: LEGACY, LEGACY_SUPABASE_KEY: 'chave-publica' };
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith(LEGACY)) return realFetch(input, init);
    calls.push({ fn: url.split('/rpc/')[1], body: JSON.parse(init.body) });
    return legacy(url.split('/rpc/')[1], JSON.parse(init.body));
  };
  const enter = async (pin) => (await worker.fetch(new Request('https://radar.test/rest/v1/rpc/radar_team_pin_enter', {
    method: 'POST', headers: { apikey: 'radar-vital-cloudflare', 'content-type': 'application/json' }, body: JSON.stringify({ p_collaborator: ANA, p_pin: pin }),
  }), env)).json();
const enrollmentState = async () => (await worker.fetch(new Request('https://radar.test/rest/v1/rpc/radar_team_pin_enrollment_state', {
method: 'POST', headers: { apikey: 'radar-vital-cloudflare', 'content-type': 'application/json' }, body: JSON.stringify({ p_collaborator: ANA }),
}), env)).json();
  const account = () => db.raw.prepare('SELECT * FROM radar_team_private_pin_accounts WHERE collaborator_id = ?').get(ANA);
return { enter, enrollmentState, account, calls, restore: () => { globalThis.fetch = realFetch; } };
}

const json = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

test('PIN antigo certo: confere no Supabase uma vez, depois só no D1', async () => {
  const t = setup((fn, body) => (fn === 'radar_team_pin_enter' ? json(body.p_pin === '2580' ? { ok: true, token: 'x'.repeat(64) } : { ok: false, blocked: false }) : json(null)));
  try {
    const first = await t.enter('2580');
    assert.equal(first.ok, true);
    assert.match(first.token, /^[0-9a-f]{64}$/);
    assert.deepEqual(t.calls.map((c) => c.fn), ['radar_team_pin_enter', 'radar_team_pin_exit']); // fecha a sessão aberta lá
    assert.ok(t.account().pin_hash.startsWith('$2'));
    assert.equal((await t.enter('2580')).ok, true);
    assert.equal((await t.enter('9999')).ok, false); // errado: agora conta no D1, sem perguntar ao Supabase
    assert.equal(t.calls.length, 2);
    assert.equal(t.account().failures, 1);
  } finally { t.restore(); }
});

test('PIN antigo errado ou bloqueado: nega e não cria conta no D1', async () => {
  const t = setup(() => json({ ok: false, blocked: true }));
  try {
    assert.deepEqual(await t.enter('2580'), { ok: false, blocked: true });
    assert.equal(t.account(), undefined);
  } finally { t.restore(); }
});

test('Supabase fora do ar: nega, nunca vira primeiro acesso', async () => {
  const t = setup(() => { throw new Error('rede'); });
  try {
assert.deepEqual(await t.enrollmentState(), { can_create: false });
    assert.deepEqual(await t.enter('2580'), { ok: false });
    assert.equal(t.account(), undefined);
  } finally { t.restore(); }
  const t2 = setup(() => new Response('erro', { status: 503 }));
  try {
    assert.deepEqual(await t2.enter('2580'), { ok: false });
    assert.equal(t2.account(), undefined);
  } finally { t2.restore(); }
});
