// Equivalência do Plano Mestre (worker/rpc-master-plan.js) com o plpgsql original.
import test from 'node:test';
import assert from 'node:assert/strict';
import { twins, id, skip } from './twin.mjs';

const PATRICK = id(1);
const ANA = id(2);
const BIA = id(3);
const OFF = id(4);
const CODE = 'E99';
const criteria = [{ id: 'c1', level: 1, kind: 'evidence' }, { id: 'c2', level: 1, kind: 'text' }, { id: 'c3', level: 2, kind: 'text' }];
const done = (extra = {}) => ({ complete: true, explanation: ' fiz ', ...extra });

test('Plano Mestre: autoavaliação, certificação, revisão, treino, certificação em lote e desligamento', { skip, timeout: 240000 }, async () => {
  const t = await twins();
  await t.seed('collaborators', [
    { id: PATRICK, name: ' Patrick Ramos', initials: 'PR' }, { id: ANA, name: 'Ana', initials: 'AN' },
    { id: BIA, name: 'Bia', initials: 'BI' }, { id: OFF, name: 'Inativo', initials: 'IN', is_active: false },
  ]);
  await t.seed('master_plan_capability_library', [{ code: CODE, payload: { code: CODE }, criteria, source_sha256: 'a'.repeat(64) }]);
  const ids = {};
  const keep = (name, r) => { ids[name] = { pg: r.pg.result?.id, d1: r.d1.result?.id }; assert.equal(r.d1.ok, true, name); return r; };
  const of = (name) => (side) => ids[name][side];

  // Autoavaliação: só perfil ativo; a segunda dentro do intervalo é recusada.
  await t.same('master_plan_record_self_assessment', { p_collaborator_id: OFF, p_capability_code: CODE, p_answers: [1, 2, 3, 0], p_comment: 'x' }, 'autoavaliação inativo');
  await t.same('master_plan_record_self_assessment', { p_collaborator_id: ANA, p_capability_code: CODE, p_answers: [1, 2, 3, 0], p_comment: ' bom ' }, 'autoavaliação');
  await t.same('master_plan_record_self_assessment', { p_collaborator_id: ANA, p_capability_code: CODE, p_answers: [3, 3, 3, 3], p_comment: 'de novo' }, 'autoavaliação cedo');

  // Pedido de certificação.
  const req = (extra) => ({ p_collaborator_id: ANA, p_id: null, p_capability_code: CODE, p_target_level: 1, p_responses: {}, ...extra });
  await t.same('master_plan_save_certification_request', req({ p_target_level: 4 }), 'nível inválido');
  await t.same('master_plan_save_certification_request', req({ p_responses: [] }), 'respostas não objeto');
  await t.same('master_plan_save_certification_request', req({ p_responses: { c1: { files: ['a.pdf'] } } }), 'com arquivo');
  await t.same('master_plan_save_certification_request', req({ p_capability_code: 'E98' }), 'capacidade desconhecida');
  await t.same('master_plan_save_certification_request', req({ p_responses: { c1: done() }, p_submit: true }), 'enviar incompleto');
  await t.same('master_plan_save_certification_request', req({ p_responses: { c1: done(), c2: done({ explanation: ' ' }) }, p_submit: true }), 'explicação vazia');
  keep('pedido', await t.same('master_plan_save_certification_request', req({ p_responses: { c1: done({ files: [] }) } }), 'rascunho'));
  await t.same('master_plan_save_certification_request', (s) => req({ p_id: of('pedido')(s), p_target_level: 2 }), 'editar com outro nível');
  await t.same('master_plan_save_certification_request', (s) => req({ p_id: of('pedido')(s), p_responses: { c1: done({ reference: 'R-1' }), c2: done() }, p_submit: true }), 'enviar');
  await t.same('master_plan_save_certification_request', (s) => req({ p_id: of('pedido')(s) }), 'editar enviado');

  // Revisão (só administrador).
  const rev = (extra) => (s) => ({ p_reviewer_id: PATRICK, p_id: of('pedido')(s), p_reviews: {}, p_decision: 'approved', ...extra });
  await t.same('master_plan_review_certification_request', rev({ p_reviewer_id: ANA }), 'revisor sem perfil admin');
  await t.same('master_plan_review_certification_request', rev({ p_decision: 'talvez' }), 'decisão inválida');
  await t.same('master_plan_review_certification_request', rev({ p_reviews: { c1: { decision: 'accepted' } } }), 'aprovar faltando critério');
  await t.same('master_plan_review_certification_request', rev({ p_decision: 'changes_requested', p_reviews: { c1: { decision: 'changes_requested', note: ' ' } } }), 'ajuste sem nota');
  await t.same('master_plan_review_certification_request', rev({ p_decision: 'changes_requested', p_reviews: { c1: { decision: 'changes_requested', note: 'refaça' } } }), 'pedir ajuste');
  await t.same('master_plan_save_certification_request', (s) => req({ p_id: of('pedido')(s), p_responses: { c1: done({ reference: 'R-2' }), c2: done() } }), 'salvar depois do ajuste');
  await t.same('master_plan_save_certification_request', (s) => req({ p_id: of('pedido')(s), p_responses: { c1: done({ reference: 'R-2' }), c2: done() }, p_submit: true }), 'reenviar');
  await t.same('master_plan_review_certification_request', rev({ p_reviews: { c1: { decision: 'accepted' }, c2: { decision: 'accepted' } } }), 'aprovar');
  await t.same('master_plan_review_certification_request', rev({ p_reviews: {} }), 'revisar aprovado');
  await t.same('master_plan_save_certification_request', req({ p_responses: {} }), 'nível já aprovado');
  keep('nivel2', await t.same('master_plan_save_certification_request', req({ p_target_level: 2, p_responses: { c3: done() }, p_submit: true }), 'nível 2 só pede o critério novo'));

  // Treino e certificação em lote.
  const train = { p_actor_id: PATRICK, p_collaborator_id: BIA, p_capability_code: ` ${CODE} `, p_target_level: 2 };
  await t.same('master_plan_request_team_training', { ...train, p_actor_id: ANA }, 'treino sem admin');
  await t.same('master_plan_request_team_training', { ...train, p_capability_code: ' ' }, 'treino sem capacidade');
  await t.same('master_plan_request_team_training', { ...train, p_collaborator_id: OFF }, 'treino de inativo');
  await t.same('master_plan_request_team_training', train, 'pedir treino');
  await t.same('master_plan_request_team_training', { ...train, p_target_level: 3 }, 'pedir treino de novo');
  const apply = (updates) => ({ p_actor_id: PATRICK, p_updates: updates });
  await t.same('master_plan_apply_team_certifications', apply([]), 'lote vazio');
  await t.same('master_plan_apply_team_certifications', apply([{ collaboratorId: 'abc', capabilityCode: CODE, level: 1 }]), 'id inválido');
  await t.same('master_plan_apply_team_certifications', apply([{ collaboratorId: BIA, capabilityCode: CODE, level: 4 }]), 'nível fora');
  await t.same('master_plan_apply_team_certifications', apply([{ collaboratorId: BIA, capabilityCode: 'E98', level: 1 }]), 'capacidade desconhecida');
  await t.same('master_plan_apply_team_certifications', apply([{ collaboratorId: BIA, capabilityCode: CODE, level: 1 }, { collaboratorId: OFF, capabilityCode: CODE, level: 1 }]), 'lote com inativo (nada grava)');
  await t.same('master_plan_apply_team_certifications', apply([{ collaboratorId: BIA, capabilityCode: ` ${CODE}`, level: '1' }, { collaboratorId: ANA, capabilityCode: CODE, level: 2 }]), 'lote');
  await t.same('master_plan_apply_team_certifications', apply([{ collaboratorId: BIA, capabilityCode: CODE, level: 3 }]), 'lote atualiza');

  // Desligamento.
  await t.same('master_plan_deactivate_collaborator', { p_actor_id: PATRICK, p_collaborator_id: PATRICK }, 'desligar a si mesmo');
  await t.same('master_plan_deactivate_collaborator', { p_actor_id: ANA, p_collaborator_id: BIA }, 'desligar sem admin');
  await t.same('master_plan_deactivate_collaborator', { p_actor_id: PATRICK, p_collaborator_id: OFF }, 'desligar inativo');
  await t.same('master_plan_deactivate_collaborator', { p_actor_id: PATRICK, p_collaborator_id: BIA }, 'desligar');

  await t.sameRows('collaborators', 'name', 'name, is_active');
  await t.sameRows('master_plan_self_assessments', 'comment', 'collaborator_id, capability_code, answers, indicated_level, comment');
  await t.sameRows('master_plan_certification_requests', 'target_level', 'collaborator_id, target_level, status, responses, reviews, reviewed_by, submitted_at is not null as s, decided_at is not null as d');
  await t.sameRows('master_plan_journey_events', 'event_type, created_at', 'actor_collaborator_id, event_type, payload');
  await t.sameRows('master_plan_team_training_requests', 'collaborator_id', 'collaborator_id, capability_code, target_level, status, requested_by');
  await t.sameRows('master_plan_team_certifications', 'collaborator_id', 'collaborator_id, capability_code, certified_level, certified_by');
  await t.close();
});
