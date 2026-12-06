// Desafios (traduzidos de plpgsql): criar, aceitar, resolver, valor, checklist e Universo Ramos.
// Fonte: public.create_challenge, create/import/update/delete_universe_challenge(s),
// accept_universe_challenge, resolve_challenge, refresh_overdue_challenges,
// configure_challenge_reward, approve_challenge_as_unrewarded, request_challenge_value,
// review_challenge_value_request, replace/clear_challenge_completion_conditions,
// set_challenge_completion_condition; gatilhos set_initial_challenge_reward_status (INSERT)
// e touch_challenge_updated_at (UPDATE) aplicados aqui. Conferidas em tests/parity-challenges.test.mjs.
import { raise, uuid, nowTs, fromDb } from './core.js';
import { btrim, challengeResolutionTx } from './rpc-stars.js';

const actor = (name) => btrim(name ?? '') || 'Sistema';
const blankToNull = (text) => btrim(text ?? '') || null;
const KINDS = ['sector', 'project', 'company', 'individual_goal', 'company_general'];
const MODES = ['guidance', 'checklist', 'mixed'];
// timestamptz vindo do app → forma do Postgres (UTC, "+00:00").
const tsIn = (value) => (value == null ? null : new Date(value).toISOString().replace('Z', '+00:00'));

const getChallenge = async (ctx, id) => fromDb('challenges', await ctx.first('SELECT * FROM challenges WHERE id = ?', id));
const event = (ctx, challengeId, actorName, action, before = null, after = null) =>
  ctx.stmt('INSERT INTO challenge_events (id, challenge_id, actor_user_id, action_type, before_data, after_data) VALUES (?, ?, ?, ?, ?, ?)',
    uuid(), challengeId, actor(actorName), action, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after));

// INSERT em challenges com o gatilho set_initial_challenge_reward_status.
function insertChallenge(ctx, row) {
  const next = { reward_status: 'unpriced', reward_stars: 0, reward_superstars: 0, penalty_stars: 0, ...row };
  if (next.reward_status === 'unpriced' && (next.reward_stars > 0 || next.reward_superstars > 0 || next.penalty_stars > 0)) {
    next.reward_status = 'configured';
    next.reward_configured_at = next.reward_configured_at ?? nowTs();
  }
  const columns = Object.keys(next);
  return ctx.stmt(`INSERT INTO challenges (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, ...columns.map((c) => next[c]));
}
// UPDATE em challenges com o gatilho touch_challenge_updated_at.
function updateChallenge(ctx, id, changes, now = nowTs()) {
  const next = { ...changes, updated_at: now };
  const columns = Object.keys(next);
  return ctx.stmt(`UPDATE challenges SET ${columns.map((c) => `"${c}" = ?`).join(', ')} WHERE id = ?`, ...columns.map((c) => next[c]), id);
}
const participantsStmt = (ctx, challengeId, ids) => [...new Set(ids)].map((who) =>
  ctx.stmt('INSERT INTO challenge_participants (id, challenge_id, collaborator_id) VALUES (?, ?, ?) ON CONFLICT (challenge_id, collaborator_id) DO NOTHING', uuid(), challengeId, who));

async function createChallenge(ctx, { p_title, p_description, p_success_criteria, p_client_id = null, p_due_at = null, p_reward_superstars = 0, p_penalty_stars = 0, p_participant_ids = [], p_items = [], p_actor_name = 'Sistema' }) {
  if (btrim(p_title ?? '').length === 0) throw raise('Challenge title is required');
  if (btrim(p_success_criteria ?? '').length === 0) throw raise('Challenge success criteria are required');
  if (p_due_at == null) throw raise('Challenge due date is required');
  if ((p_reward_superstars ?? 0) < 0 || (p_penalty_stars ?? 0) < 0) throw raise('Challenge rewards and penalties cannot be negative');
  const ids = [...new Set(p_participant_ids ?? [])];
  if (ids.length === 0) throw raise('At least one challenge participant is required');
  const active = await ctx.first('SELECT count(*) AS n FROM collaborators WHERE id IN (SELECT value FROM json_each(?)) AND is_active = 1', JSON.stringify(ids));
  if (active.n !== ids.length) throw raise('Every challenge participant must be an active collaborator');
  const id = uuid();
  const items = (p_items ?? []).filter((item) => ['task', 'priority', 'deliverable'].includes(item?.item_type) && item?.item_id != null && item.item_id !== '');
  await ctx.db.batch([
    insertChallenge(ctx, { id, title: btrim(p_title), description: blankToNull(p_description), success_criteria: btrim(p_success_criteria), client_id: p_client_id,
      status: 'active', due_at: tsIn(p_due_at), reward_superstars: p_reward_superstars ?? 0, penalty_stars: p_penalty_stars ?? 0, created_by: actor(p_actor_name) }),
    ...participantsStmt(ctx, id, ids),
    ...items.map((item) => ctx.stmt('INSERT INTO challenge_items (id, challenge_id, item_type, item_id) VALUES (?, ?, ?, ?) ON CONFLICT (challenge_id, item_type, item_id) DO NOTHING',
      uuid(), id, item.item_type, String(item.item_id).toLowerCase())),
    event(ctx, id, p_actor_name, 'challenge_created', null, { participant_count: ids.length, reward_superstars: p_reward_superstars ?? 0, penalty_stars: p_penalty_stars ?? 0 }),
  ]);
  return id;
}

function universeInsert(ctx, args) {
  const { p_title, p_description = null, p_success_criteria = null, p_client_id = null, p_challenge_kind = 'company_general', p_expected_deliverable = null,
    p_evidence_requirements = null, p_due_at = null, p_reward_superstars = 0, p_penalty_stars = 0, p_participant_ids = [], p_actor_name = 'Sistema', p_completion_mode = 'guidance' } = args;
  if (btrim(p_title ?? '').length === 0) throw raise('Challenge title is required');
  if ((p_reward_superstars ?? 0) < 0 || (p_penalty_stars ?? 0) < 0) throw raise('Challenge rewards and penalties cannot be negative');
  if (!KINDS.includes(p_challenge_kind)) throw raise('Invalid challenge kind');
  const mode = p_completion_mode ?? 'guidance';
  if (!MODES.includes(mode)) throw raise('Invalid completion mode');
  const participants = p_participant_ids ?? [];
  const status = participants.length === 0 ? 'open' : 'accepted';
  const id = uuid();
  return {
    id,
    statements: [
      insertChallenge(ctx, { id, title: btrim(p_title), description: blankToNull(p_description), success_criteria: blankToNull(p_success_criteria) ?? 'Validacao administrativa',
        client_id: p_client_id, challenge_kind: p_challenge_kind, expected_deliverable: blankToNull(p_expected_deliverable), evidence_requirements: blankToNull(p_evidence_requirements),
        status, due_at: tsIn(p_due_at), reward_superstars: p_reward_superstars ?? 0, penalty_stars: p_penalty_stars ?? 0, created_by: actor(p_actor_name), completion_mode: mode }),
      ...participantsStmt(ctx, id, participants),
      event(ctx, id, p_actor_name, 'universe_challenge_created', null, { status, challenge_kind: p_challenge_kind, completion_mode: mode }),
    ],
  };
}

async function createUniverseChallenge(ctx, args) {
  const { id, statements } = universeInsert(ctx, args);
  await ctx.db.batch(statements);
  return id;
}

async function importUniverseChallenge(ctx, args) {
  const { p_import_key, p_status = 'open', p_participant_ids = [] } = args;
  if (btrim(p_import_key ?? '').length === 0) throw raise('Import key is required');
  const existing = await ctx.first('SELECT id FROM challenges WHERE import_key = ?', btrim(p_import_key));
  if (existing) return existing.id;
  const { id, statements } = universeInsert(ctx, args);
  const status = p_status === 'draft' ? 'draft' : p_status === 'accepted' && (p_participant_ids ?? []).length > 0 ? 'accepted' : null;
  statements.push(updateChallenge(ctx, id, status ? { import_key: btrim(p_import_key), status } : { import_key: btrim(p_import_key) }));
  await ctx.db.batch(statements);
  return id;
}

// clear_challenge_completion_conditions: comandos para apagar o checklist (com registro).
async function clearConditions(ctx, challengeId, actorName) {
  const rows = await ctx.all('SELECT title, is_required FROM challenge_completion_conditions WHERE challenge_id = ? ORDER BY sort_order', challengeId);
  if (!rows.length) return [];
  return [
    ctx.stmt('DELETE FROM challenge_completion_conditions WHERE challenge_id = ?', challengeId),
    event(ctx, challengeId, actorName, 'challenge_checklist_cleared', rows.map((row) => ({ title: row.title, is_required: row.is_required === 1 })), null),
  ];
}

async function updateUniverseChallenge(ctx, { p_challenge_id, p_title, p_description = null, p_success_criteria = null, p_expected_deliverable = null, p_evidence_requirements = null,
  p_client_id = null, p_challenge_kind = null, p_due_at = null, p_actor_name = 'Sistema', p_completion_mode = null }) {
  const before = await getChallenge(ctx, p_challenge_id);
  if (!before) throw raise('Challenge not found');
  if (btrim(p_title ?? '').length === 0) throw raise('Challenge title is required');
  if (p_challenge_kind != null && !KINDS.includes(p_challenge_kind)) throw raise('Invalid challenge kind');
  if (p_completion_mode != null && !MODES.includes(p_completion_mode)) throw raise('Invalid completion mode');
  const now = nowTs();
  const after = { ...before, title: btrim(p_title), description: blankToNull(p_description), success_criteria: blankToNull(p_success_criteria) ?? before.success_criteria,
    expected_deliverable: blankToNull(p_expected_deliverable), evidence_requirements: blankToNull(p_evidence_requirements), client_id: p_client_id,
    challenge_kind: p_challenge_kind ?? before.challenge_kind, due_at: tsIn(p_due_at), completion_mode: p_completion_mode ?? before.completion_mode, updated_at: now };
  const { id: _id, created_at: _c, ...changes } = after;
  const statements = [updateChallenge(ctx, p_challenge_id, changes, now)];
  if (after.completion_mode === 'guidance') statements.push(...(await clearConditions(ctx, p_challenge_id, p_actor_name)));
  statements.push(event(ctx, p_challenge_id, p_actor_name, 'challenge_updated', before, after));
  await ctx.db.batch(statements);
  return undefined;
}

async function deleteUniverseChallenges(ctx, { p_challenge_ids, p_actor_name = 'Sistema' }) {
  if (!Array.isArray(p_challenge_ids) || p_challenge_ids.length === 0) throw raise('Select at least one challenge');
  const rows = (await ctx.all('SELECT * FROM challenges WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(p_challenge_ids))).map((row) => fromDb('challenges', row));
  // O registro de exclusão some junto com o desafio (ON DELETE CASCADE), como no Postgres.
  const statements = rows.flatMap((row) => [event(ctx, row.id, p_actor_name, 'challenge_deleted', row, null), ctx.stmt('DELETE FROM challenges WHERE id = ?', row.id)]);
  if (statements.length) await ctx.db.batch(statements);
  return rows.length;
}

async function acceptUniverseChallenge(ctx, { p_challenge_id, p_collaborator_id, p_actor_name = 'Sistema' }) {
  const row = await ctx.first('SELECT status FROM challenges WHERE id = ?', p_challenge_id);
  if (!row) throw raise('Challenge not found');
  if (row.status !== 'open') throw raise('Only open challenges can be accepted');
  await ctx.db.batch([
    ...participantsStmt(ctx, p_challenge_id, [p_collaborator_id]),
    updateChallenge(ctx, p_challenge_id, { status: 'accepted' }),
    event(ctx, p_challenge_id, p_actor_name, 'universe_challenge_accepted', { status: 'open' }, { status: 'accepted', collaborator_id: p_collaborator_id }),
  ]);
  return undefined;
}

async function resolveChallenge(ctx, { p_challenge_id, p_outcome, p_resolution_notes = null, p_actor_name = 'Sistema' }) {
  if (!['won', 'lost'].includes(p_outcome)) throw raise('Challenge outcome must be won or lost');
  const before = await getChallenge(ctx, p_challenge_id);
  if (!before) throw raise('Challenge not found');
  if (['won', 'lost'].includes(before.status)) {
    if (before.status !== p_outcome) throw raise('Challenge has already been resolved');
    const statements = await challengeResolutionTx(ctx, new Set(), p_challenge_id, p_actor_name);
    if (statements.length) await ctx.db.batch(statements);
    return before.status;
  }
  if (!['accepted', 'in_progress', 'active', 'awaiting_validation'].includes(before.status)) throw raise('Only accepted or active challenges can be resolved');
  const now = nowTs();
  const changes = { status: p_outcome, resolved_by: actor(p_actor_name), resolved_at: now, resolution_notes: blankToNull(p_resolution_notes) };
  const after = { ...before, ...changes, updated_at: now };
  // Os créditos leem o desafio já resolvido: aplica primeiro, depois lança (o lote
  // seguinte não muda nada se a chave já existir).
  await ctx.db.batch([updateChallenge(ctx, p_challenge_id, changes, now), event(ctx, p_challenge_id, p_actor_name, p_outcome === 'won' ? 'challenge_won' : 'challenge_lost', before, after)]);
  const statements = await challengeResolutionTx(ctx, new Set(), p_challenge_id, p_actor_name);
  if (statements.length) await ctx.db.batch(statements);
  return p_outcome;
}

async function refreshOverdueChallenges(ctx, { p_actor_name = 'Sistema' } = {}) {
  const now = nowTs();
  const due = (await ctx.all("SELECT * FROM challenges WHERE status = 'active' AND due_at IS NOT NULL")).map((row) => fromDb('challenges', row))
    .filter((row) => Date.parse(row.due_at) <= Date.parse(now));
  if (!due.length) return 0;
  await ctx.db.batch(due.flatMap((row) => [
    updateChallenge(ctx, row.id, { status: 'awaiting_validation' }, now),
    event(ctx, row.id, p_actor_name, 'challenge_due_for_validation', null, { ...row, status: 'awaiting_validation', updated_at: now }),
  ]));
  return due.length;
}

async function configureChallengeReward(ctx, { p_challenge_ids, p_reward_stars = 0, p_reward_superstars = 0, p_penalty_stars = 0, p_reward_status = 'configured', p_note = null, p_actor_name = 'Sistema' }) {
  if (!Array.isArray(p_challenge_ids) || p_challenge_ids.length === 0) throw raise('Select at least one challenge');
  if (!['configured', 'non_rewarded'].includes(p_reward_status)) throw raise('Invalid reward status');
  if ((p_reward_stars ?? 0) < 0 || (p_reward_superstars ?? 0) < 0 || (p_penalty_stars ?? 0) < 0) throw raise('Rewards and penalties cannot be negative');
  const none = p_reward_status === 'non_rewarded';
  const now = nowTs();
  const who = actor(p_actor_name);
  const rows = await ctx.all('SELECT id, status FROM challenges WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(p_challenge_ids));
  const statements = [];
  for (const row of rows) {
    const status = row.status === 'draft' && p_reward_status === 'configured' && ((p_reward_superstars ?? 0) > 0 || (p_reward_stars ?? 0) > 0) ? 'open' : row.status;
    statements.push(updateChallenge(ctx, row.id, {
      reward_stars: none ? 0 : p_reward_stars ?? 0, reward_superstars: none ? 0 : p_reward_superstars ?? 0, penalty_stars: none ? 0 : p_penalty_stars ?? 0,
      reward_status: p_reward_status, reward_configured_at: now, reward_configured_by: who, status,
    }, now));
    statements.push(ctx.stmt("UPDATE challenge_value_requests SET status = 'reviewed', reviewed_at = ?, reviewed_by = ?, admin_note = ? WHERE challenge_id = ? AND status = 'pending'",
      now, who, blankToNull(p_note), row.id));
    statements.push(event(ctx, row.id, p_actor_name, 'challenge_reward_configured', null,
      { reward_stars: p_reward_stars, reward_superstars: p_reward_superstars, penalty_stars: p_penalty_stars, reward_status: p_reward_status }));
    if (status === 'open') statements.push(event(ctx, row.id, p_actor_name, 'challenge_activated', { status: 'draft' }, { status: 'open', reward_superstars: p_reward_superstars ?? 0 }));
  }
  if (statements.length) await ctx.db.batch(statements);
  return rows.length;
}

async function approveChallengeAsUnrewarded(ctx, { p_challenge_id, p_actor_name = 'Sistema' }) {
  const before = await ctx.first('SELECT status, reward_status FROM challenges WHERE id = ?', p_challenge_id);
  if (!before) throw raise('Challenge not found');
  if (before.status !== 'draft') throw raise('Only draft challenges can be approved as unrewarded opportunities');
  const now = nowTs();
  await ctx.db.batch([
    updateChallenge(ctx, p_challenge_id, { status: 'open', reward_status: 'non_rewarded', reward_stars: 0, reward_superstars: 0, penalty_stars: 0, reward_configured_at: now, reward_configured_by: actor(p_actor_name) }, now),
    event(ctx, p_challenge_id, p_actor_name, 'challenge_approved_unrewarded', { status: before.status, reward_status: before.reward_status },
      { status: 'open', reward_status: 'non_rewarded', reward_stars: 0, reward_superstars: 0, penalty_stars: 0 }),
  ]);
  return undefined;
}

async function requestChallengeValue(ctx, { p_challenge_id, p_collaborator_id, p_justification, p_actor_name = 'Sistema' }) {
  const challenge = await ctx.first('SELECT status, reward_status FROM challenges WHERE id = ?', p_challenge_id);
  if (!challenge) throw raise('Challenge not found');
  if (!['unpriced', 'requested'].includes(challenge.reward_status)) throw raise('This challenge already has a reward decision');
  if (['won', 'lost', 'cancelled'].includes(challenge.status)) throw raise('This challenge is no longer available');
  if (!(await ctx.first('SELECT 1 AS ok FROM collaborators WHERE id = ? AND is_active = 1', p_collaborator_id))) throw raise('Active collaborator not found');
  if (btrim(p_justification ?? '').length === 0) throw raise('A justification is required');
  const requestId = uuid();
  await ctx.db.batch([
    ctx.stmt('INSERT INTO challenge_value_requests (id, challenge_id, collaborator_id, justification) VALUES (?, ?, ?, ?)', requestId, p_challenge_id, p_collaborator_id, btrim(p_justification)),
    updateChallenge(ctx, p_challenge_id, { reward_status: 'requested' }),
    event(ctx, p_challenge_id, p_actor_name, 'challenge_value_requested', null, { request_id: requestId, collaborator_id: p_collaborator_id }),
  ]);
  return requestId;
}

async function reviewChallengeValueRequest(ctx, { p_request_id, p_status, p_admin_note = null, p_actor_name = 'Sistema' }) {
  if (!['declined', 'reviewed'].includes(p_status)) throw raise('Invalid request status');
  const request = await ctx.first('SELECT * FROM challenge_value_requests WHERE id = ?', p_request_id);
  if (!request) throw raise('Value request not found');
  const now = nowTs();
  const statements = [ctx.stmt('UPDATE challenge_value_requests SET status = ?, reviewed_at = ?, reviewed_by = ?, admin_note = ? WHERE id = ?',
    p_status, now, actor(p_actor_name), blankToNull(p_admin_note), p_request_id)];
  if (p_status === 'declined') {
    const others = await ctx.first("SELECT 1 AS ok FROM challenge_value_requests WHERE challenge_id = ? AND status = 'pending' AND id <> ?", request.challenge_id, p_request_id);
    if (!others) statements.push(updateChallenge(ctx, request.challenge_id, { reward_status: 'unpriced' }, now));
  }
  statements.push(event(ctx, request.challenge_id, p_actor_name, 'challenge_value_request_reviewed', null, { request_id: p_request_id, status: p_status }));
  await ctx.db.batch(statements);
  return undefined;
}

async function replaceChallengeCompletionConditions(ctx, { p_challenge_id, p_conditions, p_actor_name = 'Sistema' }) {
  const challenge = await ctx.first('SELECT completion_mode FROM challenges WHERE id = ?', p_challenge_id);
  if (!challenge) throw raise('Challenge not found');
  const conditions = (Array.isArray(p_conditions) ? p_conditions : []).filter((item) => btrim(item?.title == null ? '' : String(item.title)).length > 0);
  if (!conditions.length) throw raise('At least one completion condition is required');
  const required = (item) => (item.is_required == null ? true : item.is_required === true || item.is_required === 'true');
  const statements = [
    ctx.stmt('DELETE FROM challenge_completion_conditions WHERE challenge_id = ?', p_challenge_id),
    ...conditions.map((item, index) => ctx.stmt('INSERT INTO challenge_completion_conditions (id, challenge_id, title, sort_order, is_required) VALUES (?, ?, ?, ?, ?)',
      uuid(), p_challenge_id, btrim(String(item.title)), index, required(item) ? 1 : 0)),
    updateChallenge(ctx, p_challenge_id, challenge.completion_mode === 'checklist' ? { success_criteria: conditions.map((item) => btrim(String(item.title))).join('\n') } : {}),
    event(ctx, p_challenge_id, p_actor_name, 'challenge_conditions_replaced', null, conditions),
  ];
  await ctx.db.batch(statements);
  return undefined;
}

async function setChallengeCompletionCondition(ctx, { p_condition_id, p_completed, p_actor_name = 'Sistema' }) {
  const condition = await ctx.first('SELECT * FROM challenge_completion_conditions WHERE id = ?', p_condition_id);
  if (!condition) throw raise('Condition not found');
  const now = nowTs();
  await ctx.db.batch([
    ctx.stmt('UPDATE challenge_completion_conditions SET completed_at = ?, completed_by = ?, updated_at = ? WHERE id = ?',
      p_completed ? now : null, p_completed ? actor(p_actor_name) : null, now, p_condition_id),
    event(ctx, condition.challenge_id, p_actor_name, p_completed ? 'challenge_condition_completed' : 'challenge_condition_reopened', null, { condition_id: condition.id, title: condition.title }),
  ]);
  return undefined;
}

export const CHALLENGE_RPC = {
  create_challenge: createChallenge,
  create_universe_challenge: createUniverseChallenge,
  import_universe_challenge: importUniverseChallenge,
  update_universe_challenge: updateUniverseChallenge,
  delete_universe_challenges: deleteUniverseChallenges,
  accept_universe_challenge: acceptUniverseChallenge,
  resolve_challenge: resolveChallenge,
  refresh_overdue_challenges: refreshOverdueChallenges,
  configure_challenge_reward: configureChallengeReward,
  approve_challenge_as_unrewarded: approveChallengeAsUnrewarded,
  request_challenge_value: requestChallengeValue,
  review_challenge_value_request: reviewChallengeValueRequest,
  replace_challenge_completion_conditions: replaceChallengeCompletionConditions,
  set_challenge_completion_condition: setChallengeCompletionCondition,
};
