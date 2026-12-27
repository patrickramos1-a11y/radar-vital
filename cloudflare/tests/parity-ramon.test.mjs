// Equivalência da integração do Ramon (worker/rpc-ramon.js pela rota /functions/v1/ramon-alerts)
// com as funções plpgsql originais, chamadas como a função do Supabase fazia (chave de serviço).
import test from 'node:test';
import assert from 'node:assert/strict';
import { twins, id, skip, normalize } from './twin.mjs';
import { makeContext } from '../worker/access.js';
import { ramonUpsertAlert } from '../worker/rpc-ramon.js';

const TOKEN = 'r'.repeat(40);
const CLIENT = id(10);
const OLD = id(11);
const AV = id(12);
const MISSING = id(99);
const BOT = id(20);

test('Ramon: busca de clientes e gravação de alertas', { skip, timeout: 180000 }, async () => {
  const t = await twins({ RADAR_GMAIL_AUTOMATION_TOKEN: TOKEN });
  const route = (path, init = {}) => t.fetch(`https://radar.test/functions/v1/ramon-alerts${path}`, {
    ...init, headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json', ...(init.headers || {}) },
  });
  const pgCall = async (fn, arg) => (await t.pg.query(`select public.${fn}($1${fn === 'ramon_upsert_alert' ? '::jsonb' : ''}) as r`, [fn === 'ramon_upsert_alert' ? JSON.stringify(arg) : arg])).rows[0].r;
  const ctx = Object.assign(makeContext(t.d1, { userId: null }), { env: {}, actorId: BOT, executor: 'gmail_projetos' });
  const ids = { pg: [], d1: [] };
  // O Worker exige a origem (source_ref) e a usa como chave do evento; o Postgres montava a chave pelos campos.
  const withSource = (p) => ({ source_ref: [p.process_ref, p.event_kind, p.original_date].join('|').toLowerCase(), ...p });
  const upsert = async (input, label) => {
    const p = withSource(input);
    const pg = await pgCall('ramon_upsert_alert', p);
    // A rota barra antes o que foge do formato (400); o resto chega à função, que é a comparada.
    const d1 = await ramonUpsertAlert(ctx, { p });
    if (pg.id) { ids.pg.push(pg.id); ids.d1.push(d1.id); }
    // id é sorteado em cada lado: compara o resto.
    const strip = ({ id: _id, ...rest }) => rest;
    assert.deepEqual(normalize(strip(d1)), normalize(strip(pg)), label);
    return { pg, d1 };
  };
  const lookup = async (q, label) => {
    const pg = await pgCall('ramon_lookup_clients', q);
    const d1 = await (await route(`/clients?q=${encodeURIComponent(q)}`)).json();
    assert.deepEqual(normalize(d1.clients), normalize(pg), label);
    return d1.clients;
  };

  await t.seed('clients', [
    { id: CLIENT, name: 'Cliente Ação', initials: 'CA', client_type: 'AC', municipios: ['Matriz', 'Belém - PA'] },
    { id: OLD, name: 'Antigo', initials: 'AN', client_type: 'AC', is_active: false },
    { id: AV, name: 'Cliente AV', initials: 'AV', client_type: 'AV' },
  ]);
  await t.pg.query('delete from radar_team_private.integrations'); // a migração já semeia o Ramon no Postgres
  await t.seed('radar_team_private_integrations', [{ id: 'ramon', label: 'Ramon (ChatGPT)' }]);
  await t.seed('radar_team_private_confirmed_client_units', [{ client_id: CLIENT, unit_normalized: 'matriz' }]);

  await t.seed('collaborators', [{ id: BOT, name: 'Robô', initials: 'RB' }]);

  // Rota: token, concessão revogável (só existe no D1) e corpo.
  assert.equal((await route('/clients?q=cli')).status, 403, 'token certo, sem concessão');
  t.d1.raw.prepare("INSERT INTO radar_team_private_automation_grants (executor, collaborator_id) VALUES ('gmail_projetos', ?)").run(BOT);
  assert.equal((await t.fetch('https://radar.test/functions/v1/ramon-alerts/clients?q=cli')).status, 401, 'sem token');
  assert.equal((await route('/alerts', { method: 'POST', body: '{"x":1}' })).status, 400, 'corpo fora do formato');
  assert.equal((await t.fetch('https://radar.test/functions/v1/ramon-alerts/openapi.json')).status, 200, 'openapi aberto');

  assert.equal((await lookup('cliente acao', 'busca sem acento')).length, 1);
  await lookup('CLI', 'busca curta em maiúsculas');
  await lookup('antigo', 'inativo não aparece');

  const base = {
    client_id: CLIENT, client_name: 'Cliente Ação', unit: 'Matriz', alert_type: 'vistoria', event_kind: 'Vistoria_Agendada',
    process_ref: 'PROC 1', summary: 'Vistoria marcada', original_date: '2027-03-10', status: 'agendada', next_step: 'Preparar documentos',
  };
  await upsert({ ...base, original_date: '2027-02-30' }, 'data impossível');
  await upsert({ ...base, summary: '' }, 'campo vazio');
  await upsert({ ...base, proven_deadline: '2027-04-01' }, 'prazo sem evidência');
  await upsert({ ...base, summary: 'ver https://x.com' }, 'link no resumo');
  await upsert({ ...base, next_step: 'ligar (91) 98888-7777' }, 'telefone');
  await upsert({ ...base, summary: 'mandar a fulano@ramos.com' }, 'e-mail');
  await upsert({ ...base, client_id: MISSING }, 'cliente inexistente');
  await upsert({ ...base, client_id: OLD, client_name: 'Antigo' }, 'cliente inativo');
  await upsert({ ...base, client_name: 'Outro Nome' }, 'nome diferente do cliente');
  await upsert({ ...base, client_id: null, client_name: 'antigo' }, 'sem id, nome de inativo');
  await upsert({ ...base, alert_type: 'outro' }, 'tipo inválido');
  // Cliente AV: o gatilho recusa nos dois (a função do Supabase devolvia 500, internal_error).
  await assert.rejects(pgCall('ramon_upsert_alert', { ...base, client_id: AV, client_name: 'Cliente AV' }), /client_not_active_ac/);
  assert.equal((await route('/alerts', { method: 'POST', body: JSON.stringify({ ...base, summary: '' }) })).status, 400, 'rota: resumo vazio');
  assert.equal((await route('/alerts', { method: 'POST', body: JSON.stringify(base) })).status, 400, 'rota: sem origem');
  const ok = await route('/alerts', { method: 'POST', body: JSON.stringify(withSource({ ...base, process_ref: 'PROC 0' })) });
  assert.deepEqual([ok.status, (await ok.json()).review_state], [200, 'published'], 'rota: grava');
  await t.pg.query('select public.ramon_upsert_alert($1::jsonb)', [JSON.stringify(withSource({ ...base, process_ref: 'PROC 0' }))]);
  const av = await route('/alerts', { method: 'POST', body: JSON.stringify(withSource({ ...base, client_id: AV, client_name: 'Cliente AV' })) });
  assert.deepEqual([av.status, await av.json()], [500, { error: 'internal_error' }], 'cliente AV');

  assert.equal((await upsert(base, 'publicado')).pg.review_state, 'published');
  assert.equal((await upsert({ ...base, status: 'confirmada' }, 'mesmo evento: atualiza')).pg.created, false);
  assert.equal((await upsert({ ...base, original_date: '2027-01-05', event_kind: 'vistoria_remarcada' }, 'evento mais antigo')).pg.historical, true);
  await upsert({ ...base, original_date: '2027-05-20', event_kind: 'vistoria_realizada' }, 'evento mais novo marca os antigos');
  await upsert({ ...base, unit: 'Belém', process_ref: 'PROC 2' }, 'unidade do cadastro, não confirmada');
  await upsert({ ...base, unit: 'Ananindeua', process_ref: 'PROC 3' }, 'unidade fora do cadastro');
  await upsert({ ...base, client_id: null, client_name: 'Cliente Novo', process_ref: 'PROC 4' }, 'cliente não confirmado');
  await upsert({ ...base, process_ref: 'PROC 5', original_date: '2025-01-01', historical: true }, 'histórico pedido, data passada');
  await upsert({ ...base, process_ref: 'PROC 7', original_date: '2027-02-01' }, 'processo 7: primeiro');
  await upsert({ ...base, process_ref: 'PROC 7', original_date: '2027-03-01', event_kind: 'outro', historical: true }, 'histórico mais novo não marca o antigo');
  await upsert({ ...base, process_ref: 'PROC 8', original_date: '2027-02-01' }, 'processo 8: primeiro');
  await upsert({ ...base, process_ref: 'PROC 8', original_date: '2027-02-01', event_kind: 'outro' }, 'mesma data, outro evento');
  await upsert({ ...base, process_ref: 'PROC 6', proven_deadline: '2027-06-01', deadline_evidence: 'Ofício 12' }, 'prazo com evidência');

  const cols = 'client_id, client_name_reported, unit, process_ref, alert_type, event_kind, summary, original_date, status, proven_deadline, deadline_evidence, next_step, source_ref, review_state, review_reason, is_historical, notify';
  await t.sameRows('radar_team_private_client_alerts', 'source_ref', cols, 'alertas gravados');
  const events = await t.sameRows('radar_team_private_client_alert_events', 'operation, (before_data is not null)', 'operation, (before_data is not null) as had_before', 'eventos de auditoria');
  assert.ok(events.length > 0);
  assert.equal((await t.rows('radar_team_private_integrations', 'id', 'last_used_at is not null as used')).d1[0].used, 1, 'uso registrado');

  await t.pg.query("update radar_team_private.integrations set enabled = false where id = 'ramon'");
  t.d1.raw.prepare("update radar_team_private_integrations set enabled = 0 where id = 'ramon'").run();
  await upsert({ ...base, process_ref: 'PROC 9' }, 'integração desligada');
  assert.deepEqual(await lookup('cliente', 'busca com integração desligada'), []);
  await t.close();
});
