/**
 * Adaptador privado do Painel AC. O router e o verificador OAuth de produção
 * ainda não estão ligados; não expor esta função pela API anon.
 * validateBearer deve verificar assinatura/introspecção e OAuth client antes de
 * devolver claims cujo executor vem da concessão da identidade (issuer +
 * subject) verificada para esse contexto, nunca só do client_id nem da entrada.
 */
export class RamonAccessError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const deny = (status, code) => { throw new RamonAccessError(status, code); };
const allowedExecutors = new Set(['gestao', 'principal', 'agendado']);
const bearerPattern = /^Bearer ([A-Za-z0-9._~+\/=-]{1,8192})$/i;

export function createRamonAcReader({ db, validateBearer, issuer, audience }) {
  if (!db || typeof validateBearer !== 'function' || !issuer || !audience) {
    throw new TypeError('ramon_oauth_configuration_required');
  }
  const sql = `
    SELECT c.id AS clientId, c.name AS clientName, u.unit_normalized AS unit
    FROM radar_team_private_ramon_executor_grants g
    JOIN collaborators p ON p.id = g.collaborator_id AND p.is_active = 1
      AND p.role = 'colaborador' AND p.is_central_only = 0
    JOIN client_collaborator_assignments a ON a.collaborator_id = p.id
    JOIN clients c ON c.id = a.client_id AND c.client_type = 'AC' AND c.is_active = 1
    JOIN radar_team_private_confirmed_client_units u ON u.client_id = c.id
    WHERE g.issuer = ? AND g.subject = ? AND g.executor = ? AND g.enabled = 1
      AND g.revoked_at IS NULL AND c.id = ?
    ORDER BY u.unit_normalized
    LIMIT 51`;

  return async function lookupClientById(authorization, input) {
    const match = typeof authorization === 'string' && bearerPattern.exec(authorization);
    if (!match) deny(401, 'oauth_required');
    const claims = await validateBearer(match[1]);
    if (!claims || claims.issuer !== issuer || claims.audience !== audience ||
        typeof claims.subject !== 'string' || !claims.subject ||
        !Number.isFinite(claims.expiresAt) || claims.expiresAt <= Date.now() / 1000 ||
        !allowedExecutors.has(claims.executor)) deny(401, 'oauth_invalid');
    if (!Array.isArray(claims.scopes) || !claims.scopes.includes('mcp:read')) {
      deny(403, 'oauth_read_scope_required');
    }
    if (!input || Object.keys(input).length !== 1 ||
        typeof input.clientId !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input.clientId)) {
      deny(400, 'client_id_required');
    }
    // A verificação da concessão e o acesso ao cliente são uma mesma leitura.
    // IDs inexistentes e IDs sem acesso têm o mesmo retorno.
    const result = await db.prepare(sql)
      .bind(issuer, claims.subject, claims.executor, input.clientId.toLowerCase()).all();
    const rows = result.results ?? [];
    if (rows.length > 50) deny(409, 'lookup_limit_reached');
    return rows;
  };
}
