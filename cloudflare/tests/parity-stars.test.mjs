// Equivalência das estrelas e avaliações de entregas (worker/rpc-stars.js) com o plpgsql original.
import test from 'node:test';
import assert from 'node:assert/strict';
import { twins, id, skip } from './twin.mjs';

const ANA = id(1);
const BRUNO = id(2);
const OFF = id(3);
const DELIV = id(20);
const DELIV2 = id(21);
const WON = id(30);
const LOST = id(31);

test('estrelas: manuais, iniciais, estorno, avaliações, recompensa de desafios e liquidação', { skip, timeout: 180000 }, async () => {
  const t = await twins();
  await t.seed('collaborators', [
    { id: ANA, name: 'Ana Souza', initials: 'AS' },
    { id: BRUNO, name: 'Bruno', initials: 'BR' },
    { id: OFF, name: 'Inativo', initials: 'IN', is_active: false },
  ]);
  await t.seed('deliverables', [
    { id: DELIV, name: 'Entrega 1', assigned_to: [' ana souza', 'BRUNO'], status: 'concluido', completed_at: '2026-11-01T00:00:00+00:00' },
    { id: DELIV2, name: 'Entrega 2', assigned_to: ['Ninguém'], status: 'concluido', completed_at: '2026-11-01T00:00:00+00:00' },
  ]);
  await t.seed('challenges', [
    { id: WON, title: 'ganho', success_criteria: 'x', status: 'won', resolved_at: '2026-11-01T00:00:00+00:00', reward_status: 'configured', reward_stars: 3, reward_superstars: 1 },
    { id: LOST, title: 'perdido', success_criteria: 'x', status: 'lost', resolved_at: '2026-11-01T00:00:00+00:00', penalty_stars: 2 },
  ]);
  await t.seed('challenge_participants', [
    { id: id(40), challenge_id: WON, collaborator_id: ANA },
    { id: id(41), challenge_id: LOST, collaborator_id: BRUNO },
  ]);

  // Erros de validação.
  await t.same('grant_manual_stars', { p_collaborator_id: ANA, p_amount: 0, p_reason: 'x' }, 'valor zero');
  await t.same('grant_manual_stars', { p_collaborator_id: ANA, p_amount: 5, p_reason: '  ' }, 'sem motivo');
  await t.same('grant_manual_stars', { p_collaborator_id: id(99), p_amount: 5, p_reason: 'x' }, 'pessoa inexistente');
  await t.same('grant_opening_stars', { p_collaborator_ids: [] }, 'lista vazia');
  await t.same('settle_star_balances', { p_collaborator_ids: [ANA], p_star_to_brl: -1 }, 'conversão negativa');
  await t.same('set_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: 'x', p_rating_type: 'nota' }, 'tipo inválido');
  await t.same('set_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: 'x', p_rating_type: 'star', p_value: 6 }, 'estrela fora da faixa');
  await t.same('set_deliverable_rating', { p_deliverable_id: id(98), p_rater_name: 'x', p_rating_type: 'star' }, 'entrega inexistente');

  // Mesmo pedido com o mesmo id não credita duas vezes.
  const request = id(50);
  await t.same('grant_manual_stars', { p_collaborator_id: ANA, p_amount: 7, p_reason: ' bom trabalho ', p_request_id: request, p_actor_name: 'Admin' }, 'prêmio');
  const again = await t.same('grant_manual_stars', { p_collaborator_id: ANA, p_amount: 7, p_reason: 'bom trabalho', p_request_id: request }, 'prêmio repetido');
  assert.equal(again.d1.result, null);
  await t.same('grant_manual_stars', { p_collaborator_id: BRUNO, p_amount: 2, p_reason: 'atraso', p_is_penalty: true, p_request_id: id(51) }, 'penalidade');
  const opening = await t.same('grant_opening_stars', { p_collaborator_ids: [ANA, BRUNO, OFF, ANA], p_amount: 100, p_batch_id: id(52) }, 'crédito inicial');
  assert.equal(opening.d1.result, 2);
  await t.same('grant_opening_stars', { p_collaborator_ids: [ANA], p_amount: 100, p_batch_id: id(52) }, 'crédito inicial repetido');

  // Avaliações: cria, troca (estorna e credita de novo), remove; entrega sem ninguém não credita.
  await t.same('set_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: 'Gestor', p_rating_type: 'star', p_value: 4 }, 'avaliação');
  await t.same('set_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: ' gestor ', p_rating_type: 'superstar' }, 'troca de avaliação');
  await t.same('set_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: 'Outro', p_rating_type: 'thumbs' }, 'joinha (sem estrela)');
  await t.same('set_deliverable_rating', { p_deliverable_id: DELIV2, p_rater_name: 'Gestor', p_rating_type: 'star', p_value: 5 }, 'entrega sem pessoa');
  await t.same('remove_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: 'GESTOR' }, 'remoção');
  await t.same('remove_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: 'ninguém' }, 'remoção sem avaliação');
  await t.same('set_deliverable_rating', { p_deliverable_id: DELIV, p_rater_name: 'Chefe', p_rating_type: 'star', p_value: 3 }, 'nova avaliação');
  const backfill = await t.same('backfill_star_sources', {}, 'reprocessar fontes');
  assert.deepEqual(backfill.d1.result, { ratings_checked: 3, challenges_checked: 2 });
  await t.same('backfill_star_sources', {}, 'reprocessar de novo (nada novo)');

  // Estorno do lançamento manual (procurado pela chave em cada banco).
  const key = `manual:${request}:${ANA}`;
  const ids = {
    pg: (await t.pg.query('select id from star_transactions where idempotency_key = $1', [key])).rows[0].id,
    d1: t.d1.raw.prepare('select id from star_transactions where idempotency_key = ?').get(key).id,
  };
  await t.same('reverse_star_transaction', (side) => ({ p_transaction_id: ids[side], p_reason: '' }), 'estorno sem motivo');
  await t.same('reverse_star_transaction', { p_transaction_id: id(97), p_reason: 'x' }, 'estorno inexistente');
  await t.same('reverse_star_transaction', (side) => ({ p_transaction_id: ids[side], p_reason: 'engano' }), 'estorno');
  await t.same('reverse_star_transaction', (side) => ({ p_transaction_id: ids[side], p_reason: 'engano' }), 'estorno repetido');

  await t.same('settle_star_balances', { p_collaborator_ids: [ANA, BRUNO, OFF], p_period_start: '2026-11-01', p_period_end: '2026-11-30', p_star_to_brl: 0.35, p_notes: ' novembro ', p_actor_name: 'Admin' }, 'liquidação');

  // Lançamentos: mesmos campos; do metadata, as mesmas chaves.
  const order = 'collaborator_id, transaction_type, amount, reason';
  const metaKeys = (row) => ({ ...row, m: Object.keys(JSON.parse(row.m)).sort().join(',') });
  const pgTx = (await t.pg.query(`select collaborator_id, amount, transaction_type, source_type, reason, created_by, metadata::text as m from star_transactions order by ${order}`)).rows.map(metaKeys);
  const d1Tx = t.d1.raw.prepare(`select collaborator_id, amount, transaction_type, source_type, reason, created_by, metadata as m from star_transactions order by ${order}`).all().map((row) => metaKeys({ ...row }));
  assert.deepEqual(d1Tx, pgTx, 'lançamentos');
  assert.ok(pgTx.length >= 10);
  await t.sameRows('star_settlements', 'created_at', 'period_start, period_end, star_to_brl, total_stars, total_brl, notes, created_by');
  await t.sameRows('star_settlement_items', 'collaborator_id', 'collaborator_id, balance_before, stars_settled, amount_brl, settlement_transaction_id is not null as has_tx');
  await t.sameRows('deliverable_ratings', 'rater_name', 'deliverable_id, rater_name, rating_type, value');
  await t.close();
});
