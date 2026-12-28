// Equivalência de prioridades, tarefas e dos gatilhos (migrations/0004_triggers.sql + worker/rpc-priorities.js)
// com o Postgres. As gravações diretas do app vão pela API no Worker e como SQL no Postgres (como dono:
// o PGlite não tem as permissões padrão do Supabase para o anon; as regras de acesso da API vêm do
// retrato da produção e são testadas em rest.test.mjs). A guarda de identidade, que olha o papel, roda como anon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256Hex } from '../worker/rpc-pin.js';
import { twins, id, skip, normalize } from './twin.mjs';

const C1 = id(10);
const C2 = id(11);
const P1 = id(100);
const P2 = id(101);
const T1 = id(200);
const T1A = id(201);
const T1B = id(202);
const T2 = id(203);
const PARSERS = { 1082: (v) => v, 1700: Number };

test('prioridades e tarefas: gatilhos de sincronia, entregas, estrela, comentários e funções', { skip, timeout: 300000 }, async () => {
  const t = await twins();
  await t.seed('clients', [{ id: C1, name: 'Alfa', initials: 'AL' }, { id: C2, name: 'Beta', initials: 'BE' }]);

  // Mesma gravação nos dois: SQL no Postgres, supabase-js no Worker. Compara erro e, se pedido,
  // as linhas devolvidas.
  async function write(label, pgSql, pgArgs, d1Call, { rows = false, anon = false } = {}) {
    let pgSide;
    if (anon) await t.pg.exec('set role anon');
    try {
      pgSide = { ok: true, rows: (await t.pg.query(pgSql, pgArgs, { parsers: PARSERS })).rows };
    } catch (error) {
      pgSide = { ok: false, message: error.message };
    } finally {
      if (anon) await t.pg.exec('reset role');
    }
    const { data, error } = await d1Call(t.supabase);
    const d1Side = error ? { ok: false, message: error.message } : { ok: true, rows: data ?? [] };
    const shape = (side) => normalize(rows || !side.ok ? side : { ok: true });
    assert.deepEqual(shape(d1Side), shape(pgSide), label);
  }
  // Id sorteado de cada lado (tarefa criada por gatilho, prioridade promovida…).
  const lookup = async (sql, args) => ({
    pg: (await t.pg.query(sql.replaceAll('?', (() => { let n = 0; return () => `$${++n}`; })()), args)).rows[0]?.id,
    d1: t.d1.raw.prepare(sql).get(...args)?.id,
  });

  // Prioridade com cliente cria a tarefa (alta → peso da prioridade) e liga as duas.
  await write('prioridade com cliente', 'insert into priorities (id, title, client_id, weight, assigned_to, due_date) values ($1, $2, $3, $4, $5, $6) returning title, status, weight',
    [P1, 'P1', C1, 4, ['Ana'], '2026-12-20'],
    (s) => s.from('priorities').insert({ id: P1, title: 'P1', client_id: C1, weight: 4, assigned_to: ['Ana'], due_date: '2026-12-20' }).select('title, status, weight'), { rows: true });
  await write('prioridade sem cliente', 'insert into priorities (id, title) values ($1, $2)', [P2, 'P2'], (s) => s.from('priorities').insert({ id: P2, title: 'P2' }));
  // Tarefas: urgência ↔ peso e status ↔ concluída.
  await write('tarefa', 'insert into tasks (id, client_id, title, priority) values ($1, $2, $3, $4) returning title, priority, weight, completed, status',
    [T1, C1, 'T1', 'alta'], (s) => s.from('tasks').insert({ id: T1, client_id: C1, title: 'T1', priority: 'alta' }).select('title, priority, weight, completed, status'), { rows: true });
  await write('subtarefa aberta', 'insert into tasks (id, client_id, title, parent_task_id, weight) values ($1, $2, $3, $4, $5)', [T1A, C1, 'T1a', T1, 4],
    (s) => s.from('tasks').insert({ id: T1A, client_id: C1, title: 'T1a', parent_task_id: T1, weight: 4 }));
  await write('subtarefa já concluída', 'insert into tasks (id, client_id, title, parent_task_id, status) values ($1, $2, $3, $4, $5) returning completed, status, completed_at is not null as done',
    [T1B, C1, 'T1b', T1, 'concluida'], (s) => s.from('tasks').insert({ id: T1B, client_id: C1, title: 'T1b', parent_task_id: T1, status: 'concluida' }).select('completed, status'), { rows: false });
  await write('tarefa de outro cliente', 'insert into tasks (id, client_id, title) values ($1, $2, $3)', [T2, C2, 'T2'], (s) => s.from('tasks').insert({ id: T2, client_id: C2, title: 'T2' }));
  await write('concluir com subtarefa aberta', 'update tasks set status = $1 where id = $2', ['concluida', T1], (s) => s.from('tasks').update({ status: 'concluida' }).eq('id', T1));
  await t.same('finish_priority_task', { p_task_id: T1, p_finish_children: false }, 'concluir tarefa com subtarefa aberta');
  await t.same('finish_priority_task', { p_task_id: id(999), p_finish_children: false }, 'tarefa inexistente');
  await write('peso da tarefa', 'update tasks set weight = $1 where id = $2', [1, T2], (s) => s.from('tasks').update({ weight: 1 }).eq('id', T2));
  await write('urgência da tarefa', 'update tasks set priority = $1 where id = $2', ['urgente', T2], (s) => s.from('tasks').update({ priority: 'urgente' }).eq('id', T2));
  await write('dependência entre clientes', 'insert into task_dependencies (task_id, depends_on_task_id) values ($1, $2)', [T1, T2],
    (s) => s.from('task_dependencies').insert({ task_id: T1, depends_on_task_id: T2 }));
  await write('dependência no mesmo cliente', 'insert into task_dependencies (task_id, depends_on_task_id) values ($1, $2)', [T1A, T1B],
    (s) => s.from('task_dependencies').insert({ task_id: T1A, depends_on_task_id: T1B }));

  // Promoção da tarefa a prioridade.
  await t.same('promote_client_task', { p_task_id: T1A }, 'promover subtarefa');
  await t.same('promote_client_task', { p_task_id: T1B }, 'promover concluída');
  await t.same('promote_client_task', { p_task_id: T1, p_weight: 9, p_category: ' cat ', p_actor: ' Ana ' }, 'promover');
  await t.same('promote_client_task', { p_task_id: T1 }, 'promover de novo devolve a mesma');

  // Prioridade → tarefa, tarefa → prioridade, entregas.
  const p1Task = await lookup('select id from tasks where priority_id = ?', [P1]);
  await write('editar prioridade', 'update priorities set title = $1, status = $2 where id = $3', ['P1x', 'em_andamento', P1],
    (s) => s.from('priorities').update({ title: 'P1x', status: 'em_andamento' }).eq('id', P1));
  await write('concluir tarefa da prioridade', 'update tasks set status = $1 where id = $2', ['concluida', p1Task.pg],
    async (s) => s.from('tasks').update({ status: 'concluida' }).eq('id', p1Task.d1));
  await t.sameRows('deliverables', 'name', 'name, status, client_id, assigned_to, completed_at is not null as c, source_task_id is not null as st, source_priority_id is not null as sp');
  await write('reabrir tarefa', 'update tasks set completed = $1 where id = $2', [false, p1Task.pg], (s) => s.from('tasks').update({ completed: false }).eq('id', p1Task.d1));
  await write('peso da prioridade', 'update priorities set weight = $1 where id = $2', [2, P1], (s) => s.from('priorities').update({ weight: 2 }).eq('id', P1));
  await write('concluir prioridade', 'update priorities set status = $1 where id = $2', ['concluida', P1], (s) => s.from('priorities').update({ status: 'concluida' }).eq('id', P1));
  await write('ordem não sincroniza', 'update tasks set sort_order = $1 where id = $2', [5, T2], (s) => s.from('tasks').update({ sort_order: 5 }).eq('id', T2));

  const promoted = await lookup('select id from priorities where source_task_id = ?', [T1]);
  await t.same('finish_priority_with_task_tree', (s) => ({ p_priority_id: promoted[s] }), 'concluir árvore sem subtarefas');
  await t.same('finish_priority_with_task_tree', (s) => ({ p_priority_id: promoted[s], p_finish_children: true }), 'concluir árvore');
  await t.same('finish_priority_with_task_tree', { p_priority_id: id(999) }, 'prioridade inexistente');

  // Apagar: a tarefa principal leva a prioridade; a função apaga a árvore.
  await write('prioridade do cliente 2', 'insert into priorities (id, title, client_id) values ($1, $2, $3)', [id(102), 'P3', C2],
    (s) => s.from('priorities').insert({ id: id(102), title: 'P3', client_id: C2 }));
  const p3Task = await lookup('select id from tasks where priority_id = ?', [id(102)]);
  await write('apagar tarefa da prioridade', 'delete from tasks where id = $1', [p3Task.pg], (s) => s.from('tasks').delete().eq('id', p3Task.d1));
  await t.same('delete_priority_with_task_tree', { p_priority_id: P1 }, 'apagar prioridade e árvore');
  await t.same('delete_priority_with_task_tree', { p_priority_id: id(999) }, 'apagar inexistente');

  // Envelhecimento automático da urgência.
  const policy = (await t.pg.query('select * from task_priority_policies')).rows[0];
  if (policy) {
    t.d1.raw.prepare('insert into task_priority_policies (id, enabled, promotion_after_days, weight_step_days, maximum_weight) values (1, ?, ?, ?, ?)')
      .run(policy.enabled ? 1 : 0, policy.promotion_after_days, policy.weight_step_days, policy.maximum_weight);
  }
  await write('prioridade automática', 'insert into priorities (id, title, client_id, category, weight) values ($1, $2, $3, $4, $5)', [id(103), 'Auto', C2, 'auto_task_aging', 1],
    (s) => s.from('priorities').insert({ id: id(103), title: 'Auto', client_id: C2, category: 'auto_task_aging', weight: 1 }));
  await write('tarefa antiga', 'insert into tasks (id, client_id, title, priority_id, weight, weight_changed_at) values ($1, $2, $3, $4, $5, $6)',
    [id(204), C2, 'Antiga', id(103), 1, '2026-09-01T12:00:00Z'],
    (s) => s.from('tasks').insert({ id: id(204), client_id: C2, title: 'Antiga', priority_id: id(103), weight: 1, weight_changed_at: '2026-09-01T12:00:00Z' }));
  await t.same('reconcile_stale_task_priorities', { p_actor_name: 'Robô' }, 'envelhecer urgência');

  // Comentários: contagem e ciência pendente.
  const comment = (cid, extra) => ({ id: cid, client_id: C1, comment_text: 'oi', ...extra });
  await write('comentário de ciência', 'insert into client_comments (id, client_id, comment_text, comment_type, required_readers, read_timestamps) values ($1, $2, $3, $4, $5, $6::jsonb)',
    [id(300), C1, 'oi', 'ciencia', ['Ana', 'Bia'], JSON.stringify({ Ana: '2026-12-01' })],
    (s) => s.from('client_comments').insert(comment(id(300), { comment_type: 'ciencia', required_readers: ['Ana', 'Bia'], read_timestamps: { Ana: '2026-12-01' } })));
  await write('comentário comum', 'insert into client_comments (id, client_id, comment_text) values ($1, $2, $3)', [id(301), C1, 'oi'], (s) => s.from('client_comments').insert(comment(id(301))));
  await t.sameRows('clients', 'name', 'name, comment_count, pending_ciencia_count, is_priority');
  await write('ciência lida', 'update client_comments set read_timestamps = $1::jsonb where id = $2', [JSON.stringify({ Ana: '2026-12-01', Bia: '2026-12-02' }), id(300)],
    (s) => s.from('client_comments').update({ read_timestamps: { Ana: '2026-12-01', Bia: '2026-12-02' } }).eq('id', id(300)));
  await write('apagar comentário', 'delete from client_comments where id = $1', [id(301)], (s) => s.from('client_comments').delete().eq('id', id(301)));

  // Outros gatilhos.
  await write('entrega concluída sem data', 'insert into deliverables (id, name, status) values ($1, $2, $3)', [id(400), 'Avulsa', 'concluido'],
    (s) => s.from('deliverables').insert({ id: id(400), name: 'Avulsa', status: 'concluido' }));
  await t.seed('activity_logs', [{ id: id(500), user_name: 'x', action_type: 'velho', entity_type: 'task', description: 'velho', created_at: '2020-01-01T00:00:00Z' }]);
  await write('registro limpa os antigos', 'insert into activity_logs (user_name, action_type, entity_type, description) values ($1, $2, $3, $4)', ['Ana', 'novo', 'task', 'novo'],
    (s) => s.from('activity_logs').insert({ user_name: 'Ana', action_type: 'novo', entity_type: 'task', description: 'novo' }));
  // Desafios e documentos não aceitam gravação do anon: os dois recusam; os gatilhos vão por SQL direto.
  const challenge = [id(600), 'D', 'x', '2099-01-01T00:00:00Z', 2];
  await write('desafio pela API', 'insert into challenges (id, title, success_criteria, due_at, reward_stars) values ($1, $2, $3, $4, $5)', challenge,
    (s) => s.from('challenges').insert({ id: id(600), title: 'D', success_criteria: 'x', due_at: '2099-01-01T00:00:00Z', reward_stars: 2 }), { anon: true });
  const direct = async (label, sql, args) => {
    let pgSide;
    let d1Side;
    try { await t.pg.query(sql.replace(/\?/g, (() => { let n = 0; return () => `$${++n}`; })()), args); pgSide = 'ok'; } catch (error) { pgSide = error.message; }
    try { t.d1.raw.prepare(sql).run(...args); d1Side = 'ok'; } catch (error) { d1Side = error.message.replace(/^APP:P0001:/, ''); }
    assert.equal(d1Side, pgSide, label);
  };
  await direct('desafio com prêmio', 'insert into challenges (id, title, success_criteria, due_at, reward_stars) values (?, ?, ?, ?, ?)', challenge);
  await t.pg.exec("delete from master_plan_document_revisions; delete from master_plan_documents");
  await t.seed('master_plan_documents', [{ document_key: 'universo-ramos', revision: 0, payload: { a: 1 } }]);
  await direct('documento fora de ordem', "update master_plan_documents set revision = 2, payload = '{\"a\":2}' where document_key = ?", ['universo-ramos']);
  await direct('documento', "update master_plan_documents set revision = 1, payload = '{\"a\":2}' where document_key = ?", ['universo-ramos']);
  await t.pg.exec('grant insert, select on public.collaborators to anon');
  // Só no D1 o cadastro de pessoas exige sessão de administrador; com ela, a guarda de login ainda recusa.
  const chief = 'c'.repeat(64);
  t.d1.raw.prepare("INSERT INTO collaborators (id, name, initials, role) VALUES (?, 'Chefe', 'CH', 'admin')").run(id(701));
  t.d1.raw.prepare('INSERT INTO radar_team_private_pin_accounts (collaborator_id) VALUES (?)').run(id(701));
  t.d1.raw.prepare("INSERT INTO radar_team_private_sessions (token_hash, collaborator_id, expires_at) VALUES (?, ?, '2099-01-01T00:00:00+00:00')").run(await sha256Hex(chief), id(701));
  await write('colaborador com login', 'insert into collaborators (name, initials, user_id) values ($1, $2, $3)', ['Z', 'ZZ', id(700)],
    (s) => s.from('collaborators').insert({ name: 'Z', initials: 'ZZ', user_id: id(700) }).setHeader('x-radar-session', chief), { anon: true });

  const tasks = await t.sameRows('tasks', 'title', 'title, client_id, status, completed, priority, weight, parent_task_id, sort_order, assigned_to, due_date, scheduled_for, completed_at is not null as c, priority_id is not null as p');
  await t.sameRows('priorities', 'title', 'title, client_id, status, weight, category, created_by, assigned_to, due_date, completed_at is not null as c, source_task_id is not null as st');
  const deliverables = await t.sameRows('deliverables', 'name', 'name, status, client_id, assigned_to, completed_at is not null as c, source_task_id is not null as st, source_priority_id is not null as sp');
  await t.sameRows('deliverable_items', 'item_type', 'item_type');
  await t.sameRows('clients', 'name', 'name, comment_count, pending_ciencia_count, is_priority');
  await t.sameRows('task_dependencies', 'task_id', 'task_id, depends_on_task_id');
  await t.sameRows('activity_logs', 'action_type', 'user_name, action_type, entity_type, entity_name, description, old_value, new_value');
  await t.sameRows('challenges', 'title', 'title, reward_status, reward_configured_at is not null as rc');
  await t.sameRows('master_plan_documents', 'document_key', 'document_key, revision, payload');
  await t.sameRows('master_plan_document_revisions', 'revision', 'document_key, revision, payload');
  // O cenário precisa ter deixado rastro (não comparar tabelas vazias).
  assert.ok(tasks.length >= 5 && deliverables.length >= 2, `tarefas ${tasks.length}, entregas ${deliverables.length}`);
  assert.ok(tasks.some((task) => task.title === 'Antiga' && task.weight > 1), 'urgência envelheceu');
  await t.close();
});
