// Estrelas: lançamentos, estornos, liquidação e avaliações de entregas (traduzidos de plpgsql).
// Fonte: public.insert_star_transaction, grant_manual_stars, grant_opening_stars,
// reverse_star_transaction, settle_star_balances, backfill_star_sources,
// credit_deliverable_rating, reverse_active_rating_transactions, set/remove_deliverable_rating,
// record_challenge_resolution_transactions. Conferidas em tests/parity-stars.test.mjs.
// Cada função monta a lista de comandos e grava tudo num ctx.db.batch (atômico, como a
// transação da função no Postgres).
import { raise, uuid, money, fromDb } from './core.js';

// btrim/lower do Postgres (btrim tira só espaços; lower vale para letras acentuadas).
export const btrim = (text) => String(text ?? '').replace(/^ +| +$/g, '');
export const sameName = (a, b) => btrim(a).toLowerCase() === btrim(b).toLowerCase();
const actor = (name) => btrim(name ?? '') || 'Sistema';

// insert_star_transaction: devolve { id, stmt } ou null (valor zero ou chave já usada).
// `pending` guarda as chaves já usadas neste mesmo lote.
export async function starTx(ctx, pending, { collaboratorId, amount, type, sourceType = null, sourceId = null, reason, key, metadata = {}, reverses = null, settlementId = null, actorName }) {
  if (amount === 0) return null;
  if (pending.has(key) || (await ctx.first('SELECT 1 AS ok FROM star_transactions WHERE idempotency_key = ?', key))) return null;
  pending.add(key);
  const id = uuid();
  return {
    id,
    stmt: ctx.stmt(`INSERT INTO star_transactions (id, collaborator_id, amount, transaction_type, source_type, source_id, reason, created_by,
      reverses_transaction_id, settlement_id, idempotency_key, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, collaboratorId, amount, type, sourceType, sourceId, reason, actor(actorName), reverses, settlementId, key, JSON.stringify(metadata ?? {})),
  };
}
const run = async (ctx, statements) => { if (statements.length) await ctx.db.batch(statements); };

async function grantManualStars(ctx, { p_collaborator_id, p_amount, p_reason, p_is_penalty = false, p_request_id = uuid(), p_actor_name = 'Sistema' }) {
  if (p_amount <= 0) throw raise('Manual star amount must be positive');
  if (btrim(p_reason ?? '').length === 0) throw raise('A reason is required');
  if (!(await ctx.first('SELECT 1 AS ok FROM collaborators WHERE id = ?', p_collaborator_id))) throw raise('Collaborator not found');
  const tx = await starTx(ctx, new Set(), {
    collaboratorId: p_collaborator_id, amount: p_is_penalty ? -p_amount : p_amount, type: p_is_penalty ? 'manual_penalty' : 'manual_award',
    sourceType: 'manual', reason: btrim(p_reason), key: `manual:${p_request_id}:${p_collaborator_id}`,
    metadata: { request_id: p_request_id, is_penalty: p_is_penalty }, actorName: p_actor_name,
  });
  await run(ctx, tx ? [tx.stmt] : []);
  return tx?.id ?? null;
}

async function grantOpeningStars(ctx, { p_collaborator_ids, p_amount = 500, p_reason = 'Credito inicial', p_batch_id = uuid(), p_actor_name = 'Sistema' }) {
  if (p_amount <= 0) throw raise('Opening credit must be positive');
  if (!Array.isArray(p_collaborator_ids) || p_collaborator_ids.length === 0) throw raise('Select at least one collaborator');
  const people = await ctx.all(`SELECT DISTINCT id FROM collaborators WHERE id IN (SELECT value FROM json_each(?)) AND is_active = 1`, JSON.stringify(p_collaborator_ids));
  const pending = new Set();
  const statements = [];
  for (const { id } of people) {
    const tx = await starTx(ctx, pending, {
      collaboratorId: id, amount: p_amount, type: 'opening_grant', sourceType: 'opening_batch', reason: btrim(p_reason ?? 'Credito inicial'),
      key: `opening:${p_batch_id}:${id}`, metadata: { batch_id: p_batch_id }, actorName: p_actor_name,
    });
    if (tx) statements.push(tx.stmt);
  }
  await run(ctx, statements);
  return statements.length;
}

async function reverseStarTransaction(ctx, { p_transaction_id, p_reason, p_actor_name = 'Sistema' }) {
  if (btrim(p_reason ?? '').length === 0) throw raise('A reversal reason is required');
  const original = await ctx.first('SELECT * FROM star_transactions WHERE id = ?', p_transaction_id);
  if (!original) throw raise('Transaction not found');
  if (original.transaction_type === 'reversal') throw raise('A reversal cannot be reversed directly');
  if (await ctx.first('SELECT 1 AS ok FROM star_transactions WHERE reverses_transaction_id = ?', p_transaction_id)) throw raise('Transaction has already been reversed');
  const tx = await starTx(ctx, new Set(), {
    collaboratorId: original.collaborator_id, amount: -original.amount, type: 'reversal', sourceType: original.source_type, sourceId: original.source_id,
    reason: btrim(p_reason), key: `reversal:${original.id}`, metadata: { original_transaction_id: original.id }, reverses: original.id, actorName: p_actor_name,
  });
  await run(ctx, tx ? [tx.stmt] : []);
  return tx?.id ?? null;
}

async function settleStarBalances(ctx, { p_collaborator_ids, p_period_start = null, p_period_end = null, p_star_to_brl = null, p_notes = null, p_actor_name = 'Sistema' }) {
  if (!Array.isArray(p_collaborator_ids) || p_collaborator_ids.length === 0) throw raise('Select at least one collaborator');
  const rate = p_star_to_brl == null ? null : Number(p_star_to_brl);
  if (rate != null && rate < 0) throw raise('Star conversion must be positive');
  const settlementId = uuid();
  const statements = [ctx.stmt(`INSERT INTO star_settlements (id, period_start, period_end, star_to_brl, notes, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
    settlementId, p_period_start, p_period_end, rate, btrim(p_notes ?? '') || null, actor(p_actor_name))];
  const people = await ctx.all(`SELECT c.id, coalesce((SELECT sum(amount) FROM star_transactions t WHERE t.collaborator_id = c.id), 0) AS balance
    FROM collaborators c WHERE c.id IN (SELECT value FROM json_each(?))`, JSON.stringify(p_collaborator_ids));
  const pending = new Set();
  let totalStars = 0;
  let totalBrl = 0;
  for (const { id, balance } of people) {
    const cash = rate == null || balance <= 0 ? 0 : money(balance * rate);
    const tx = await starTx(ctx, pending, {
      collaboratorId: id, amount: -balance, type: 'settlement', sourceType: 'settlement', sourceId: settlementId, reason: 'Liquidacao do saldo de estrelas',
      key: `settlement:${settlementId}:${id}`, metadata: { balance_before: balance, star_to_brl: rate, cash_value: cash }, settlementId, actorName: p_actor_name,
    });
    if (tx) statements.push(tx.stmt);
    statements.push(ctx.stmt(`INSERT INTO star_settlement_items (id, settlement_id, collaborator_id, balance_before, stars_settled, amount_brl, settlement_transaction_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, uuid(), settlementId, id, balance, balance, cash, tx?.id ?? null));
    totalStars += balance;
    totalBrl = money(totalBrl + cash);
  }
  statements.push(ctx.stmt('UPDATE star_settlements SET total_stars = ?, total_brl = ? WHERE id = ?', totalStars, totalBrl, settlementId));
  await run(ctx, statements);
  return settlementId;
}

// credit_deliverable_rating: comandos para creditar quem fez a entrega.
async function creditRating(ctx, pending, rating, version, actorName) {
  const deliverable = fromDb('deliverables', await ctx.first('SELECT id, assigned_to FROM deliverables WHERE id = ?', rating.deliverable_id));
  if (!deliverable) throw raise('Deliverable not found');
  const stars = rating.rating_type === 'thumbs' ? 0 : rating.rating_type === 'superstar' ? 10 : Math.max(1, Math.min(5, rating.value));
  if (stars === 0) return [];
  const people = await ctx.all('SELECT id, name FROM collaborators');
  const statements = [];
  for (const person of people.filter((p) => (deliverable.assigned_to || []).some((name) => sameName(name, p.name)))) {
    const tx = await starTx(ctx, pending, {
      collaboratorId: person.id, amount: stars, type: 'deliverable_reward', sourceType: 'deliverable_rating', sourceId: rating.id, reason: 'Avaliacao de entregavel',
      key: `deliverable-rating:${rating.id}:${version}:${person.id}`,
      metadata: { deliverable_id: rating.deliverable_id, rating_type: rating.rating_type, rating_value: rating.value, rating_version: version }, actorName,
    });
    if (tx) statements.push(tx.stmt);
  }
  return statements;
}

// reverse_active_rating_transactions: estorna os créditos ainda não estornados da avaliação.
async function reverseRating(ctx, pending, ratingId, reason, actorName) {
  const active = await ctx.all(`SELECT t.* FROM star_transactions t WHERE t.source_type = 'deliverable_rating' AND t.source_id = ? AND t.transaction_type = 'deliverable_reward'
    AND NOT EXISTS (SELECT 1 FROM star_transactions r WHERE r.reverses_transaction_id = t.id)`, ratingId);
  const statements = [];
  for (const original of active) {
    const tx = await starTx(ctx, pending, {
      collaboratorId: original.collaborator_id, amount: -original.amount, type: 'reversal', sourceType: 'deliverable_rating', sourceId: ratingId, reason,
      key: `deliverable-rating-reversal:${original.id}`, metadata: { reversed_transaction_id: original.id }, reverses: original.id, actorName,
    });
    if (tx) statements.push(tx.stmt);
  }
  return statements;
}

const findRating = async (ctx, deliverableId, raterName) =>
  (await ctx.all('SELECT * FROM deliverable_ratings WHERE deliverable_id = ?', deliverableId)).find((row) => sameName(row.rater_name, raterName)) ?? null;

async function setDeliverableRating(ctx, { p_deliverable_id, p_rater_name, p_rating_type, p_value = 1, p_actor_name = 'Sistema' }) {
  if (!['thumbs', 'star', 'superstar'].includes(p_rating_type)) throw raise('Invalid rating type');
  if (p_rating_type === 'star' && (p_value < 1 || p_value > 5)) throw raise('Star rating must be between 1 and 5');
  if (!(await ctx.first('SELECT 1 AS ok FROM deliverables WHERE id = ?', p_deliverable_id))) throw raise('Deliverable not found');
  const version = uuid();
  const value = p_rating_type === 'superstar' ? 10 : p_value;
  const existing = await findRating(ctx, p_deliverable_id, p_rater_name);
  const pending = new Set();
  const statements = [];
  let ratingId;
  if (existing) {
    ratingId = existing.id;
    statements.push(...(await reverseRating(ctx, pending, existing.id, 'Estorno por atualizacao da avaliacao do entregavel', p_actor_name)));
    statements.push(ctx.stmt('UPDATE deliverable_ratings SET rater_name = ?, rating_type = ?, value = ?, star_transaction_version = ? WHERE id = ?',
      btrim(p_rater_name), p_rating_type, value, version, ratingId));
  } else {
    ratingId = uuid();
    statements.push(ctx.stmt('INSERT INTO deliverable_ratings (id, deliverable_id, rater_name, rating_type, value, star_transaction_version) VALUES (?, ?, ?, ?, ?, ?)',
      ratingId, p_deliverable_id, btrim(p_rater_name), p_rating_type, value, version));
  }
  statements.push(...(await creditRating(ctx, pending, { id: ratingId, deliverable_id: p_deliverable_id, rating_type: p_rating_type, value }, version, p_actor_name)));
  await run(ctx, statements);
  return ratingId;
}

async function removeDeliverableRating(ctx, { p_deliverable_id, p_rater_name, p_actor_name = 'Sistema' }) {
  const rating = await findRating(ctx, p_deliverable_id, p_rater_name);
  if (!rating) return undefined;
  const statements = await reverseRating(ctx, new Set(), rating.id, 'Estorno por remocao da avaliacao do entregavel', p_actor_name);
  statements.push(ctx.stmt('DELETE FROM deliverable_ratings WHERE id = ?', rating.id));
  await run(ctx, statements);
  return undefined;
}

// record_challenge_resolution_transactions: prêmio ou penalidade integral para cada participante.
export async function challengeResolutionTx(ctx, pending, challengeId, actorName) {
  const challenge = await ctx.first('SELECT * FROM challenges WHERE id = ?', challengeId);
  if (!challenge || !['won', 'lost'].includes(challenge.status)) return [];
  const amount = challenge.status === 'won' && challenge.reward_status === 'configured'
    ? (challenge.reward_stars ?? 0) + (challenge.reward_superstars ?? 0) * 10
    : -(challenge.penalty_stars ?? 0);
  if (amount === 0) return [];
  const won = challenge.status === 'won';
  const statements = [];
  for (const { collaborator_id: who } of await ctx.all('SELECT collaborator_id FROM challenge_participants WHERE challenge_id = ?', challengeId)) {
    const tx = await starTx(ctx, pending, {
      collaboratorId: who, amount, type: won ? 'challenge_reward' : 'challenge_penalty', sourceType: 'challenge', sourceId: challenge.id,
      reason: won ? 'Recompensa por desafio cumprido' : 'Penalidade por desafio nao cumprido', key: `challenge:${challenge.id}:${challenge.status}:${who}`,
      metadata: { reward_stars: challenge.reward_stars, reward_superstars: challenge.reward_superstars, penalty_stars: challenge.penalty_stars, integral_per_participant: true },
      actorName,
    });
    if (tx) statements.push(tx.stmt);
  }
  return statements;
}

async function backfillStarSources(ctx, { p_actor_name = 'Sistema' } = {}) {
  const pending = new Set();
  const statements = [];
  const ratings = await ctx.all('SELECT * FROM deliverable_ratings');
  for (const rating of ratings) {
    const version = rating.star_transaction_version ?? uuid();
    if (rating.star_transaction_version == null) statements.push(ctx.stmt('UPDATE deliverable_ratings SET star_transaction_version = ? WHERE id = ? AND star_transaction_version IS NULL', version, rating.id));
    statements.push(...(await creditRating(ctx, pending, rating, version, p_actor_name)));
  }
  const challenges = await ctx.all("SELECT id FROM challenges WHERE status IN ('won', 'lost')");
  for (const { id } of challenges) statements.push(...(await challengeResolutionTx(ctx, pending, id, p_actor_name)));
  await run(ctx, statements);
  return { ratings_checked: ratings.length, challenges_checked: challenges.length };
}

export const STAR_RPC = {
  grant_manual_stars: grantManualStars,
  grant_opening_stars: grantOpeningStars,
  reverse_star_transaction: reverseStarTransaction,
  settle_star_balances: settleStarBalances,
  backfill_star_sources: backfillStarSources,
  set_deliverable_rating: setDeliverableRating,
  remove_deliverable_rating: removeDeliverableRating,
};
