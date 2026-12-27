import { createHash } from 'node:crypto';

const EVENTS = Object.freeze({
  notificacao_emitida: ['notificacao', 'Notificação emitida', 'Verificar a exigência e definir o encaminhamento.'],
  exigencia_emitida: ['notificacao', 'Exigência emitida', 'Conferir os itens da exigência e organizar a resposta.'],
  vistoria_agendada: ['vistoria', 'Vistoria agendada', 'Conferir a documentação antes da visita.'],
  vistoria_remarcada: ['vistoria', 'Vistoria remarcada', 'Atualizar o planejamento para a nova data.'],
  vistoria_realizada: ['vistoria', 'Vistoria realizada', 'Conferir o registro da vistoria e os próximos passos.'],
  vistoria_cancelada: ['vistoria', 'Vistoria cancelada', 'Confirmar se será necessário reagendar.'],
  protocolo_realizado: ['protocolo', 'Protocolo confirmado', 'Acompanhar a análise do órgão.'],
  licenca_emitida: ['emissao', 'Licença emitida', 'Conferir a validade e as condicionantes no documento.'],
  outorga_emitida: ['emissao', 'Outorga emitida', 'Conferir a validade e as condicionantes no documento.'],
  autorizacao_emitida: ['emissao', 'Autorização emitida', 'Conferir o documento emitido.'],
  auto_lavrado: ['auto_infracao', 'Auto de infração emitido', 'Conferir a ciência e o prazo aplicável no documento.'],
});
const SOURCES = new Set(['documento_oficial', 'publicacao_oficial', 'confirmacao_operacional']);
const SIGNAL = /notifica|intima|exig.ncia|dilig.ncia|vistoria|protocolo|licen[cç]|outorga|autoriza[cç]|auto de infra[cç]|condicionante/i;
const NOISE = /newsletter|unsubscribe|marketing|alerta de seguran[cç]a|security alert|boletim publicit.rio/i;
const PRIVATE = /https?:|www\.|mail\.google|@|\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\(?\d{2}\)?\s?9?\d{4}-?\d{4}|[\r\n]/i;
const ID = /^[a-zA-Z0-9_-]{1,160}$/;
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const LOOKUP = 'ramon_lookup_clients';
const UPSERT = 'ramon_upsert_alert';

const norm = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
const clean = (value, size) => typeof value === 'string' && value.trim() && value.length <= size && !PRIVATE.test(value);
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
function localDate(instant) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Belem', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}
const opaqueSource = (mailboxRef, id) => 'gmail-v1:' + createHash('sha256').update(JSON.stringify([mailboxRef, id])).digest('hex');

function result(value) {
  // Accept the native connector result or the MCP text envelope; error content is never forwarded.
  if (!value || value.isError || value.error) throw new Error('connector_refused');
  const structured = value.structuredContent?.structuredContent ?? value.structuredContent;
  if (structured) return result(structured);
  if (Array.isArray(value.content)) {
    if (value.content.length !== 1 || value.content[0]?.type !== 'text') throw new Error('connector_invalid');
    return result(JSON.parse(value.content[0].text));
  }
  return value;
}

// These are different tool hosts. The Radar host has no Gmail methods.
export function createGmailReader(callTool, mailboxRef) {
  if (typeof callTool !== 'function' || !ID.test(mailboxRef)) throw new Error('gmail_not_configured');
  return {
    mailboxRef,
    profile: async () => result(await callTool('gmail_get_profile', { link_id: mailboxRef })),
    read: async messageIds => result(await callTool('gmail_batch_read_email', { link_id: mailboxRef, message_ids: messageIds })),
    page: async ({ after, token }) => result(await callTool('gmail_search_emails', {
      link_id: mailboxRef,
      query: `after:${after} -in:trash -in:spam -in:drafts -in:sent`,
      max_results: 50,
      ...(token ? { next_page_token: token } : {}),
    })),
  };
}

export function createRadarConnector({ tools, callTool }) {
  const names = new Set(tools.map(tool => typeof tool === 'string' ? tool : tool.name));
  return {
    lookup: names.has(LOOKUP) ? async query => result(await callTool(LOOKUP, { query })) : undefined,
    write: names.has(LOOKUP) && names.has(UPSERT) ? async payload => result(await callTool(UPSERT, payload)) : undefined,
  };
}

// Statutory emails/attachments are verified by the trusted reviewer outside this module.
// A subject is only a signal to inspect; Gmail access does not validate the issuer or the event.
export async function scanGmail(reader, { expectedEmail, after, maxPages = 10 }) {
  if (typeof expectedEmail !== 'string' || !expectedEmail.includes('@') || !Number.isSafeInteger(after) || after < 1
    || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 25) throw new Error('invalid_scan_config');
  const profile = await reader.profile();
  if (typeof profile.email !== 'string' || profile.email.toLowerCase() !== expectedEmail.trim().toLowerCase()) {
    throw new Error('gmail_profile_mismatch');
  }
  const out = [], ids = new Set(), pages = new Set();
  let token, seen = 0;
  for (let i = 0; i < maxPages; i++) {
    const data = await reader.page({ after, token });
    if (!Array.isArray(data.emails) || data.emails.length > 50) throw new Error('gmail_invalid_page');
    for (const mail of data.emails) {
      if (!mail || typeof mail.id !== 'string' || !ID.test(mail.id) || ids.has(mail.id)) continue;
      ids.add(mail.id); seen++;
      const subject = typeof mail.subject === 'string' ? mail.subject : '';
      const labels = Array.isArray(mail.labels) ? mail.labels : [];
      if (labels.some(label => ['SPAM', 'TRASH', 'DRAFT', 'SENT', 'CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL'].includes(label))
        || NOISE.test(subject) || !SIGNAL.test(subject + ' ' + (typeof mail.snippet === 'string' ? mail.snippet.slice(0, 500) : ''))) continue;
      // This envelope is returned to the private review stage, not sent to Radar.
      out.push({ id: mail.id, subject: subject.slice(0, 280), threadId: mail.thread_id ?? null, receivedAt: mail.email_ts ?? null });
    }
    token = data.next_page_token;
    if (!token) return { mailboxRef: reader.mailboxRef, complete: true, seen, candidates: out };
    if (typeof token !== 'string' || pages.has(token)) throw new Error('gmail_invalid_pagination');
    pages.add(token);
  }
  return { mailboxRef: reader.mailboxRef, complete: false, seen, candidates: out };
}

// Only the separately authorized reviewer can inspect selected message bodies.
export async function reviewSelected(reader, scan, selectedIds, extract) {
  if (scan.mailboxRef !== reader.mailboxRef || typeof extract !== 'function' || !Array.isArray(selectedIds)
    || selectedIds.length > 25) throw new Error('invalid_review_selection');
  const allowed = new Set(scan.candidates.map(item => item.id));
  const ids = [...new Set(selectedIds)];
  if (ids.some(id => !allowed.has(id))) throw new Error('not_in_scanned_mailbox');
  if (!ids.length) return [];
  const data = await reader.read(ids);
  if (!Array.isArray(data.responses) || data.responses.length !== ids.length) throw new Error('gmail_review_incomplete');
  const byId = new Map(data.responses.map(mail => [mail?.id, mail]));
  const facts = [];
  for (const id of ids) {
    const mail = byId.get(id);
    if (!mail || mail.error) throw new Error('gmail_review_incomplete');
    const events = await extract(mail);
    if (!Array.isArray(events) || events.length > 8) throw new Error('invalid_review_evidence');
    for (const event of events) if (event && typeof event === 'object') facts.push({ ...event, messageId: id });
  }
  return facts;
}

const issue = (source, reason) => ({ source, reason });
export async function prepareAlerts(scan, facts, radar, { earliest, now, mode = 'ongoing' }) {
  if (!date(earliest) || !(now instanceof Date) || !Number.isFinite(+now)
    || !['backfill', 'ongoing'].includes(mode)) throw new Error('invalid_review_config');
  const today = localDate(now);
  const inbox = new Set(scan.candidates.map(x => x.id)), report = [];
  const messageCounts = new Map();
  for (const item of facts) if (item?.messageId) messageCounts.set(item.messageId, (messageCounts.get(item.messageId) ?? 0) + 1);
  const ready = new Map(), ambiguous = new Set(), sourceClaims = new Map(), lookupCache = new Map();
  for (const item of facts) {
    if (!item || !inbox.has(item.messageId)) { report.push(issue(null, 'not_in_scanned_mailbox')); continue; }
    const source = opaqueSource(scan.mailboxRef, [item.messageId, item.occurrenceId ?? '']);
    if (messageCounts.get(item.messageId) > 1 && !clean(item.occurrenceId, 80)) {
      report.push(issue(source, 'occurrence_identity_required')); continue;
    }
    const decision = Object.hasOwn(EVENTS, item.kind) ? EVENTS[item.kind] : null;
    if (!decision || item.verified !== true || !SOURCES.has(item.evidence)) {
      report.push(issue(source, 'event_not_verified')); continue;
    }
    if (item.evidence === 'confirmacao_operacional' && !item.kind.startsWith('vistoria_')) {
      report.push(issue(source, 'official_evidence_required')); continue;
    }
    if (!date(item.originalDate) || item.originalDate < earliest || item.originalDate > today) {
      report.push(issue(source, 'occurrence_outside_scope')); continue;
    }
    const unit = item.unit ?? '';
    const processRef = item.processRef ?? '';
    if (!clean(item.clientName, 140) || (unit ? !clean(unit, 140) : item.unitApplicable !== false)
      || (processRef ? !clean(processRef, 120) : item.processRefApplicable !== false)) {
      report.push(issue(source, 'missing_or_unsafe_identity')); continue;
    }
    const schedule = ['vistoria_agendada', 'vistoria_remarcada'].includes(item.kind);
    if (schedule && (!date(item.scheduledFor) || item.scheduledFor < item.originalDate)) {
      report.push(issue(source, 'schedule_not_verified')); continue;
    }
    const deadline = item.deadline == null ? null : item.deadline;
    if (deadline && (!date(deadline.date) || deadline.date < item.originalDate || deadline.proven !== true
      || !['data_expressa_no_documento', 'data_expressa_pelo_orgao'].includes(deadline.evidence))) {
      report.push(issue(source, 'deadline_not_verified')); continue;
    }
    if (typeof radar.lookup !== 'function') { report.push(issue(source, 'radar_lookup_unavailable')); continue; }

    const expected = norm(item.clientName);
    if (!lookupCache.has(expected)) {
      try { lookupCache.set(expected, await radar.lookup(item.clientName.trim())); }
      catch { lookupCache.set(expected, null); }
    }
    const data = lookupCache.get(expected);
    if (!Array.isArray(data?.clients)) { report.push(issue(source, 'radar_lookup_failed')); continue; }
    const clients = data.clients.filter(c => typeof c?.name === 'string' && norm(c.name) === expected);
    if (clients.length !== 1 || typeof clients[0].client_id !== 'string' || !UUID.test(clients[0].client_id)) {
      report.push(issue(source, 'client_not_unambiguous')); continue;
    }
    const client = clients[0];
    if (unit && (!Array.isArray(client.units) || !client.units.some(known => typeof known === 'string' && norm(known) === norm(unit)))) {
      report.push(issue(source, 'unit_not_confirmed')); continue;
    }

    const [alertType, status, nextStep] = decision;
    const payload = {
      client_id: client.client_id, client_name: client.name, unit: unit.trim(), alert_type: alertType,
      event_kind: item.kind, process_ref: processRef.trim(), original_date: item.originalDate, status,
      summary: schedule ? `${status} para ${item.scheduledFor}.` : `${status}. Consulte a referência do processo.`,
      next_step: nextStep, source_ref: source,
      historical: mode === 'backfill',
      ...(deadline ? { proven_deadline: deadline.date, deadline_evidence: 'Data explícita confirmada na fonte oficial.' } : {}),
    };
    const key = JSON.stringify([payload.client_id.toLowerCase(), norm(payload.unit), norm(payload.process_ref),
      payload.alert_type, payload.event_kind, payload.original_date, schedule ? item.scheduledFor : '']);
    const claimedKey = sourceClaims.get(source);
    if (claimedKey && claimedKey !== key) {
      if (ready.get(claimedKey)?.payload.source_ref === source) ready.delete(claimedKey);
      ambiguous.add(claimedKey); ambiguous.add(key);
      report.push(issue(source, 'conflicting_occurrence')); continue;
    }
    sourceClaims.set(source, key);
    if (ambiguous.has(key)) continue;
    const existing = ready.get(key);
    if (existing) {
      // Conflicting dates are never resolved by array order. Incomplete resend never erases proof.
      if (existing.payload.summary !== payload.summary
        || (existing.payload.proven_deadline && payload.proven_deadline && existing.payload.proven_deadline !== payload.proven_deadline)) {
        ambiguous.add(key); ready.delete(key); report.push(issue(source, 'conflicting_occurrence'));
      } else if (!existing.payload.proven_deadline && payload.proven_deadline) {
        ready.set(key, { key, payload });
      } else {
        report.push(issue(source, 'duplicate_event'));
      }
    } else ready.set(key, { key, payload });
  }
  return { complete: scan.complete, ready: [...ready.values()], review: report };
}

// No write by default. A trusted operator controls both the live gate and the exact reviewed digest.
export const approvalDigest = ({ key, payload }) => createHash('sha256').update(JSON.stringify([key, payload])).digest('hex');
export async function submitApproved(plan, radar, { enabled = false, approvedDigests = [] } = {}) {
  if (!enabled) return { status: 'preview', sent: [] };
  if (!plan.complete) return { status: 'incomplete_scan', sent: [] };
  if (typeof radar.lookup !== 'function' || typeof radar.write !== 'function') return { status: 'radar_unavailable', sent: [] };
  const approved = new Set(approvedDigests), sent = [];
  for (const entry of plan.ready) {
    if (!approved.has(approvalDigest(entry))) continue;
    try {
      // Revalidate before any live write; the scope may have been revoked after preparation.
      const live = await radar.lookup(entry.payload.client_name);
      const matches = live?.clients?.filter(c => typeof c?.name === 'string' && norm(c.name) === norm(entry.payload.client_name));
      if (matches?.length !== 1 || matches[0].client_id !== entry.payload.client_id
        || (entry.payload.unit && (!Array.isArray(matches[0].units)
          || !matches[0].units.some(u => typeof u === 'string' && norm(u) === norm(entry.payload.unit))))) {
        return { status: 'binding_changed', sent };
      }
      const ack = await radar.write(entry.payload);
      if (ack?.ok !== true || typeof ack.id !== 'string' || !UUID.test(ack.id)
        || !['published', 'in_review', 'discarded'].includes(ack.review_state)) return { status: 'write_unconfirmed', sent };
      if (ack.review_state !== 'published') return { status: 'radar_review_required', sent };
      sent.push({ key: entry.key, radarId: ack.id, created: ack.created === true, historical: ack.historical === true });
    } catch {
      return { status: 'write_unconfirmed', sent };
    }
  }
  return { status: sent.length ? 'confirmed' : 'no_approved_events', sent };
}
