// Auditorias (traduzidas de plpgsql): abrir, avaliar cliente e critério, fechar e apagar.
// Fonte: public.open_audit, close_audit, delete_audit, update_audit_client_item_v2,
// update_audit_client_result; o gatilho touch_audit_updated_at (UPDATE) é aplicado aqui.
// Conferidas em tests/parity-audits.test.mjs.
import { raise, uuid, nowTs, fromDb } from './core.js';
import { btrim } from './rpc-stars.js';

const actor = (name) => btrim(name ?? '') || 'Sistema';
const blankToNull = (text) => btrim(text ?? '') || null;
const tsIn = (value) => (value == null ? null : new Date(value).toISOString().replace('Z', '+00:00'));
const event = (ctx, auditId, itemId, actorName, action, before = null, after = null) =>
  ctx.stmt('INSERT INTO audit_events (id, audit_id, audit_client_item_id, actor_user_id, action_type, before_data, after_data) VALUES (?, ?, ?, ?, ?, ?, ?)',
    uuid(), auditId, itemId, actor(actorName), action, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after));
function update(ctx, table, id, changes) {
  const columns = Object.keys(changes);
  return ctx.stmt(`UPDATE ${table} SET ${columns.map((c) => `"${c}" = ?`).join(', ')} WHERE id = ?`, ...columns.map((c) => changes[c]), id);
}

async function openAudit(ctx, { p_title, p_description = null, p_objective = null, p_starts_at, p_due_at = null, p_criteria = [], p_actor_name = 'Sistema' }) {
  // DEFAULT now() só quando o parâmetro não vem (null explícito é null, como no Postgres).
  const startsAt = p_starts_at === undefined ? nowTs() : tsIn(p_starts_at);
  const dueAt = tsIn(p_due_at);
  if (btrim(p_title ?? '').length === 0) throw raise('Audit title is required');
  if (dueAt != null && startsAt != null && Date.parse(dueAt) < Date.parse(startsAt)) throw raise('Audit due date must not precede its start date');
  const auditId = uuid();
  const clients = await ctx.all("SELECT id FROM clients WHERE is_active = 1 AND client_type = 'AC' ORDER BY display_order, name");
  const items = clients.map(({ id }) => ({ id: uuid(), clientId: id }));
  const criteria = (p_criteria ?? []).filter((title) => btrim(title ?? '').length > 0).map((title, order) => ({ id: uuid(), title: btrim(title), order }));
  await ctx.db.batch([
    ctx.stmt('INSERT INTO audits (id, title, description, objective, status, starts_at, due_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      auditId, btrim(p_title), blankToNull(p_description), blankToNull(p_objective), 'active', startsAt, dueAt, actor(p_actor_name)),
    ...items.map((item) => ctx.stmt('INSERT INTO audit_client_items (id, audit_id, client_id) VALUES (?, ?, ?)', item.id, auditId, item.clientId)),
    ...criteria.map((c) => ctx.stmt('INSERT INTO audit_criteria (id, audit_id, title, display_order) VALUES (?, ?, ?, ?)', c.id, auditId, c.title, c.order)),
    ...items.flatMap((item) => criteria.map((c) => ctx.stmt('INSERT INTO audit_client_results (id, audit_client_item_id, audit_criterion_id) VALUES (?, ?, ?)', uuid(), item.id, c.id))),
    event(ctx, auditId, null, p_actor_name, 'audit_opened', null, { client_count: items.length }),
  ]);
  return auditId;
}

async function closeAudit(ctx, { p_audit_id, p_actor_name = 'Sistema' }) {
  const before = fromDb('audits', await ctx.first('SELECT * FROM audits WHERE id = ?', p_audit_id));
  if (!before) throw raise('Audit not found');
  const remaining = await ctx.first("SELECT count(*) AS n FROM audit_client_items WHERE audit_id = ? AND status <> 'validated'", p_audit_id);
  if (remaining.n > 0) throw raise('All audit clients must be validated before closing');
  const now = nowTs();
  const changes = { status: 'closed', closed_at: now, validated_by: actor(p_actor_name), updated_at: now };
  await ctx.db.batch([update(ctx, 'audits', p_audit_id, changes), event(ctx, p_audit_id, null, p_actor_name, 'audit_closed', before, { ...before, ...changes })]);
  return undefined;
}

async function deleteAudit(ctx, { p_audit_id }) {
  if (!(await ctx.first('SELECT 1 AS ok FROM audits WHERE id = ?', p_audit_id))) throw raise('Audit not found');
  await ctx.run('DELETE FROM audits WHERE id = ?', p_audit_id);
  return undefined;
}

async function updateAuditClientItem(ctx, { p_item_id, p_status, p_notes = null, p_assignee_id = null, p_actor_name = 'Sistema' }) {
  if (!['pending', 'in_progress', 'completed', 'validated'].includes(p_status)) throw raise('Invalid audit client status');
  const before = fromDb('audit_client_items', await ctx.first('SELECT * FROM audit_client_items WHERE id = ?', p_item_id));
  if (!before) throw raise('Audit client item not found');
  if (p_assignee_id != null && !(await ctx.first('SELECT 1 AS ok FROM collaborators WHERE id = ? AND is_active = 1', p_assignee_id))) throw raise('Active collaborator not found');
  const now = nowTs();
  const changes = {
    status: p_status, notes: blankToNull(p_notes), assignee_id: p_assignee_id,
    started_at: p_status === 'pending' ? null : before.started_at ?? now,
    completed_at: ['completed', 'validated'].includes(p_status) ? before.completed_at ?? now : null,
    validated_at: p_status === 'validated' ? now : null,
    validated_by: p_status === 'validated' ? actor(p_actor_name) : null,
    updated_at: now,
  };
  await ctx.db.batch([update(ctx, 'audit_client_items', p_item_id, changes),
    event(ctx, before.audit_id, before.id, p_actor_name, 'audit_client_item_updated', before, { ...before, ...changes })]);
  return undefined;
}

async function updateAuditClientResult(ctx, { p_result_id, p_result, p_notes = null, p_evidence_url = null, p_actor_name = 'Sistema' }) {
  if (!['pending', 'ok', 'not_ok', 'not_applicable'].includes(p_result)) throw raise('Invalid audit criterion result');
  const before = fromDb('audit_client_results', await ctx.first('SELECT * FROM audit_client_results WHERE id = ?', p_result_id));
  if (!before) throw raise('Audit criterion result not found');
  const now = nowTs();
  const changes = {
    result: p_result, notes: blankToNull(p_notes), evidence_url: blankToNull(p_evidence_url),
    evaluated_at: p_result === 'pending' ? null : now, evaluated_by: p_result === 'pending' ? null : actor(p_actor_name), updated_at: now,
  };
  const item = await ctx.first('SELECT * FROM audit_client_items WHERE id = ?', before.audit_client_item_id);
  // Pendentes do cliente depois desta mudança.
  const others = await ctx.first("SELECT count(*) AS n FROM audit_client_results WHERE audit_client_item_id = ? AND result = 'pending' AND id <> ?", item.id, p_result_id);
  const pending = others.n + (p_result === 'pending' ? 1 : 0);
  const statements = [update(ctx, 'audit_client_results', p_result_id, changes)];
  if (pending === 0 && ['pending', 'in_progress'].includes(item.status)) {
    statements.push(update(ctx, 'audit_client_items', item.id, { status: 'completed', started_at: item.started_at ?? now, completed_at: now, updated_at: now }));
  } else if (pending > 0 && item.status === 'completed') {
    statements.push(update(ctx, 'audit_client_items', item.id, { status: 'in_progress', started_at: item.started_at ?? now, completed_at: null, updated_at: now }));
  }
  statements.push(event(ctx, item.audit_id, item.id, p_actor_name, 'audit_criterion_evaluated', before, { ...before, ...changes }));
  await ctx.db.batch(statements);
  return undefined;
}

export const AUDIT_RPC = {
  open_audit: openAudit,
  close_audit: closeAudit,
  delete_audit: deleteAudit,
  update_audit_client_item_v2: updateAuditClientItem,
  update_audit_client_result: updateAuditClientResult,
};
