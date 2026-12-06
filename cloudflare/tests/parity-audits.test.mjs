// Equivalência das auditorias (worker/rpc-audits.js) com o plpgsql original.
import test from 'node:test';
import assert from 'node:assert/strict';
import { twins, id, skip, normalize } from './twin.mjs';

const ANA = id(1);
const OFF = id(3);

test('auditorias: abrir, avaliar critérios, mudar status do cliente, fechar e apagar', { skip, timeout: 240000 }, async () => {
  const t = await twins();
  await t.seed('collaborators', [{ id: ANA, name: 'Ana', initials: 'AN' }, { id: OFF, name: 'Inativo', initials: 'IN', is_active: false }]);
  await t.seed('clients', [
    { id: id(10), name: 'Alfa', initials: 'AL', client_type: 'AC', display_order: 2 },
    { id: id(11), name: 'Beta', initials: 'BE', client_type: 'AC', display_order: 1 },
    { id: id(12), name: 'Gama AV', initials: 'GA', client_type: 'AV' },
    { id: id(13), name: 'Inativo', initials: 'IN', client_type: 'AC', is_active: false },
  ]);
  const ids = {};
  const keep = (name, r) => { ids[name] = { pg: r.pg.result, d1: r.d1.result }; assert.equal(r.d1.ok, true, name); return r; };
  const of = (name) => (side) => ids[name][side];
  const lookup = async (name, pgSql, d1Sql, params) => {
    ids[name] = { pg: (await t.pg.query(pgSql, params.pg)).rows[0].id, d1: t.d1.raw.prepare(d1Sql).get(...params.d1).id };
  };

  await t.same('open_audit', { p_title: ' ' }, 'sem título');
  await t.same('open_audit', { p_title: 'x', p_starts_at: '2026-12-10T00:00:00Z', p_due_at: '2026-12-01T00:00:00Z' }, 'prazo antes do início');
  keep('a', await t.same('open_audit', { p_title: ' Licenças ', p_description: ' ', p_objective: 'Conferir', p_due_at: '2099-01-01T00:00:00Z',
    p_criteria: ['Alvará', ' ', ' Licença '], p_actor_name: 'Admin' }, 'abrir'));
  keep('b', await t.same('open_audit', { p_title: 'Sem critérios' }, 'abrir sem critérios'));

  // Cliente Alfa da auditoria A e seus dois critérios.
  await lookup('item', 'select id from audit_client_items where audit_id = $1 and client_id = $2', 'select id from audit_client_items where audit_id = ? and client_id = ?',
    { pg: [ids.a.pg, id(10)], d1: [ids.a.d1, id(10)] });
  for (const [name, title] of [['r1', 'Alvará'], ['r2', 'Licença']]) {
    await lookup(name, 'select r.id from audit_client_results r join audit_criteria c on c.id = r.audit_criterion_id where r.audit_client_item_id = $1 and c.title = $2',
      'select r.id from audit_client_results r join audit_criteria c on c.id = r.audit_criterion_id where r.audit_client_item_id = ? and c.title = ?',
      { pg: [ids.item.pg, title], d1: [ids.item.d1, title] });
  }

  await t.same('update_audit_client_result', (s) => ({ p_result_id: of('r1')(s), p_result: 'talvez' }), 'resultado inválido');
  await t.same('update_audit_client_result', { p_result_id: id(99), p_result: 'ok' }, 'resultado inexistente');
  await t.same('update_audit_client_result', (s) => ({ p_result_id: of('r1')(s), p_result: 'ok', p_notes: ' certo ', p_evidence_url: 'http://x' }), 'critério 1 ok');
  await t.same('update_audit_client_result', (s) => ({ p_result_id: of('r2')(s), p_result: 'not_applicable' }), 'critério 2 → cliente concluído');
  await t.same('update_audit_client_result', (s) => ({ p_result_id: of('r2')(s), p_result: 'pending' }), 'volta pendente → em andamento');
  await t.same('update_audit_client_result', (s) => ({ p_result_id: of('r2')(s), p_result: 'not_ok' }), 'conclui de novo');

  await t.same('update_audit_client_item_v2', (s) => ({ p_item_id: of('item')(s), p_status: 'x' }), 'status inválido');
  await t.same('update_audit_client_item_v2', (s) => ({ p_item_id: of('item')(s), p_status: 'validated', p_assignee_id: OFF }), 'responsável inativo');
  await t.same('close_audit', (s) => ({ p_audit_id: of('a')(s) }), 'fechar com pendência');
  // Valida todos os clientes da auditoria A.
  const items = async (side) => (side === 'pg'
    ? (await t.pg.query('select id from audit_client_items where audit_id = $1 order by client_id', [ids.a.pg])).rows
    : t.d1.raw.prepare('select id from audit_client_items where audit_id = ? order by client_id').all(ids.a.d1)).map((row) => row.id);
  const all = { pg: await items('pg'), d1: await items('d1') };
  assert.equal(all.d1.length, 2);
  for (let i = 0; i < all.pg.length; i += 1) {
    await t.same('update_audit_client_item_v2', (s) => ({ p_item_id: all[s][i], p_status: 'in_progress', p_notes: ' vendo ', p_assignee_id: ANA }), `cliente ${i} em andamento`);
    await t.same('update_audit_client_item_v2', (s) => ({ p_item_id: all[s][i], p_status: 'validated', p_actor_name: 'Chefe' }), `cliente ${i} validado`);
  }
  await t.same('close_audit', (s) => ({ p_audit_id: of('a')(s), p_actor_name: 'Chefe' }), 'fechar');
  await t.same('close_audit', { p_audit_id: id(99) }, 'fechar inexistente');
  await t.same('delete_audit', (s) => ({ p_audit_id: of('b')(s) }), 'apagar');
  await t.same('delete_audit', { p_audit_id: id(99) }, 'apagar inexistente');

  await t.sameRows('audits', 'title', 'title, description, objective, status, created_by, validated_by, closed_at is not null as closed, due_at is not null as has_due');
  await t.sameRows('audit_client_items', 'client_id', 'client_id, status, assignee_id, notes, validated_by, started_at is not null as s, completed_at is not null as c, validated_at is not null as v');
  await t.sameRows('audit_criteria', 'display_order', 'title, display_order');
  await t.sameRows('audit_client_results', 'result, notes', 'result, notes, evidence_url, evaluated_by, evaluated_at is not null as e');
  const parse = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
  const shape = (rows) => normalize(rows.map((row) => ({ ...row, before_data: parse(row.before_data), after_data: parse(row.after_data) })))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const sql = 'select action_type, actor_user_id, before_data, after_data from audit_events';
  const ev = { pg: shape((await t.pg.query(sql)).rows), d1: shape(t.d1.raw.prepare(sql).all()) };
  assert.deepEqual(ev.d1, ev.pg, 'registros das auditorias');
  assert.ok(ev.pg.length >= 9);
  await t.close();
});
