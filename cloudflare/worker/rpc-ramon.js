// Funções do Ramon (ChatGPT), traduzidas de plpgsql: ramon_lookup_clients e ramon_upsert_alert.
// Não ficam na API pública (no Supabase o papel anon não as executa): só a rota
// /functions/v1/ramon-alerts (ramon.js), depois do token, as chama. Conferidas em
// tests/parity-ramon.test.mjs. Os gatilhos de client_alerts estão em writeClientAlert (rpc-pin.js).
import { nowTs, fromDb } from './core.js';
import { norm, writeClientAlert } from './rpc-pin.js';

const P = 'radar_team_private_';
const UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;
// Mesma expressão do Postgres (~*): nada visível no painel com link, e-mail, CPF ou telefone.
const PRIVATE = /(https?:\/\/|www\.|mail\.google|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\(?\d{2}\)?\s?9?\d{4}-?\d{4})/i;
const btrim = (text) => String(text ?? '').replace(/^ +| +$/g, '');
const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
// shortcut: ordem por nome como o Postgres em pt/en (collation do Supabase); o PGlite dos testes usa C.
const byName = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// '' e datas impossíveis dão erro (como ''::date); null fica null.
function toDate(value) {
  if (value == null) return null;
  const text = String(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error('invalid_date');
  const day = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== text) throw new Error('invalid_date');
  return text;
}
const ramonEnabled = async (ctx) => Boolean(await ctx.first(`SELECT 1 AS ok FROM ${P}integrations WHERE id = 'ramon' AND enabled = 1`));

export async function ramonLookupClients(ctx, { p_query }) {
  const q = norm(p_query);
  if (q.length < 2 || q.length > 140 || !(await ramonEnabled(ctx))) return [];
  const clients = (await ctx.all(ctx.executor === 'gmail_projetos'
    ? "SELECT id, name FROM clients WHERE is_active = 1 AND client_type = 'AC'"
    : `SELECT c.id, c.name FROM clients c JOIN client_collaborator_assignments a ON a.client_id = c.id
       WHERE c.is_active = 1 AND c.client_type = 'AC' AND a.collaborator_id = ?`, ...(ctx.executor === 'gmail_projetos' ? [] : [ctx.actorId])))
    .filter((c) => norm(c.name).includes(q)).sort(byName).slice(0, 10);
  const out = [];
  for (const c of clients) {
    const units = await ctx.all(`SELECT unit_normalized FROM ${P}confirmed_client_units WHERE client_id = ?`, c.id);
    out.push({ client_id: c.id, name: c.name, units: units.map((u) => u.unit_normalized) });
  }
  return out;
}

export async function ramonUpsertAlert(ctx, { p }) {
  p = p ?? {};
  if (!(await ramonEnabled(ctx))) return fail('integration_disabled');
  let date; let deadline;
  try {
    date = toDate(p.original_date);
    deadline = toDate(p.proven_deadline === '' ? null : p.proven_deadline);
  } catch {
    return fail('invalid_date');
  }
  const name = btrim(p.client_name);
  const unit = btrim(p.unit);
  const type = p.alert_type ?? null;
  const kind = norm(p.event_kind);
  const processRef = btrim(p.process_ref);
  const text = (v) => (v == null ? '' : String(v));
  if (!name || !kind || date == null || !text(p.summary) || !text(p.status) || !text(p.next_step)) return fail('missing_fields');
  if (!['notificacao', 'vistoria', 'protocolo', 'emissao', 'auto_infracao'].includes(type)) return fail('invalid_alert_type');
  if (deadline != null && !btrim(p.deadline_evidence)) return fail('deadline_needs_evidence');
  const visible = [unit, processRef, kind, p.summary, p.status, p.next_step, p.deadline_evidence].filter((v) => v != null).join(' ');
  if (PRIVATE.test(visible)) return fail('private_data_not_allowed');

  let client = null; let clientId = null; let review = 'published'; let reason = null;
  if (p.client_id != null && p.client_id !== '') {
    if (!UUID.test(String(p.client_id))) return fail('client_not_found');
    clientId = String(p.client_id).toLowerCase().replace(/^(.{8})-?(.{4})-?(.{4})-?(.{4})-?(.{12})$/, '$1-$2-$3-$4-$5');
    const raw = await ctx.first('SELECT * FROM clients WHERE id = ?', clientId);
    if (!raw) return fail('client_not_found');
    client = fromDb('clients', raw);
    if (!client.is_active) return fail('client_inactive');
    if (ctx.executor !== 'gmail_projetos' && !(await ctx.first(
      'SELECT 1 AS ok FROM client_collaborator_assignments WHERE client_id = ? AND collaborator_id = ?', clientId, ctx.actorId))) return fail('client_out_of_scope');
    if (norm(client.name) !== norm(name)) return fail('client_mismatch', { expected_name: client.name });
    const towns = client.municipios ?? [];
    if (unit && !towns.some((m) => norm(m) === norm(unit) || norm(String(m).split(' - ')[0]) === norm(unit))) {
      review = 'in_review'; reason = 'unit_not_confirmed';
    }
  } else {
    if (ctx.executor !== 'gmail_projetos') return fail('client_out_of_scope');
    const inactive = await ctx.all('SELECT name FROM clients WHERE is_active = 0');
    if (inactive.some((c) => norm(c.name) === norm(name))) return fail('client_inactive');
    review = 'in_review'; reason = 'client_not_confirmed';
  }

  const key = p.source_ref ? `source:${p.source_ref}` : [clientId ?? `?${norm(name)}`, norm(unit), norm(processRef), type, kind, date].join('|');
  // Alertas do mesmo cliente (ou do mesmo nome, sem cliente) e processo: base das duas regras de histórico.
  const sameProcess = (await ctx.all(`SELECT * FROM ${P}client_alerts WHERE integration_id = 'ramon' AND client_id IS ?`, clientId))
    .map((row) => fromDb(`${P}client_alerts`, row))
    // shortcut: without a process reference, do not infer that unrelated notices are remarcations; add confirmed thread linkage when needed.
    .filter((a) => processRef && norm(a.process_ref) === norm(processRef) && norm(a.unit) === norm(unit));
  let historical = p.historical === true || p.historical === 'true';
  // Evento mais antigo que outro já guardado do mesmo processo é histórico: sem aviso.
  if (sameProcess.some((a) => a.event_key !== key && (clientId != null || norm(a.client_name_reported) === norm(name)) && a.original_date > date)) historical = true;

  const existing = sameProcess.find((a) => a.event_key === key || (p.source_ref && a.source_ref === p.source_ref))
    ?? (p.source_ref ? await ctx.first(`SELECT * FROM ${P}client_alerts WHERE integration_id = 'ramon' AND source_ref = ?`, p.source_ref).then((row) => (row ? fromDb(`${P}client_alerts`, row) : null)) : null)
    ?? (await ctx.first(`SELECT * FROM ${P}client_alerts WHERE integration_id = 'ramon' AND event_key = ?`, key).then((row) => (row ? fromDb(`${P}client_alerts`, row) : null)));
  if (existing?.client_id && clientId && existing.client_id !== clientId) return fail('source_ref_conflict');
  const now = nowTs();
  const statements = [];
  let alertId; let saved;
  if (existing) {
    alertId = existing.id;
    saved = {
      ...existing, client_id: clientId ?? existing.client_id, client_name_reported: client?.name ?? name,
      unit, process_ref: processRef, alert_type: type, event_kind: kind, original_date: date,
      summary: p.summary, status: p.status, proven_deadline: deadline ?? existing.proven_deadline,
      deadline_evidence: deadline == null ? existing.deadline_evidence : p.deadline_evidence, next_step: p.next_step,
      source_ref: (p.source_ref ?? '') !== '' ? p.source_ref : existing.source_ref,
      review_state: existing.review_state === 'discarded' ? existing.review_state : review,
      review_reason: reason, is_historical: (Boolean(existing.is_historical) && existing.original_date === date) || historical,
      notify: review === 'published' && !historical && (existing.notify || existing.review_state !== 'published' || existing.original_date !== date), updated_at: now,
    };
    statements.push(...await writeClientAlert(ctx, saved, existing));
    // Data ou prazo novo reabre o alerta concluído no mural, para o prazo não ficar escondido.
    if (saved.original_date !== existing.original_date || saved.proven_deadline !== existing.proven_deadline) {
      statements.push(ctx.stmt(`UPDATE ${P}client_alert_progress SET completed_at = NULL, changed_by = ?
        WHERE alert_id = ? AND completed_at IS NOT NULL`, ctx.actorId, alertId));
    }
  } else {
    alertId = crypto.randomUUID();
    saved = {
      id: alertId, integration_id: 'ramon', event_key: key, client_id: clientId, client_name_reported: client?.name ?? name, unit,
      process_ref: processRef, alert_type: type, event_kind: kind, summary: p.summary, original_date: date, status: p.status,
      proven_deadline: deadline, deadline_evidence: p.deadline_evidence === '' ? null : (p.deadline_evidence ?? null), next_step: p.next_step,
      source_ref: (p.source_ref ?? '') === '' ? null : p.source_ref, review_state: review, review_reason: reason,
      is_historical: historical, notify: review === 'published' && !historical, created_at: now, updated_at: now,
    };
    statements.push(...await writeClientAlert(ctx, saved));
    if (!historical) {
      for (const old of sameProcess.filter((a) => a.original_date < date)) {
        statements.push(...await writeClientAlert(ctx, { ...old, is_historical: true, notify: false }, old));
      }
    }
  }
  statements.push(ctx.stmt(`UPDATE ${P}integrations SET last_used_at = ? WHERE id = 'ramon'`, now));
  await ctx.db.batch(statements);
  const final = fromDb(`${P}client_alerts`, await ctx.first(`SELECT review_state, is_historical FROM ${P}client_alerts WHERE id = ?`, alertId));
  return { ok: true, id: alertId, created: !existing, review_state: final.review_state, review_reason: reason, historical: Boolean(final.is_historical) };
}
