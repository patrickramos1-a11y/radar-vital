// Equivalência do acesso por PIN e dos alertas da equipe (worker/rpc-pin.js) com as
// funções plpgsql originais. Cada passo roda nos dois lados; resposta e banco têm de bater.
import test from 'node:test';
import assert from 'node:assert/strict';
import { twins, id, skip, normalize } from './twin.mjs';

const ADMIN = id(1);
const ANA = id(2);
const OFF = id(3);
const CLIENT = id(10);
const OTHER = id(11);

test('PIN: cadastro, entrada, bloqueio, sessão, gestão e saída', { skip, timeout: 180000 }, async () => {
  const t = await twins();
  const same = async (name, args, label = name) => {
    const r = await t.call(name, args);
    assert.deepEqual(normalize(r.d1), normalize(r.pg), label);
    return r;
  };
  await t.seed('collaborators', [
    { id: ADMIN, name: 'Admin', initials: 'AD', role: 'admin' },
    { id: ANA, name: 'Ana', initials: 'AN' },
    { id: OFF, name: 'Inativo', initials: 'IN', is_active: false },
  ]);

  await same('radar_team_pin_enter', { p_collaborator: ANA, p_pin: 'abc' }, 'PIN com letras');
  await same('radar_team_pin_enter', { p_collaborator: ANA, p_pin: '2580', p_code: 'x' }, 'código antigo');
  await same('radar_team_pin_enter', { p_collaborator: OFF, p_pin: '2580' }, 'inativo');
  await same('radar_team_pin_enter', { p_collaborator: ANA, p_pin: '1111' }, 'fraco repetido');
  await same('radar_team_pin_enter', { p_collaborator: ANA, p_pin: '4321' }, 'fraco sequência');
  assert.equal((await same('radar_team_pin_enter', { p_collaborator: ANA, p_pin: '2580' }, 'cadastro')).d1.result.ok, true);
  // Tokens são sorteados: cada lado guarda o seu.
  const tokens = { pg: {}, d1: {} };
  const enter = async (who, pin, label) => {
    const r = await same('radar_team_pin_enter', { p_collaborator: who, p_pin: pin }, label);
    if (r.pg.result?.token) { tokens.pg[who] = r.pg.result.token; tokens.d1[who] = r.d1.result.token; }
    return r;
  };
  await enter(ANA, '2580', 'entrada certa');
  await same('radar_team_session', (side) => ({ p_token: tokens[side][ANA] }), 'sessão válida');
  await same('radar_team_session', { p_token: 'f'.repeat(64) }, 'sessão desconhecida');
  await same('radar_team_session', { p_token: 'nao-e-token' }, 'token inválido');
  for (let i = 1; i <= 5; i += 1) await enter(ANA, '1357', `errado ${i}`);
  assert.deepEqual((await enter(ANA, '2580', 'certo, mas bloqueado')).d1.result, { ok: false, blocked: true });
  assert.deepEqual((await t.rows('radar_team_private_pin_accounts', 'collaborator_id', 'collaborator_id, failures, blocked_until is not null as blocked, pin_hash is not null as has_pin')).d1,
    (await t.rows('radar_team_private_pin_accounts', 'collaborator_id', 'collaborator_id, failures, blocked_until is not null as blocked, pin_hash is not null as has_pin')).pg);

  await enter(ADMIN, '4826', 'admin cadastra');
  await same('radar_team_pin_status', (side) => ({ p_token: tokens[side][ANA] }), 'status por não-admin');
  assert.equal((await same('radar_team_pin_status', (side) => ({ p_token: tokens[side][ADMIN] }), 'status por admin')).d1.result.people.length, 2);
  await same('radar_team_pin_reset', (side) => ({ p_token: tokens[side][ANA], p_collaborator: ADMIN }), 'reset por não-admin');
  await same('radar_team_pin_reset', (side) => ({ p_token: tokens[side][ADMIN], p_collaborator: ANA }), 'reset por admin');
  await same('radar_team_session', (side) => ({ p_token: tokens[side][ANA] }), 'sessão some depois do reset');
  await enter(ANA, '9637', 'novo cadastro depois do reset');
  await same('radar_team_pin_exit', (side) => ({ p_token: tokens[side][ADMIN] }), 'saída');
  assert.equal((await same('radar_team_session', (side) => ({ p_token: tokens[side][ADMIN] }), 'sessão depois da saída')).d1.result.ok, false);

  const logs = await t.rows('activity_logs', 'description', 'user_name, action_type, entity_type, entity_id, entity_name, description');
  assert.deepEqual(logs.d1, logs.pg);
  assert.equal(logs.pg.length, 1);
  const sessions = await t.rows('radar_team_private_sessions', 'collaborator_id', 'collaborator_id');
  assert.deepEqual(sessions.d1, sessions.pg);
  await t.close();
});

test('alertas da equipe: leitura por perfil e revisão', { skip, timeout: 180000 }, async () => {
  const t = await twins();
  const same = async (name, args, label = name) => {
    const r = await t.call(name, args);
    assert.deepEqual(normalize(r.d1), normalize(r.pg), label);
    return r;
  };
  await t.seed('collaborators', [{ id: ADMIN, name: 'Admin', initials: 'AD', role: 'admin' }, { id: ANA, name: 'Ana', initials: 'AN' }]);
  await t.seed('clients', [{ id: CLIENT, name: 'Cliente AC', initials: 'CA', client_type: 'AC' }, { id: OTHER, name: 'Outro', initials: 'OU', client_type: 'AC' }]);
  await t.seed('radar_team_private_alert_admins', [{ collaborator_id: ADMIN }]);
  await t.seed('radar_team_private_alert_client_access', [{ collaborator_id: ANA, client_id: CLIENT }]);
  await t.seed('radar_team_private_integrations', [{ id: 'teste', label: 'Teste' }]);
  await t.seed('radar_team_private_confirmed_client_units', [{ client_id: CLIENT, unit_normalized: 'matriz' }]);
  await t.seed('radar_team_private_alerts', [
    { external_key: 'a1', client_name: 'Cliente AC', category: 'licenca', title: 'Vence', summary: 's', next_step: 'n', state: 'aberto', date_on: '2027-01-10', updated_at: '2026-12-01T10:00:00+00:00' },
    { external_key: 'a2', client_name: 'Outro', category: 'licenca', title: 'Sem data', summary: 's', next_step: 'n', state: 'aberto', updated_at: '2026-12-02T10:00:00+00:00' },
  ]);
  const alert = (n, extra) => ({ id: id(n), integration_id: 'teste', event_key: `e${n}`, client_name_reported: 'Cliente AC', unit: 'Matriz', process_ref: 'p', alert_type: 'notificacao',
    event_kind: 'k', summary: 's', original_date: '2027-02-01', status: 'aberto', next_step: 'n', review_state: 'published', updated_at: `2026-12-0${n % 9}T10:00:00+00:00`, ...extra });
  await t.seed('radar_team_private_client_alerts', [
    alert(20, { client_id: CLIENT }),
    alert(21, { client_id: CLIENT, unit: 'Filial', review_state: 'in_review', review_reason: 'unit_not_confirmed' }),
    alert(22, { client_id: OTHER, review_state: 'published' }),
    alert(23, { client_id: CLIENT, original_date: '2026-01-01', is_historical: true }),
    alert(24, { client_id: CLIENT, review_state: 'discarded' }),
    alert(25, { client_id: null, client_name_reported: 'Desconhecido', review_state: 'in_review', review_reason: 'client_not_confirmed' }),
  ]);
  const tokens = { pg: {}, d1: {} };
  for (const [who, pin] of [[ADMIN, '4826'], [ANA, '2580']]) {
    const r = await same('radar_team_pin_enter', { p_collaborator: who, p_pin: pin });
    tokens.pg[who] = r.pg.result.token;
    tokens.d1[who] = r.d1.result.token;
  }
  const as = (who, extra = {}) => (side) => ({ p_token: tokens[side][who], ...extra });
  await same('radar_team_alerts_read', as(ANA), 'alertas gerais');
  await same('radar_team_alerts_read', { p_token: '0'.repeat(64) }, 'alertas sem sessão');
  assert.equal((await same('radar_team_client_alerts_read', as(ANA), 'alertas de cliente: colaboradora')).d1.result.alerts.length, 2);
  assert.equal((await same('radar_team_client_alerts_read', as(ADMIN), 'alertas de cliente: admin')).d1.result.alerts.length, 5);
  await same('radar_team_client_alert_review', as(ANA, { p_id: id(21), p_action: 'confirm_unit' }), 'revisão sem ser admin');
  await same('radar_team_client_alert_review', as(ADMIN, { p_id: id(99), p_action: 'discard' }), 'alerta inexistente');
  await same('radar_team_client_alert_review', as(ADMIN, { p_id: id(21), p_action: 'x' }), 'ação inválida');
  await same('radar_team_client_alert_review', as(ADMIN, { p_id: id(25), p_action: 'confirm_unit' }), 'confirmar sem cliente');
  await same('radar_team_client_alert_review', as(ADMIN, { p_id: id(21), p_action: 'confirm_unit' }), 'confirmar unidade');
  await same('radar_team_client_alert_review', as(ADMIN, { p_id: id(22), p_action: 'discard' }), 'descartar');
  await same('radar_team_client_alerts_read', as(ANA), 'depois da revisão');

  const cols = 'id, client_id, unit, review_state, review_reason, is_historical, notify';
  const alerts = await t.rows('radar_team_private_client_alerts', 'id', cols);
  assert.deepEqual(alerts.d1, alerts.pg);
  const units = await t.rows('radar_team_private_confirmed_client_units', 'client_id, unit_normalized');
  assert.deepEqual(units.d1, units.pg);
  const events = await t.rows('radar_team_private_client_alert_events', 'alert_id, operation', 'alert_id, operation, before_data is not null as has_before');
  assert.deepEqual(events.d1, events.pg);
  await t.close();
});
