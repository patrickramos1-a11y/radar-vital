// Offline fixture only; reserved .invalid mailbox and invented identifiers.
import { createGmailReader, createRadarConnector, prepareAlerts, reviewSelected, scanGmail } from './flow.mjs';

export const client = { client_id: '10000000-0000-4000-8000-000000000001', name: 'Cliente Teste', units: ['unidade piloto', 'unidade fluvial'] };
export const fixture = { id: 'demo-a', subject: 'Vistoria agendada', labels: ['INBOX'], email_ts: '2026-12-03T12:00:00Z' };
export const example = {
  verified: true, evidence: 'confirmacao_operacional', kind: 'vistoria_agendada',
  originalDate: '2026-12-03', scheduledFor: '2026-12-09', clientName: 'Cliente Teste',
  unit: 'Unidade Piloto', processRef: 'TESTE-RAMON-000',
};
export const policy = { now: new Date('2026-12-03T15:00:00Z'), earliest: '2026-11-01' };
export const mailbox = 'projetos@example.invalid';
export const approvedTools = ['ramon_lookup_clients', 'ramon_upsert_alert'];

export async function demo() {
  const reader = createGmailReader(async name => {
    if (name === 'gmail_get_profile') return { email: mailbox };
    if (name === 'gmail_search_emails') return { emails: [fixture] };
    if (name === 'gmail_batch_read_email') return { responses: [fixture] };
    throw new Error('unexpected_demo_call');
  }, 'mailbox-demo');
  const radar = createRadarConnector({ tools: approvedTools, callTool: async name => {
    if (name !== 'ramon_lookup_clients') throw new Error('writes_forbidden_in_demo');
    return { clients: [client] };
  } });
  const scan = await scanGmail(reader, { expectedEmail: mailbox, after: 1796112000 });
  const reviewed = await reviewSelected(reader, scan, [fixture.id], async () => [example]);
  const plan = await prepareAlerts(scan, reviewed, radar, policy);
  return plan.ready[0]?.payload;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  console.log(JSON.stringify({ preview: true, alert: await demo() }, null, 2));
}
