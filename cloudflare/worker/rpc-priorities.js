// Prioridades e tarefas (traduzidas de plpgsql). O sincronismo entre prioridade, tarefa e
// entrega fica nos gatilhos (migrations/0004_triggers.sql); aqui só os passos de cada função.
// Fonte: public.finish_priority_task, finish_priority_with_task_tree, delete_priority_with_task_tree,
// promote_client_task, reconcile_stale_task_priorities. Conferidas em tests/parity-priorities.test.mjs.
import { raise, uuid, nowTs, fromDb } from './core.js';
import { btrim } from './rpc-stars.js';

const urgencyForWeight = (weight) => (weight >= 4 ? 'urgente' : weight === 3 ? 'alta' : weight === 2 ? 'normal' : 'baixa');
const changes = (result) => result?.meta?.changes ?? 0;

// Subtarefas abertas e o passo a passo para concluir a árvore (das mais fundas para cima).
async function finishTree(ctx, rootId, finishChildren, { clearSchedule }) {
  const descendants = await ctx.all('SELECT "id", "completed", "status", "depth" FROM "_task_descendants" WHERE "root_id" = ?', rootId);
  const open = descendants.filter((task) => !task.completed && task.status !== 'cancelada').length;
  if (open > 0 && !finishChildren) throw raise(`Existem ${open} subtarefas abertas.`);
  const finish = `UPDATE tasks SET completed = 1, status = 'concluida', completed_at = coalesce(completed_at, ?)${clearSchedule ? ', scheduled_for = NULL' : ''} WHERE id = ?`;
  const now = nowTs();
  const statements = finishChildren
    ? [...descendants].sort((a, b) => b.depth - a.depth).map((task) => ctx.stmt(`${finish} AND completed = 0 AND status <> 'cancelada'`, now, task.id))
    : [];
  return { open, statements, finish, now };
}

async function finishPriorityTask(ctx, { p_task_id, p_finish_children }) {
  if (!(await ctx.first('SELECT 1 AS ok FROM tasks WHERE id = ?', p_task_id))) throw raise('Tarefa não encontrada.');
  const { statements, finish, now } = await finishTree(ctx, p_task_id, p_finish_children, { clearSchedule: false });
  await ctx.db.batch([...statements, ctx.stmt(finish, now, p_task_id)]);
  return undefined;
}

async function finishPriorityWithTaskTree(ctx, { p_priority_id, p_finish_children = false }) {
  const priority = await ctx.first('SELECT source_task_id FROM priorities WHERE id = ?', p_priority_id);
  if (!priority) throw raise('Prioridade não encontrada.', 'P0002');
  const rootId = priority.source_task_id
    ?? (await ctx.first('SELECT id FROM tasks WHERE priority_id = ? AND parent_task_id IS NULL ORDER BY created_at ASC LIMIT 1', p_priority_id))?.id ?? null;
  let open = 0;
  const statements = [];
  const now = nowTs();
  if (rootId != null) {
    const tree = await finishTree(ctx, rootId, p_finish_children, { clearSchedule: true });
    open = tree.open;
    statements.push(...tree.statements, ctx.stmt(`${tree.finish} AND completed = 0`, tree.now, rootId));
  }
  const taskCount = statements.length;
  statements.push(ctx.stmt("UPDATE priorities SET status = 'concluida', completed_at = coalesce(completed_at, ?), updated_at = ? WHERE id = ?", now, now, p_priority_id));
  const results = await ctx.db.batch(statements);
  const completed = results.slice(0, taskCount).reduce((sum, result) => sum + changes(result), 0);
  return { priority_id: p_priority_id, root_task_id: rootId, completed_tasks: completed, open_subtasks: open };
}

async function deletePriorityWithTaskTree(ctx, { p_priority_id }) {
  const priority = await ctx.first('SELECT source_task_id FROM priorities WHERE id = ?', p_priority_id);
  if (!priority) return { priority_deleted: 0, tasks_deleted: 0 };
  const statements = [ctx.stmt('UPDATE priorities SET source_task_id = NULL, updated_at = ? WHERE id = ?', nowTs(), p_priority_id)];
  if (priority.source_task_id != null) statements.push(ctx.stmt('DELETE FROM tasks WHERE id = ?', priority.source_task_id));
  statements.push(ctx.stmt('DELETE FROM tasks WHERE priority_id = ?', p_priority_id), ctx.stmt('DELETE FROM priorities WHERE id = ?', p_priority_id));
  const results = await ctx.db.batch(statements);
  const deleted = results.slice(1);
  return { priority_deleted: changes(deleted.at(-1)), task_roots_deleted: deleted.slice(0, -1).reduce((sum, result) => sum + changes(result), 0) };
}

async function promoteClientTask(ctx, { p_task_id, p_weight = 1, p_category = null, p_actor = null }) {
  const weight = Math.max(1, Math.min(5, p_weight ?? 1));
  const task = fromDb('tasks', await ctx.first('SELECT * FROM tasks WHERE id = ?', p_task_id));
  if (!task) throw raise('Tarefa não encontrada.', 'P0002');
  if (task.parent_task_id != null) throw raise('Somente uma tarefa principal pode ser promovida.');
  if (task.completed || ['concluida', 'cancelada'].includes(task.status)) throw raise('Uma tarefa concluída ou cancelada não pode ser promovida.');
  if (task.priority_id != null) {
    const existing = await ctx.first('SELECT * FROM priorities WHERE id = ?', task.priority_id);
    if (existing) return fromDb('priorities', existing);
  }
  const id = uuid();
  await ctx.db.batch([
    ctx.stmt(`INSERT INTO priorities (id, title, description, client_id, assigned_to, due_date, status, weight, category, created_by, source_task_id)
      VALUES (?, ?, ?, ?, ?, ?, 'aberta', ?, ?, ?, ?)`,
    id, task.title, task.description, task.client_id, JSON.stringify((task.assigned_to ?? []).slice(0, 1)), task.due_date, weight,
    btrim(p_category ?? '') || null, btrim(p_actor ?? '') || task.created_by, task.id),
    ctx.stmt('UPDATE tasks SET priority_id = ?, priority = ? WHERE id = ?', id, urgencyForWeight(weight), task.id),
  ]);
  return fromDb('priorities', await ctx.first('SELECT * FROM priorities WHERE id = ?', id));
}

async function reconcileStaleTaskPriorities(ctx, { p_actor_name = 'Sistema' }) {
  const policy = await ctx.first('SELECT * FROM task_priority_policies WHERE id = 1');
  if (!policy || !policy.enabled) return { promoted: 0, updated: 0, enabled: false };
  const aging = await ctx.all(`SELECT task.id AS task_id, task.title, task.weight, task.weight_changed_at, priority.id AS priority_id
    FROM tasks AS task JOIN priorities AS priority ON priority.id = task.priority_id
    WHERE task.parent_task_id IS NULL AND task.completed = 0 AND task.status <> 'cancelada' AND priority.category = 'auto_task_aging' AND task.weight < ?
    ORDER BY task.weight_changed_at ASC`, policy.maximum_weight);
  const now = nowTs();
  const statements = [];
  for (const row of aging) {
    const days = Math.max(0, Math.floor((Date.parse(now) - Date.parse(row.weight_changed_at)) / 86400000));
    const target = Math.min(policy.maximum_weight, row.weight + Math.floor(days / policy.weight_step_days));
    if (target <= row.weight) continue;
    statements.push(
      ctx.stmt('UPDATE tasks SET weight = ? WHERE id = ?', target, row.task_id),
      ctx.stmt('UPDATE priorities SET weight = ?, updated_at = ? WHERE id = ? AND weight IS NOT ?', target, now, row.priority_id, target),
      ctx.stmt(`INSERT INTO activity_logs (user_name, action_type, entity_type, entity_id, entity_name, description, old_value, new_value)
        VALUES (?, 'task_auto_priority_weight_updated', 'task', ?, ?, ?, ?, ?)`,
      p_actor_name, row.task_id, row.title, `Peso automático atualizado após ${days} dias no nível anterior.`, String(row.weight), String(target)),
    );
  }
  if (statements.length) await ctx.db.batch(statements);
  return { promoted: 0, updated: statements.length / 3, enabled: true };
}

export const PRIORITY_RPC = {
  finish_priority_task: finishPriorityTask,
  finish_priority_with_task_tree: finishPriorityWithTaskTree,
  delete_priority_with_task_tree: deletePriorityWithTaskTree,
  promote_client_task: promoteClientTask,
  reconcile_stale_task_priorities: reconcileStaleTaskPriorities,
};
