import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approvalDigest, createGmailReader, createRadarConnector, prepareAlerts, reviewSelected, scanGmail, submitApproved } from './flow.mjs';
import { approvedTools, client, demo, example, fixture, mailbox, policy } from './demo.mjs';

const scan = { mailboxRef: 'mailbox-demo', complete: true, candidates: [{ id: 'demo-a' }, { id: 'demo-b' }] };
const fact = (overrides = {}) => ({ ...example, messageId: 'demo-a', ...overrides });
const ack = { ok: true, id: '10000000-0000-4000-8000-000000000002', created: true, review_state: 'published' };
const bound = { lookup: async () => ({ clients: [client] }), write: async () => ack };
const options = { expectedEmail: mailbox, after: 1796112000 };
const approve = plan => ({ enabled: true, approvedDigests: plan.ready.map(approvalDigest) });

test('verifica perfil antes da busca e recusa outra conta sem ler mensagens', async () => {
  let pageCalls = 0;
  await assert.rejects(scanGmail({ profile: async () => ({ email: 'wrong@example.invalid' }), page: async () => pageCalls++ }, options),
    /gmail_profile_mismatch/);
  assert.equal(pageCalls, 0);
});

test('paginação com deduplicação de Gmail ID, separação da caixa e descarte de ruído', async () => {
  const seen = [];
  const reader = createGmailReader(async (name, args) => {
    assert.equal(args.link_id, 'mailbox-demo');
    seen.push(name);
    if (name === 'gmail_get_profile') return { structuredContent: { email: mailbox } };
    assert.doesNotMatch(args.query, /unread/);
    if (!args.next_page_token) return { emails: [fixture, { ...fixture, id: 'marketing', labels: ['CATEGORY_PROMOTIONS'] },
      { ...fixture, id: 'security', subject: 'Alerta de segurança' }], next_page_token: 'cursor' };
    return { emails: [fixture, { ...fixture, id: 'demo-b', subject: 'Documento entregue', snippet: 'Licença emitida' }] };
  }, 'mailbox-demo');
  const output = await scanGmail(reader, options);
  assert.deepEqual(seen, ['gmail_get_profile', 'gmail_search_emails', 'gmail_search_emails']);
  assert.equal(output.complete, true);
  assert.deepEqual(output.candidates.map(x => x.id), ['demo-a', 'demo-b']);
});

test('uma busca incompleta é visível, e cursor repetido não entra em laço', async () => {
  const reader = { profile: async () => ({ email: mailbox }), page: async () => ({ emails: [fixture], next_page_token: 'dup' }) };
  const partial = await scanGmail(reader, { ...options, maxPages: 1 });
  assert.equal(partial.complete, false);
  await assert.rejects(scanGmail(reader, options), /gmail_invalid_pagination/);
});

test('somente o conjunto selecionado chega ao revisor e o ID é atribuído pelo Gmail', async () => {
  let count = 0;
  const reader = { mailboxRef: scan.mailboxRef, read: async ids => {
    count++;
    assert.deepEqual(ids, ['demo-a']);
    return { responses: [fixture] };
  } };
  await assert.rejects(reviewSelected(reader, scan, ['outside'], async () => [fact()]), /not_in_scanned_mailbox/);
  assert.equal(count, 0);
  const output = await reviewSelected(reader, scan, ['demo-a', 'demo-a'], async () => [fact({ messageId: 'outside' })]);
  assert.equal(output[0].messageId, 'demo-a');
});

test('bloqueia ocorrência antiga, não comprovada, data inválida, prazo relativo e dado privado', async () => {
  const plan = await prepareAlerts(scan, [
    fact({ originalDate: '2026-10-30' }), fact({ originalDate: '2026-11-31' }), fact({ verified: false }),
    fact({ kind: 'licenca_emitida', evidence: 'confirmacao_operacional' }),
    fact({ deadline: { date: '2026-12-10', proven: true, evidence: 'dez dias após ciência não confirmada' } }),
    fact({ unit: 'https://example.invalid' }), fact({ scheduledFor: null }), fact({ messageId: 'outside' }),
  ], bound, policy);
  assert.equal(plan.ready.length, 0);
  assert.deepEqual(plan.review.map(x => x.reason), ['occurrence_outside_scope', 'occurrence_outside_scope', 'event_not_verified',
    'official_evidence_required', 'deadline_not_verified', 'missing_or_unsafe_identity', 'schedule_not_verified', 'not_in_scanned_mailbox']);
});

test('cliente exato e unidade confirmada, não município, aproximação ou homônimo', async () => {
  const plan = await prepareAlerts(scan, [fact({ unit: 'Castanhal' }), fact({ clientName: 'Cliente' })], bound, policy);
  assert.deepEqual(plan.review.map(x => x.reason), ['unit_not_confirmed', 'client_not_unambiguous']);
  const ambiguous = await prepareAlerts(scan, [fact()], { lookup: async () => ({ clients: [client, { ...client, client_id: ack.id }] }) }, policy);
  assert.equal(ambiguous.ready.length, 0);
  assert.equal(ambiguous.review[0].reason, 'client_not_unambiguous');
});

test('reenvio não duplica, remarcação e unidade distinta geram etapas separadas', async () => {
  const plan = await prepareAlerts(scan, [
    fact(), fact({ messageId: 'demo-b', processRef: 'teste-ramon-000' }),
    fact({ kind: 'vistoria_remarcada', scheduledFor: '2026-12-10' }),
    fact({ unit: 'UNIDADE FLUVIAL' }),
  ], bound, policy);
  assert.equal(plan.ready.length, 3);
  assert.equal(plan.review[0].reason, 'duplicate_event');
  assert.equal(new Set(plan.ready.map(x => x.key)).size, 3);
});

test('reenvio incompleto mantém prazo comprovado, fontes conflitantes não são publicáveis', async () => {
  const d = fact({ deadline: { date: '2026-12-12', proven: true, evidence: 'data_expressa_no_documento' } });
  const okay = await prepareAlerts(scan, [fact(), d], bound, policy);
  assert.equal(okay.ready[0].payload.proven_deadline, '2026-12-12');
  const conflicted = await prepareAlerts(scan, [d, fact({ scheduledFor: '2026-12-14' }), d], bound, policy);
  assert.equal(conflicted.ready.length, 0);
  assert.ok(conflicted.review.some(x => x.reason === 'conflicting_occurrence'));
});

test('protocolo não vira emissão, backfill é histórico, evento antigo recém-chegado não é arquivado só pela data', async () => {
  const item = fact({ kind: 'protocolo_realizado', originalDate: '2026-11-20', evidence: 'documento_oficial' });
  const live = await prepareAlerts(scan, [item], bound, policy);
  assert.equal(live.ready[0].payload.alert_type, 'protocolo');
  assert.equal(live.ready[0].payload.historical, false);
  const history = await prepareAlerts(scan, [item], bound, { ...policy, mode: 'backfill' });
  assert.equal(history.ready[0].payload.historical, true);
});

test('não publica sem ferramentas, sem chave da revisão exata ou após perda de acesso', async () => {
  let writes = 0;
  const radar = createRadarConnector({ tools: approvedTools.map(name => ({ name })), callTool: async name => {
    if (name === 'ramon_lookup_clients') return { content: [{ type: 'text', text: JSON.stringify({ clients: [client] }) }] };
    writes++; return ack;
  } });
  const plan = await prepareAlerts(scan, [fact()], radar, policy);
  assert.equal((await submitApproved(plan, radar)).status, 'preview');
  assert.equal((await submitApproved({ ...plan, complete: false }, radar, approve(plan))).status, 'incomplete_scan');
  assert.equal((await submitApproved(plan, { lookup: bound.lookup }, approve(plan))).status, 'radar_unavailable');
  assert.equal((await submitApproved(plan, radar, { enabled: true, approvedDigests: ['wrong'] })).status, 'no_approved_events');
  assert.equal((await submitApproved(plan, { ...radar, lookup: async () => ({ clients: [] }) }, approve(plan))).status, 'binding_changed');
  assert.equal(writes, 0);
  assert.equal((await submitApproved(plan, radar, approve(plan))).status, 'confirmed');
  assert.equal(writes, 1);
});

test('gravação incerta ou enviada para revisão interrompe o lote sem avançar', async () => {
  let calls = 0;
  const plan = await prepareAlerts(scan, [fact(), fact({ unit: 'Unidade Fluvial' })], bound, policy);
  const a = await submitApproved(plan, { ...bound, write: async () => { calls++; throw new Error('network'); } }, approve(plan));
  assert.equal(a.status, 'write_unconfirmed');
  assert.equal(calls, 1);
  const b = await submitApproved(plan, { ...bound, write: async () => ({ ...ack, review_state: 'in_review' }) }, approve(plan));
  assert.equal(b.status, 'radar_review_required');
  assert.deepEqual(b.sent, []);
});

test('prévia fictícia não transfere mensagem, anexo, endereço Gmail ou ID da origem', async () => {
  const output = await demo();
  assert.equal(output.summary, 'Vistoria agendada para 2026-12-09.');
  assert.match(output.source_ref, /^gmail-v1:[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(output), /demo-a|example\.invalid|body|attachments/);
});
