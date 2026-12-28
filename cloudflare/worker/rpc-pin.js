// Acesso por PIN e alertas da equipe (radar_team_*), traduzidos de plpgsql.
// Fonte: funções public.radar_team_* e radar_team_private.* do Postgres (veja a lista em
// docs/cloudflare/PLANO-MIGRACAO-CLOUDFLARE.md). Conferidas em tests/parity-pin.test.mjs.
// Diferenças de forma (mesmo comportamento):
//   - token_hash: sha256 em hexadecimal (no Postgres era bytea);
//   - PIN: bcrypt custo 10, como o crypt(..., gen_salt('bf',10)) do pgcrypto — hashes antigos valem.
import bcrypt from 'bcryptjs';
import { nowTs, fromDb, raise } from './core.js';

const P = 'radar_team_private_';
const TOKEN = /^[0-9a-f]{64}$/;
const later = (ts, now = Date.now()) => ts != null && Date.parse(ts) > now;
const addMs = (ms) => new Date(Date.now() + ms).toISOString().replace('Z', '+00:00');
const utcToday = () => new Date().toISOString().slice(0, 10);

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
const randomHex = (bytes) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// radar_team_private.session_collaborator: colaborador ativo da sessão válida, ou null.
export async function sessionCollaborator(ctx, token) {
  if (typeof token !== 'string' || !TOKEN.test(token)) return null;
  const row = await ctx.first(
    `SELECT c.id, c.name, s.expires_at FROM ${P}sessions s
     JOIN ${P}pin_accounts a ON a.collaborator_id = s.collaborator_id AND a.enabled = 1
     JOIN collaborators c ON c.id = s.collaborator_id AND c.is_active = 1
     WHERE s.token_hash = ?`, await sha256Hex(token));
  return row && later(row.expires_at) ? row : null;
}
export const isTeamAdmin = async (ctx, id) => Boolean(await ctx.first("SELECT 1 AS ok FROM collaborators WHERE id = ? AND role = 'admin'", id));
const isAlertAdmin = async (ctx, id) => Boolean(await ctx.first(`SELECT 1 AS ok FROM ${P}alert_admins WHERE collaborator_id = ?`, id));

// PIN fraco: todos os dígitos iguais ou sequência crescente/decrescente.
const weakPin = (pin) => /^(\d)\1+$/.test(pin) || '01234567890123456789'.includes(pin) || '98765432109876543210'.includes(pin);

// Ponte da virada (onda 6): os PINs ficam no Supabase antigo (esquema privado, fora da cópia).
// Quem ainda não tem conta de PIN no D1 tem o PIN conferido uma vez lá; se o Supabase aceitar,
// o mesmo PIN vira hash bcrypt aqui e o login segue normal. Sem resposta, nega: nunca vira
// "primeiro acesso" (seria cadastrar PIN novo para qualquer um). Conta zerada pelo admin já existe
// no D1, então cadastra PIN novo sem passar aqui. Desligar: apagar LEGACY_SUPABASE_URL/KEY.
async function legacyEnter(ctx, collaborator, pin) {
  const { LEGACY_SUPABASE_URL: base, LEGACY_SUPABASE_KEY: key } = ctx.env;
  const call = (fn, body) => fetch(`${base.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  let answer;
  try {
    const response = await call('radar_team_pin_enter', { p_collaborator: collaborator, p_pin: pin });
    if (!response.ok) return { ok: false };
    answer = await response.json();
  } catch {
    return { ok: false };
  }
  if (!answer?.ok) return { ok: false, ...('blocked' in (answer ?? {}) ? { blocked: answer.blocked } : {}), ...(answer?.weak ? { weak: true } : {}) };
  if (answer.token) await call('radar_team_pin_exit', { p_token: answer.token }).catch(() => {}); // não deixa sessão aberta lá
  await ctx.run(`INSERT INTO ${P}pin_accounts (collaborator_id, pin_hash) VALUES (?, ?) ON CONFLICT (collaborator_id) DO NOTHING`, collaborator, await bcrypt.hash(pin, 10));
  return null;
}

async function pinEnter(ctx, { p_collaborator, p_pin, p_code = null }) {
  if (p_pin == null || !/^[0-9]{4,8}$/.test(p_pin) || (p_code != null && !/^[0-9a-f]{48}$/.test(p_code))) return { ok: false };
  if (!(await ctx.first('SELECT 1 AS ok FROM collaborators WHERE id = ? AND is_active = 1 AND is_service_account = 0', p_collaborator))) return { ok: false };
  if (ctx.env?.LEGACY_SUPABASE_URL && ctx.env?.LEGACY_SUPABASE_KEY
    && !(await ctx.first(`SELECT 1 AS ok FROM ${P}pin_accounts WHERE collaborator_id = ?`, p_collaborator))) {
    if (p_code != null) return { ok: false };
    const refused = await legacyEnter(ctx, p_collaborator, p_pin);
    if (refused) return refused;
  }
  const account = await ctx.first(`SELECT * FROM ${P}pin_accounts WHERE collaborator_id = ?`, p_collaborator);
  if (!account) return { ok: false };
  const now = Date.now();
  const blocked = account.blocked_until == null ? null : later(account.blocked_until, now);
  if (!account.enabled || blocked) return { ok: false, blocked };
  if (account.pin_hash == null) {
    if (!p_code || !/^[0-9]{6,8}$/.test(p_pin) || !later(account.enrollment_expires_at, now) || account.enrollment_hash !== await sha256Hex(p_code)) return { ok: false };
    if (weakPin(p_pin)) return { ok: false, weak: true };
    const enrolled = await ctx.run(`UPDATE ${P}pin_accounts SET pin_hash = ?, enrollment_hash = NULL, enrollment_expires_at = NULL, failures = 0, blocked_until = NULL
      WHERE collaborator_id = ? AND pin_hash IS NULL AND enrollment_hash = ? AND enrollment_expires_at > ?`,
      await bcrypt.hash(p_pin, 10), p_collaborator, account.enrollment_hash, nowTs());
    if (!enrolled.meta.changes) return { ok: false };
  } else {
    // Conta a tentativa antes de conferir o PIN, num só comando: pedidos simultâneos não furam o
    // limite de 5. O acerto zera a contagem logo abaixo.
    const counted = await ctx.run(`UPDATE ${P}pin_accounts SET failures = CASE WHEN blocked_until IS NOT NULL THEN 1 ELSE failures + 1 END,
      blocked_until = CASE WHEN failures >= 4 THEN ? ELSE NULL END
      WHERE collaborator_id = ? AND enabled = 1 AND (blocked_until IS NULL OR julianday(blocked_until) <= julianday('now'))`, addMs(15 * 60_000), p_collaborator);
    if (!counted.meta.changes) return { ok: false, blocked: true };
    if (p_code != null || !(await bcrypt.compare(p_pin, account.pin_hash))) return { ok: false };
  }
  const token = randomHex(32);
  await ctx.db.batch([
    ctx.stmt(`UPDATE ${P}pin_accounts SET failures = 0, blocked_until = NULL WHERE collaborator_id = ?`, p_collaborator),
    ctx.stmt(`INSERT INTO ${P}sessions (token_hash, collaborator_id, expires_at) VALUES (?, ?, ?)`, await sha256Hex(token), p_collaborator, addMs(30 * 86_400_000)),
  ]);
  return { ok: true, token, collaborator_id: p_collaborator };
}

async function pinExit(ctx, { p_token }) {
  if (typeof p_token === 'string' && TOKEN.test(p_token)) await ctx.run(`DELETE FROM ${P}sessions WHERE token_hash = ?`, await sha256Hex(p_token));
  return undefined; // RETURNS void
}

async function pinSession(ctx, { p_token }) {
  const session = await sessionCollaborator(ctx, p_token);
  return session ? { ok: true, collaborator_id: session.id } : { ok: false };
}

async function pinStatus(ctx, { p_token }) {
  const session = await sessionCollaborator(ctx, p_token);
  if (!session || !(await isTeamAdmin(ctx, session.id))) return { ok: false };
  const rows = await ctx.all(`SELECT c.id, c.name, a.pin_hash, a.blocked_until FROM collaborators c
    LEFT JOIN ${P}pin_accounts a ON a.collaborator_id = c.id WHERE c.is_active = 1 ORDER BY c.name`);
  const now = Date.now();
  return { ok: true, people: rows.map((row) => ({ collaborator_id: row.id, name: row.name, has_pin: row.pin_hash != null, blocked: later(row.blocked_until, now) })) };
}

async function pinEnrollmentState(ctx, { p_collaborator }) {
  const row = await ctx.first(`SELECT a.pin_hash, a.enrollment_hash, a.enrollment_expires_at FROM ${P}pin_accounts a
    JOIN collaborators c ON c.id = a.collaborator_id AND c.is_active = 1
    WHERE a.collaborator_id = ? AND a.enabled = 1`, p_collaborator);
  return { can_create: Boolean(row && row.pin_hash == null && row.enrollment_hash && later(row.enrollment_expires_at)) };
}

async function pinReset(ctx, { p_token, p_collaborator }) {
  const session = await sessionCollaborator(ctx, p_token);
  if (!session || !(await isTeamAdmin(ctx, session.id))) return { ok: false };
  if (!(await ctx.first('SELECT 1 AS ok FROM collaborators WHERE id = ? AND is_active = 1 AND is_service_account = 0', p_collaborator))) return { ok: false };
  const code = randomHex(24);
  await ctx.db.batch([
    ctx.stmt(`INSERT INTO ${P}pin_accounts (collaborator_id, pin_hash, enrollment_hash, enrollment_expires_at, failures, blocked_until, enabled)
      VALUES (?, NULL, ?, ?, 0, NULL, 1) ON CONFLICT (collaborator_id) DO UPDATE SET pin_hash = NULL,
      enrollment_hash = excluded.enrollment_hash, enrollment_expires_at = excluded.enrollment_expires_at,
      failures = 0, blocked_until = NULL, enabled = 1`, p_collaborator, await sha256Hex(code), addMs(48 * 60 * 60_000)),
    ctx.stmt(`DELETE FROM ${P}sessions WHERE collaborator_id = ?`, p_collaborator),
    ctx.stmt(`INSERT INTO activity_logs (user_name, action_type, entity_type, entity_id, entity_name, description)
      SELECT a.name, 'pin_reset', 'collaborator', t.id, t.name, 'PIN de acesso redefinido por ' || a.name
      FROM collaborators a, collaborators t WHERE a.id = ? AND t.id = ?`, session.id, p_collaborator),
  ]);
  return { ok: true, code };
}

async function alertsRead(ctx, { p_token }) {
  const session = await sessionCollaborator(ctx, p_token);
  if (!session) return { ok: false };
  const alerts = await ctx.all(`SELECT * FROM ${P}alerts ORDER BY date_on IS NULL, date_on, updated_at DESC, external_key LIMIT 300`);
  return { ok: true, collaborator_id: session.id, name: session.name, alerts: alerts.map((row) => fromDb(`${P}alerts`, row)) };
}

async function clientAlertsRead(ctx, { p_token }) {
  const session = await sessionCollaborator(ctx, p_token);
  if (!session) return { ok: false };
  const admin = await isAlertAdmin(ctx, session.id);
  const rows = await ctx.all(`SELECT a.*, r.read_at, p.pinned_at, p.completed_at,
      CASE WHEN a.review_state = 'published' AND EXISTS (
        SELECT 1 FROM clients c WHERE c.id = a.client_id AND c.is_active = 1 AND c.client_type = 'AC'
      ) THEN 1 ELSE 0 END AS can_update_progress
    FROM ${P}client_alerts a
    LEFT JOIN ${P}client_alert_reads r ON r.alert_id = a.id AND r.collaborator_id = ?
    LEFT JOIN ${P}client_alert_progress p ON p.alert_id = a.id
    WHERE a.review_state <> 'discarded' AND (? OR (a.review_state = 'published'
      AND a.client_id IN (SELECT x.client_id FROM ${P}alert_client_access x WHERE x.collaborator_id = ?)))
    ORDER BY p.pinned_at IS NULL, a.is_historical, a.original_date DESC LIMIT 400`, session.id, admin ? 1 : 0, session.id);
  // jsonb_agg ordena de novo por (is_historical, original_date desc, updated_at desc).
  rows.sort((a, b) => a.is_historical - b.is_historical || String(b.original_date).localeCompare(String(a.original_date)) || Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const alerts = rows.map((row) => fromDb(`${P}client_alerts`, row)).map((a) => ({
    id: a.id, client_id: a.client_id, client_name: a.client_name_reported, unit: a.unit, alert_type: a.alert_type, event_kind: a.event_kind,
    summary: a.summary, original_date: a.original_date, status: a.status, proven_deadline: a.proven_deadline, deadline_evidence: a.deadline_evidence,
    next_step: a.next_step, review_state: a.review_state, review_reason: a.review_reason, is_historical: a.is_historical, notify: a.notify, updated_at: a.updated_at,
    read_at: a.read_at, pinned_at: a.pinned_at, completed_at: a.completed_at, can_update_progress: Boolean(a.can_update_progress),
  }));
  return { ok: true, is_admin: admin, alerts };
}

// radar_team_private.norm: sem acento, minúsculas, espaços simples.
const ACCENTS = ['ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç', 'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'];
export const norm = (text) => [...String(text ?? '')].map((ch) => { const i = ACCENTS[0].indexOf(ch); return i < 0 ? ch : ACCENTS[1][i]; }).join('')
  .toLowerCase().replace(/\s+/g, ' ').trim();

// Gatilhos guard_client_alert (BEFORE) + audit_client_alert (AFTER) de client_alerts, em JS:
// recebe a linha nova (e a antiga no UPDATE) e devolve os comandos para gravar as duas coisas.
export async function writeClientAlert(ctx, row, old = null) {
  const next = { ...row };
  if (ctx.actorId) {
    next.created_by_collaborator_id = old?.created_by_collaborator_id ?? ctx.actorId;
    next.updated_by_collaborator_id = ctx.actorId;
  }
  if (next.client_id != null && !(await ctx.first("SELECT 1 AS ok FROM clients WHERE id = ? AND is_active = 1 AND client_type = 'AC'", next.client_id))) {
    throw raise('client_not_active_ac');
  }
  const confirmed = next.client_id && !next.unit
    ? { ok: 1 }
    : await ctx.first(`SELECT 1 AS ok FROM ${P}confirmed_client_units WHERE client_id = ? AND unit_normalized = ?`, next.client_id, norm(next.unit));
  if (next.review_state !== 'discarded' && !confirmed) {
    next.review_state = 'in_review';
    next.review_reason = next.client_id == null ? 'client_not_confirmed' : 'unit_not_confirmed';
  } else if (next.review_state !== 'discarded' && next.client_id != null) {
    next.review_state = 'published';
    next.review_reason = null;
  }
  if (next.original_date < utcToday()) next.is_historical = true;
  if (next.review_state !== 'published' || next.is_historical) next.notify = false;
  if (old) next.notify = false;
  const table = `${P}client_alerts`;
  const columns = Object.keys(next);
  const values = columns.map((column) => (typeof next[column] === 'boolean' ? (next[column] ? 1 : 0) : next[column]));
  const write = old
    ? ctx.stmt(`UPDATE ${table} SET ${columns.map((c) => `"${c}" = ?`).join(', ')} WHERE id = ?`, ...values, old.id)
    : ctx.stmt(`INSERT INTO ${table} (${columns.map((c) => `"${c}"`).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`, ...values);
  const event = ctx.stmt(`INSERT INTO ${P}client_alert_events (alert_id, operation, before_data, after_data, actor_collaborator_id) VALUES (?, ?, ?, ?, ?)`,
    next.id, old ? 'UPDATE' : 'INSERT', old ? JSON.stringify(old) : null, JSON.stringify(next), ctx.actorId ?? null);
  return [write, event];
}

async function clientAlertReview(ctx, { p_token, p_id, p_action }) {
  const session = await sessionCollaborator(ctx, p_token);
  if (!session || !(await isAlertAdmin(ctx, session.id))) return { ok: false, error: 'forbidden' };
  ctx.actorId = session.id;
  const raw = await ctx.first(`SELECT * FROM ${P}client_alerts WHERE id = ?`, p_id);
  if (!raw) return { ok: false, error: 'not_found' };
  const old = fromDb(`${P}client_alerts`, raw);
  if (p_action === 'discard') {
    await ctx.db.batch(await writeClientAlert(ctx, { ...old, review_state: 'discarded', notify: false, updated_at: nowTs() }, old));
  } else if (p_action === 'confirm_unit') {
    if (old.client_id == null || !(await ctx.first("SELECT 1 AS ok FROM clients WHERE id = ? AND is_active = 1 AND client_type = 'AC'", old.client_id))) {
      return { ok: false, error: 'client_not_confirmed' };
    }
    await ctx.run(`INSERT INTO ${P}confirmed_client_units (client_id, unit_normalized) VALUES (?, ?) ON CONFLICT DO NOTHING`, old.client_id, norm(old.unit));
    await ctx.db.batch(await writeClientAlert(ctx, { ...old, review_state: 'published', review_reason: null, updated_at: nowTs() }, old));
  } else {
    return { ok: false, error: 'invalid_action' };
  }
  return { ok: true };
}

const PROGRESS_ACTIONS = new Set(['read', 'unread', 'pin', 'unpin', 'complete', 'reopen']);

async function clientAlertProgress(ctx, { p_token, p_alert_id, p_action }) {
  const session = await sessionCollaborator(ctx, p_token);
  if (!session) return { ok: false, error: 'forbidden' };
  if (!PROGRESS_ACTIONS.has(p_action)) return { ok: false, error: 'invalid_action' };
  if (typeof p_alert_id !== 'string' || !p_alert_id || p_alert_id.length > 128) return { ok: false, error: 'not_found' };

  // Recheck carteira and session in the conditional write; missing and hidden are indistinguishable.
  const scope = `SELECT a.id FROM ${P}client_alerts a
    JOIN clients c ON c.id = a.client_id AND c.is_active = 1 AND c.client_type = 'AC'
    WHERE a.id = ? AND a.review_state = 'published'
    AND (EXISTS (SELECT 1 FROM ${P}alert_admins WHERE collaborator_id = ?)
      OR EXISTS (SELECT 1 FROM ${P}alert_client_access WHERE collaborator_id = ? AND client_id = a.client_id))
    AND EXISTS (SELECT 1 FROM ${P}sessions s
      JOIN ${P}pin_accounts p ON p.collaborator_id = s.collaborator_id AND p.enabled = 1
      JOIN collaborators co ON co.id = s.collaborator_id AND co.is_active = 1 AND co.is_service_account = 0
      WHERE s.token_hash = ? AND s.collaborator_id = ? AND julianday(s.expires_at) > julianday('now'))`;
  const scoped = [p_alert_id, session.id, session.id, await sha256Hex(p_token), session.id];
  const reads = `${P}client_alert_reads`;
  const progress = `${P}client_alert_progress`;
  const stamp = nowTs();
  let mutation;
  if (p_action === 'read') {
    mutation = ctx.stmt(`INSERT INTO ${reads} (alert_id, collaborator_id, read_at)
      SELECT id, ?, ? FROM (${scope}) WHERE 1 ON CONFLICT (alert_id, collaborator_id) DO NOTHING`, session.id, stamp, ...scoped);
  } else if (p_action === 'unread') {
    mutation = ctx.stmt(`DELETE FROM ${reads} WHERE alert_id IN (${scope}) AND collaborator_id = ?`, ...scoped, session.id);
  } else if (p_action === 'pin') {
    mutation = ctx.stmt(`INSERT INTO ${progress} (alert_id, pinned_at, changed_by)
      SELECT id, ?, ? FROM (${scope}) WHERE 1
      ON CONFLICT (alert_id) DO UPDATE SET pinned_at = excluded.pinned_at, changed_by = excluded.changed_by
      WHERE completed_at IS NULL AND pinned_at IS NULL`, stamp, session.id, ...scoped);
  } else if (p_action === 'complete') {
    mutation = ctx.stmt(`INSERT INTO ${progress} (alert_id, completed_at, changed_by)
      SELECT id, ?, ? FROM (${scope}) WHERE 1
      ON CONFLICT (alert_id) DO UPDATE SET pinned_at = NULL, completed_at = excluded.completed_at, changed_by = excluded.changed_by
      WHERE completed_at IS NULL`, stamp, session.id, ...scoped);
  } else {
    const column = p_action === 'unpin' ? 'pinned_at' : 'completed_at';
    mutation = ctx.stmt(`UPDATE ${progress} SET ${column} = NULL, changed_by = ?
      WHERE alert_id IN (${scope}) AND ${column} IS NOT NULL`, session.id, ...scoped);
  }
  const [, reread] = await ctx.db.batch([mutation, ctx.stmt(`SELECT r.read_at, p.pinned_at, p.completed_at
    FROM (${scope}) a LEFT JOIN ${reads} r ON r.alert_id = a.id AND r.collaborator_id = ?
    LEFT JOIN ${progress} p ON p.alert_id = a.id`, ...scoped, session.id)]);
  const result = reread.results?.[0];
  if (!result) return { ok: false, error: 'not_found' };
  if (p_action === 'pin' && result.completed_at) return { ok: false, error: 'already_completed' };
  return { ok: true, ...result };
}

export const PIN_RPC = {
  radar_team_pin_enter: pinEnter,
  radar_team_pin_exit: pinExit,
  radar_team_session: pinSession,
  radar_team_pin_status: pinStatus,
  radar_team_pin_enrollment_state: pinEnrollmentState,
  radar_team_pin_issue_enrollment: pinReset,
  radar_team_pin_reset: pinReset,
  radar_team_alerts_read: alertsRead,
  radar_team_client_alerts_read: clientAlertsRead,
  radar_team_client_alerts_progress: clientAlertProgress,
  radar_team_client_alert_review: clientAlertReview,
};
