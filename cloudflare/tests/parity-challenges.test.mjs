// Equivalência dos desafios (worker/rpc-challenges.js) com o plpgsql original.
import test from 'node:test';
import assert from 'node:assert/strict';
import { twins, id, skip, normalize } from './twin.mjs';

const ANA = id(1);
const BRUNO = id(2);
const OFF = id(3);
const CLIENT = id(10);
const TASK = id(60);
const FUTURE = '2099-01-01T12:00:00.000Z';
const PAST = '2026-01-01T12:00:00.000Z';

test('desafios: criar, aceitar, valor, recompensa, checklist, vencidos, resolver e apagar', { skip, timeout: 240000 }, async () => {
  const t = await twins();
  await t.seed('collaborators', [
    { id: ANA, name: 'Ana', initials: 'AN' }, { id: BRUNO, name: 'Bruno', initials: 'BR' }, { id: OFF, name: 'Inativo', initials: 'IN', is_active: false },
  ]);
  await t.seed('clients', [{ id: CLIENT, name: 'Cliente', initials: 'CL' }]);
  // Id criado em cada lado (sorteado): guardado por lado.
  const ids = {};
  const keep = (name, r) => { ids[name] = { pg: r.pg.result, d1: r.d1.result }; assert.equal(r.d1.ok, true, name); return r; };
  const of = (name) => (side) => ids[name][side];

  // Validações.
  const base = { p_title: 'Meta', p_description: ' ', p_success_criteria: 'Fazer', p_due_at: FUTURE, p_participant_ids: [ANA] };
  await t.same('create_challenge', { ...base, p_title: ' ' }, 'sem título');
  await t.same('create_challenge', { ...base, p_success_criteria: '' }, 'sem critério');
  await t.same('create_challenge', { ...base, p_due_at: null }, 'sem prazo');
  await t.same('create_challenge', { ...base, p_penalty_stars: -1 }, 'penalidade negativa');
  await t.same('create_challenge', { ...base, p_participant_ids: [] }, 'sem participante');
  await t.same('create_challenge', { ...base, p_participant_ids: [ANA, OFF] }, 'participante inativo');
  await t.same('create_universe_challenge', { p_title: 'x', p_challenge_kind: 'outro' }, 'tipo inválido');
  await t.same('create_universe_challenge', { p_title: 'x', p_completion_mode: 'livre' }, 'modo inválido');

  keep('meta', await t.same('create_challenge', { ...base, p_reward_superstars: 2, p_penalty_stars: 1, p_participant_ids: [ANA, BRUNO, ANA], p_client_id: CLIENT,
    p_items: [{ item_type: 'task', item_id: TASK }, { item_type: 'outro', item_id: TASK }, { item_type: 'task', item_id: '' }], p_actor_name: ' Admin ' }, 'criar'));
  keep('vencido', await t.same('create_challenge', { ...base, p_title: 'Vencido', p_due_at: PAST }, 'criar vencido'));
  keep('aberto', await t.same('create_universe_challenge', { p_title: ' Aberto ', p_expected_deliverable: 'Relatório', p_completion_mode: 'checklist' }, 'universo aberto'));
  keep('aceito', await t.same('create_universe_challenge', { p_title: 'Já aceito', p_participant_ids: [BRUNO], p_reward_superstars: 1 }, 'universo com participante'));
  keep('rascunho', await t.same('import_universe_challenge', { p_import_key: ' k1 ', p_title: 'Importado', p_status: 'draft' }, 'importar rascunho'));
  await t.same('import_universe_challenge', { p_import_key: 'k1', p_title: 'De novo' }, 'importar repetido').then((r) => assert.equal(r.d1.result, ids.rascunho.d1));
  keep('rascunho2', await t.same('import_universe_challenge', { p_import_key: 'k2', p_title: 'Outro rascunho', p_status: 'draft' }, 'importar outro'));
  await t.same('import_universe_challenge', { p_import_key: ' ', p_title: 'x' }, 'importar sem chave');

  await t.same('accept_universe_challenge', (s) => ({ p_challenge_id: of('aceito')(s), p_collaborator_id: ANA }), 'aceitar não aberto');
  await t.same('accept_universe_challenge', (s) => ({ p_challenge_id: of('aberto')(s), p_collaborator_id: ANA }), 'aceitar');

  // Pedido de valor → recusa → pedido → recompensa configurada (revisa os pedidos).
  await t.same('request_challenge_value', (s) => ({ p_challenge_id: of('rascunho')(s), p_collaborator_id: ANA, p_justification: ' ' }), 'pedido sem justificativa');
  await t.same('request_challenge_value', (s) => ({ p_challenge_id: of('rascunho')(s), p_collaborator_id: OFF, p_justification: 'x' }), 'pedido de inativo');
  keep('pedido', await t.same('request_challenge_value', (s) => ({ p_challenge_id: of('rascunho')(s), p_collaborator_id: ANA, p_justification: ' vale muito ' }), 'pedido'));
  await t.same('review_challenge_value_request', (s) => ({ p_request_id: of('pedido')(s), p_status: 'x' }), 'revisão inválida');
  await t.same('review_challenge_value_request', (s) => ({ p_request_id: of('pedido')(s), p_status: 'declined', p_admin_note: ' não ' }), 'recusar pedido');
  await t.same('request_challenge_value', (s) => ({ p_challenge_id: of('rascunho')(s), p_collaborator_id: BRUNO, p_justification: 'de novo' }), 'pedido 2');
  await t.same('configure_challenge_reward', (s) => ({ p_challenge_ids: [of('rascunho')(s)], p_reward_stars: 5, p_reward_superstars: 1, p_note: 'ok' }), 'configurar recompensa');
  await t.same('request_challenge_value', (s) => ({ p_challenge_id: of('rascunho')(s), p_collaborator_id: ANA, p_justification: 'x' }), 'pedido depois de decidido');
  await t.same('configure_challenge_reward', { p_challenge_ids: [] }, 'configurar sem desafios');
  await t.same('configure_challenge_reward', (s) => ({ p_challenge_ids: [of('aberto')(s)], p_reward_status: 'x' }), 'status inválido');
  await t.same('approve_challenge_as_unrewarded', (s) => ({ p_challenge_id: of('rascunho2')(s) }), 'aprovar sem prêmio');
  await t.same('approve_challenge_as_unrewarded', (s) => ({ p_challenge_id: of('rascunho2')(s) }), 'aprovar de novo');

  // Checklist e edição.
  await t.same('replace_challenge_completion_conditions', (s) => ({ p_challenge_id: of('aberto')(s), p_conditions: [{ title: ' ' }] }), 'checklist vazio');
  await t.same('replace_challenge_completion_conditions', (s) => ({ p_challenge_id: of('aberto')(s), p_conditions: [{ title: ' Passo 1 ' }, { title: '' }, { title: 'Passo 2', is_required: false }] }), 'checklist');
  const condition = async (side) => side === 'pg'
    ? (await t.pg.query("select id from challenge_completion_conditions where title = 'Passo 1'")).rows[0].id
    : t.d1.raw.prepare("select id from challenge_completion_conditions where title = 'Passo 1'").get().id;
  ids.passo = { pg: await condition('pg'), d1: await condition('d1') };
  await t.same('set_challenge_completion_condition', (s) => ({ p_condition_id: of('passo')(s), p_completed: true, p_actor_name: 'Ana' }), 'marcar passo');
  await t.same('set_challenge_completion_condition', (s) => ({ p_condition_id: of('passo')(s), p_completed: false }), 'desmarcar passo');
  await t.same('set_challenge_completion_condition', { p_condition_id: id(99), p_completed: true }, 'passo inexistente');
  await t.same('update_universe_challenge', (s) => ({ p_challenge_id: of('aberto')(s), p_title: 'Aberto editado', p_completion_mode: 'guidance', p_due_at: FUTURE }), 'editar para orientação (limpa checklist)');
  await t.same('update_universe_challenge', (s) => ({ p_challenge_id: of('aberto')(s), p_title: '' }), 'editar sem título');

  // Vencidos e resolução.
  assert.equal((await t.same('refresh_overdue_challenges', { p_actor_name: 'Robô' }, 'vencidos')).d1.result, 1);
  await t.same('resolve_challenge', (s) => ({ p_challenge_id: of('meta')(s), p_outcome: 'empate' }), 'resultado inválido');
  await t.same('resolve_challenge', (s) => ({ p_challenge_id: of('rascunho2')(s), p_outcome: 'won' }), 'resolver aberto');
  await t.same('resolve_challenge', (s) => ({ p_challenge_id: of('meta')(s), p_outcome: 'won', p_resolution_notes: ' feito ' }), 'ganhar');
  await t.same('resolve_challenge', (s) => ({ p_challenge_id: of('meta')(s), p_outcome: 'won' }), 'ganhar de novo');
  await t.same('resolve_challenge', (s) => ({ p_challenge_id: of('meta')(s), p_outcome: 'lost' }), 'perder depois de ganhar');
  await t.same('resolve_challenge', (s) => ({ p_challenge_id: of('vencido')(s), p_outcome: 'lost' }), 'perder');
  assert.equal((await t.same('delete_universe_challenges', (s) => ({ p_challenge_ids: [of('aceito')(s), id(99)] }), 'apagar')).d1.result, 1);

  // Estado final.
  const cols = 'title, description, success_criteria, client_id, status, reward_superstars, reward_stars, penalty_stars, reward_status, created_by, resolved_by, resolution_notes, challenge_kind, expected_deliverable, completion_mode, import_key, reward_configured_by, resolved_at is not null as resolved, reward_configured_at is not null as configured, due_at is not null as has_due';
  await t.sameRows('challenges', 'title', cols);
  await t.sameRows('challenge_participants', 'collaborator_id', 'collaborator_id');
  await t.sameRows('challenge_items', 'item_id', 'item_type, item_id');
  await t.sameRows('challenge_value_requests', 'justification', 'collaborator_id, justification, status, admin_note, reviewed_by');
  await t.sameRows('challenge_completion_conditions', 'title', 'title, sort_order, is_required');
  const events = async () => {
    const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
    const order = 'action_type, actor_user_id';
    const pgRows = (await t.pg.query(`select action_type, actor_user_id, before_data, after_data from challenge_events order by ${order}`)).rows;
    const d1Rows = t.d1.raw.prepare(`select action_type, actor_user_id, before_data, after_data from challenge_events order by ${order}`).all();
    const shape = (rows) => normalize(rows.map((row) => ({ ...row, before_data: parse(row.before_data), after_data: parse(row.after_data) })))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return { pg: shape(pgRows), d1: shape(d1Rows) };
  };
  const ev = await events();
  assert.deepEqual(ev.d1, ev.pg, 'registros dos desafios');
  assert.ok(ev.pg.length >= 20);
  await t.sameRows('star_transactions', 'collaborator_id, amount', 'collaborator_id, amount, transaction_type, source_type, reason');
  await t.close();
});
