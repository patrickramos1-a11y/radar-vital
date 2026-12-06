// Plano Mestre (traduzido de plpgsql): autoavaliação, certificação, treino e desligamento.
// Fonte: public.master_plan_* (SECURITY DEFINER) e os gatilhos master_plan_guard_self_assessment
// e master_plan_guard_certification_request, aplicados aqui. Conferidas em tests/parity-master-plan.test.mjs.
import { raise, uuid, nowTs, fromDb, toDb, isUuid } from './core.js';
import { btrim } from './rpc-stars.js';

const T = { assess: 'master_plan_self_assessments', cert: 'master_plan_certification_requests', training: 'master_plan_team_training_requests' };
// Texto de um valor JSON como o ->> do Postgres.
const txt = (value) => (value == null ? null : typeof value === 'string' ? value : JSON.stringify(value));
const isObject = (value) => value != null && typeof value === 'object' && !Array.isArray(value);
// shortcut: tamanho pelo JSON compacto (o Postgres mede o jsonb com espaços); só muda perto do limite.
const tooBig = (value, limit) => new TextEncoder().encode(JSON.stringify(value)).length > limit;
const rowOf = async (ctx, table, sql, ...args) => fromDb(table, await ctx.first(sql, ...args));

async function assertActive(ctx, collaboratorId) {
  if (!(await ctx.first('SELECT 1 AS ok FROM collaborators WHERE id = ? AND is_active = 1', collaboratorId))) throw raise('active_collaborator_required');
}
// master_plan_operational_is_admin: perfil ativo cujo nome começa com "patrick".
async function isAdmin(ctx, collaboratorId) {
  const row = await ctx.first('SELECT name FROM collaborators WHERE id = ? AND is_active = 1', collaboratorId);
  return !!row && btrim(row.name).toLowerCase().startsWith('patrick');
}
async function assertAdmin(ctx, actorId) {
  if (!(await isAdmin(ctx, actorId))) throw raise('admin_profile_required');
  await assertActive(ctx, actorId);
}
async function libraryCriteria(ctx, code) {
  const row = await rowOf(ctx, 'master_plan_capability_library', 'SELECT criteria FROM master_plan_capability_library WHERE code = ?', code);
  return row?.criteria ?? null;
}
async function approvedLevel(ctx, collaboratorId, code, exceptId = null) {
  const row = await ctx.first(`SELECT coalesce(max(target_level), 0) AS n FROM ${T.cert} WHERE collaborator_id = ? AND capability_code = ? AND status = 'approved' AND id IS NOT ?`,
    collaboratorId, code, exceptId);
  return row.n;
}
// Critérios exigidos no nível pedido (só os acima do nível já aprovado).
const criteriaFor = (criteria, target, previous) => (criteria ?? []).filter((c) => Number(txt(c?.level)) <= target && (previous === 0 || Number(txt(c?.level)) > previous));
const journeyEvent = (ctx, requestId, actorId, type, payload) =>
  ctx.stmt('INSERT INTO master_plan_journey_events (request_id, actor_collaborator_id, event_type, payload) VALUES (?, ?, ?, ?)', requestId, actorId, type, JSON.stringify(payload));

async function recordSelfAssessment(ctx, { p_collaborator_id, p_capability_code, p_answers, p_comment }) {
  await assertActive(ctx, p_collaborator_id);
  // Gatilho master_plan_guard_self_assessment: intervalo mínimo entre autoavaliações.
  const settings = await ctx.first("SELECT self_assessment_interval_days AS days FROM master_plan_journey_settings WHERE settings_key = 'default'");
  const latest = await ctx.first(`SELECT max(created_at) AS at FROM ${T.assess} WHERE collaborator_id = ? AND capability_code = ?`, p_collaborator_id, p_capability_code);
  const now = nowTs();
  if (latest?.at && Date.parse(now) < Date.parse(latest.at) + (settings?.days ?? 15) * 86400000) throw raise('self_assessment_interval_not_reached');
  const id = uuid();
  await ctx.db.batch([
    ctx.stmt(`INSERT INTO ${T.assess} (id, collaborator_id, capability_code, answers, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      id, p_collaborator_id, p_capability_code, toDb(T.assess, 'answers', p_answers), p_comment == null ? null : btrim(p_comment), now),
  ]);
  return rowOf(ctx, T.assess, `SELECT * FROM ${T.assess} WHERE id = ?`, id);
}

async function saveCertificationRequest(ctx, { p_collaborator_id, p_id, p_capability_code, p_target_level, p_responses, p_submit = false }) {
  await assertActive(ctx, p_collaborator_id);
  if (!(p_target_level >= 1 && p_target_level <= 3) || !isObject(p_responses) || tooBig(p_responses, 500000)) throw raise('invalid_certification_request');
  if (Object.values(p_responses).some((entry) => isObject(entry) && 'files' in entry && !(Array.isArray(entry.files) && entry.files.length === 0))) throw raise('file_evidence_requires_verified_access');
  const criteria = await libraryCriteria(ctx, p_capability_code);
  if (criteria == null) throw raise('unknown_capability');
  const previous = await approvedLevel(ctx, p_collaborator_id, p_capability_code);
  if (p_target_level <= previous) throw raise('level_already_approved');
  if (p_id != null) {
    const current = await ctx.first(`SELECT * FROM ${T.cert} WHERE id = ?`, p_id);
    if (!current || current.collaborator_id !== p_collaborator_id || current.capability_code !== p_capability_code || current.target_level !== p_target_level
      || !['draft', 'changes_requested'].includes(current.status)) throw raise('request_not_editable');
  }
  if (p_submit) {
    for (const criterion of criteriaFor(criteria, p_target_level, previous)) {
      const response = p_responses[txt(criterion.id)];
      if (response == null || txt(response.complete) !== 'true' || btrim(txt(response.explanation) ?? '').length === 0
        || (txt(criterion.kind) === 'evidence' && btrim(txt(response.reference) ?? '').length === 0 && (response.files ?? []).length === 0)) {
        throw raise(`criterion_incomplete: ${txt(criterion.id)}`);
      }
    }
  }
  const now = nowTs();
  const responses = JSON.stringify(p_responses);
  let id = p_id;
  const statements = [];
  if (p_id == null) {
    id = uuid();
    statements.push(ctx.stmt(`INSERT INTO ${T.cert} (id, collaborator_id, capability_code, target_level, status, responses, submitted_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id, p_collaborator_id, p_capability_code, p_target_level, p_submit ? 'submitted' : 'draft', responses, p_submit ? now : null));
  } else {
    statements.push(ctx.stmt(`UPDATE ${T.cert} SET responses = ?, reviews = CASE WHEN ? THEN '{}' ELSE reviews END, status = ?, submitted_at = CASE WHEN ? THEN ? ELSE submitted_at END, updated_at = ? WHERE id = ?`,
      responses, p_submit ? 1 : 0, p_submit ? 'submitted' : 'draft', p_submit ? 1 : 0, now, now, p_id));
  }
  if (p_submit) statements.push(journeyEvent(ctx, id, p_collaborator_id, 'submitted', { responses: p_responses, targetLevel: p_target_level }));
  await ctx.db.batch(statements);
  return rowOf(ctx, T.cert, `SELECT * FROM ${T.cert} WHERE id = ?`, id);
}

async function reviewCertificationRequest(ctx, { p_reviewer_id, p_id, p_reviews, p_decision }) {
  await assertAdmin(ctx, p_reviewer_id);
  if (!['approved', 'changes_requested'].includes(p_decision) || !isObject(p_reviews) || tooBig(p_reviews, 200000)) throw raise('invalid_review');
  const current = await ctx.first(`SELECT * FROM ${T.cert} WHERE id = ?`, p_id);
  if (!current || current.status !== 'submitted') throw raise('request_not_reviewable');
  const criteria = await libraryCriteria(ctx, current.capability_code);
  const previous = await approvedLevel(ctx, current.collaborator_id, current.capability_code, p_id);
  if (current.target_level <= previous) throw raise('level_already_approved');
  if (p_decision === 'approved') {
    for (const criterion of criteriaFor(criteria, current.target_level, previous)) {
      if (txt(p_reviews[txt(criterion.id)]?.decision) !== 'accepted') throw raise(`criterion_not_accepted: ${txt(criterion.id)}`);
    }
  } else if (!Object.values(p_reviews).some((review) => txt(review?.decision) === 'changes_requested' && btrim(txt(review?.note) ?? '').length > 0)) {
    throw raise('review_note_required');
  }
  const now = nowTs();
  await ctx.db.batch([
    ctx.stmt(`UPDATE ${T.cert} SET reviews = ?, status = ?, decided_at = ?, reviewed_by = ?, updated_at = ? WHERE id = ?`, JSON.stringify(p_reviews), p_decision, now, p_reviewer_id, now, p_id),
    journeyEvent(ctx, p_id, p_reviewer_id, p_decision, { reviews: p_reviews }),
  ]);
  return rowOf(ctx, T.cert, `SELECT * FROM ${T.cert} WHERE id = ?`, p_id);
}

async function requestTeamTraining(ctx, { p_actor_id, p_collaborator_id, p_capability_code, p_target_level }) {
  await assertAdmin(ctx, p_actor_id);
  const code = btrim(p_capability_code ?? '');
  if (p_collaborator_id == null || code === '' || !(p_target_level >= 1 && p_target_level <= 3)) throw raise('invalid_team_training_request');
  await assertActive(ctx, p_collaborator_id);
  if (!(await ctx.first('SELECT 1 AS ok FROM master_plan_capability_library WHERE code = ?', code))) throw raise('unknown_capability');
  const now = nowTs();
  return rowOf(ctx, T.training, `INSERT INTO ${T.training} (collaborator_id, capability_code, target_level, status, requested_by, requested_at, updated_at)
    VALUES (?, ?, ?, 'requested', ?, ?, ?)
    ON CONFLICT (collaborator_id, capability_code) DO UPDATE SET target_level = excluded.target_level,
      status = CASE WHEN status = 'completed' THEN 'completed' ELSE 'requested' END,
      requested_by = excluded.requested_by, requested_at = excluded.requested_at, updated_at = excluded.updated_at
    RETURNING *`, p_collaborator_id, code, p_target_level, p_actor_id, now, now);
}

async function applyTeamCertifications(ctx, { p_actor_id, p_updates }) {
  await assertAdmin(ctx, p_actor_id);
  if (!Array.isArray(p_updates) || p_updates.length === 0 || p_updates.length > 500) throw raise('invalid_team_certification_updates');
  const now = nowTs();
  const statements = [];
  for (const item of p_updates) {
    const collaboratorText = txt(item?.collaboratorId);
    const levelText = txt(item?.level);
    if ((collaboratorText != null && !isUuid(collaboratorText)) || (levelText != null && !/^\s*[+-]?\d+\s*$/.test(levelText))) throw raise('invalid_team_certification_update');
    const collaboratorId = collaboratorText?.toLowerCase() ?? null;
    const code = item?.capabilityCode == null ? null : btrim(txt(item.capabilityCode));
    const level = levelText == null ? null : Number(levelText);
    if (collaboratorId == null || code === '' || (level != null && !(level >= 1 && level <= 3))) throw raise('invalid_team_certification_update');
    await assertActive(ctx, collaboratorId);
    if (!(await ctx.first('SELECT 1 AS ok FROM master_plan_capability_library WHERE code = ?', code))) throw raise('unknown_capability');
    statements.push(ctx.stmt(`INSERT INTO master_plan_team_certifications (collaborator_id, capability_code, certified_level, certified_by, certified_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (collaborator_id, capability_code) DO UPDATE SET certified_level = excluded.certified_level,
      certified_by = excluded.certified_by, certified_at = excluded.certified_at, updated_at = excluded.updated_at`, collaboratorId, code, level, p_actor_id, now, now));
  }
  await ctx.db.batch(statements);
  return undefined;
}

async function deactivateCollaborator(ctx, { p_actor_id, p_collaborator_id }) {
  if (p_actor_id === p_collaborator_id) throw raise('cannot_deactivate_current_administrator');
  if (!(await isAdmin(ctx, p_actor_id))) throw raise('admin_profile_required');
  if (await isAdmin(ctx, p_collaborator_id)) throw raise('cannot_deactivate_administrator_profile');
  await assertActive(ctx, p_collaborator_id);
  const now = nowTs();
  await ctx.db.batch([
    ctx.stmt('DELETE FROM master_plan_capability_development_plans WHERE collaborator_id = ?', p_collaborator_id),
    ctx.stmt(`UPDATE master_plan_responsibility_claims SET status = 'cancelled', decided_at = ?, decided_by = ?,
      decision_note = 'Perfil desativado; responsabilidade voltou a ficar pendente.' WHERE collaborator_id = ? AND status IN ('requested', 'approved')`, now, p_actor_id, p_collaborator_id),
    // Rodava como dono (SECURITY DEFINER): passa pela guarda de identidade (0004_triggers.sql).
    ctx.stmt("INSERT INTO _trigger_state (name) VALUES ('definer')"),
    ctx.stmt('UPDATE collaborators SET is_active = 0, updated_at = ? WHERE id = ? AND is_active = 1', now, p_collaborator_id),
    ctx.stmt("DELETE FROM _trigger_state WHERE name = 'definer'"),
  ]);
  return undefined;
}

export const MASTER_PLAN_RPC = {
  master_plan_record_self_assessment: recordSelfAssessment,
  master_plan_save_certification_request: saveCertificationRequest,
  master_plan_review_certification_request: reviewCertificationRequest,
  master_plan_request_team_training: requestTeamTraining,
  master_plan_apply_team_certifications: applyTeamCertifications,
  master_plan_deactivate_collaborator: deactivateCollaborator,
};
