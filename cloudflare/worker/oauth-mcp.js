import { makeContext } from './access.js';
import { Alert } from './ramon.js';
import { ramonLookupClients, ramonUpsertAlert } from './rpc-ramon.js';

const response = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const decode = (part) => JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));

export async function verifyOAuthBearer(request, env, get = fetch) {
  const token = /^Bearer ([A-Za-z0-9_\-.]+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (!token || !env.RADAR_OAUTH_ISSUER || !env.RADAR_OAUTH_AUDIENCE || !env.RADAR_OAUTH_JWKS_URL) return null;
  const [encodedHeader, encodedClaims, encodedSignature, extra] = token.split('.');
  if (!encodedHeader || !encodedClaims || !encodedSignature || extra) return null;
  try {
    const header = decode(encodedHeader);
    const claims = decode(encodedClaims);
    const issuer = new URL(env.RADAR_OAUTH_ISSUER);
    const jwksUrl = new URL(env.RADAR_OAUTH_JWKS_URL);
    if (issuer.protocol !== 'https:' || jwksUrl.protocol !== 'https:' || issuer.origin !== jwksUrl.origin) return null;
    if (!['RS256', 'ES256'].includes(header.alg) || typeof header.kid !== 'string' || !header.kid) return null;
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== env.RADAR_OAUTH_ISSUER || !([claims.aud].flat().includes(env.RADAR_OAUTH_AUDIENCE))
      || typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255
      || typeof claims.exp !== 'number' || claims.exp <= now
      || (claims.nbf != null && (typeof claims.nbf !== 'number' || claims.nbf > now))
      || (claims.iat != null && (typeof claims.iat !== 'number' || claims.iat > now + 60))) return null;
    const keys = await get(jwksUrl.toString(), { headers: { Accept: 'application/json' } });
    if (!keys.ok) return null;
    const jwk = (await keys.json()).keys?.find((key) => key.kid === header.kid
      && (key.alg == null || key.alg === header.alg) && (key.use == null || key.use === 'sig')
      && (key.key_ops == null || key.key_ops.includes('verify')));
    if (!jwk || (header.alg === 'RS256' && jwk.kty !== 'RSA') || (header.alg === 'ES256' && (jwk.kty !== 'EC' || jwk.crv !== 'P-256'))) return null;
    const algorithm = header.alg === 'RS256'
      ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
      : { name: 'ECDSA', namedCurve: 'P-256' };
    const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
    const signature = Uint8Array.from(atob(encodedSignature.replace(/-/g, '+').replace(/_/g, '/')), (ch) => ch.charCodeAt(0));
    const valid = await crypto.subtle.verify(header.alg === 'RS256' ? algorithm : { name: 'ECDSA', hash: 'SHA-256' },
      key, signature, new TextEncoder().encode(`${encodedHeader}.${encodedClaims}`));
    return valid ? { issuer: claims.iss, subject: claims.sub } : null;
  } catch {
    return null;
  }
}

const tools = [
  { name: 'ramon_lookup_clients', description: 'Busca clientes AC atribuídos ao colaborador.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', minLength: 2, maxLength: 140 } }, required: ['query'], additionalProperties: false } },
  { name: 'ramon_upsert_alert', description: 'Registra aviso interno no escopo atribuído; exige cliente e origem confirmados.',
    inputSchema: { type: 'object', properties: { alert: { type: 'object' } }, required: ['alert'], additionalProperties: false } },
];

export async function handleOAuthMcp(request, env) {
  if (request.method !== 'POST') return response({ error: 'method_not_allowed' }, 405);
  const identity = await verifyOAuthBearer(request, env);
  if (!identity) return response({ error: 'unauthorized' }, 401);
  try {
    const grant = await env.DB.prepare(`SELECT g.executor, c.id AS collaborator_id FROM radar_team_private_oauth_collaborator_grants g
      JOIN collaborators c ON c.id = g.collaborator_id
      WHERE g.issuer = ? AND g.subject = ? AND g.enabled = 1 AND g.revoked_at IS NULL
        AND c.is_active = 1 AND c.role = 'colaborador'`).bind(identity.issuer, identity.subject).first();
    if (!grant) return response({ error: 'forbidden' }, 403);
    if (Number(request.headers.get('Content-Length') ?? 0) > 16384) return response({ error: 'payload_too_large' }, 413);
    const call = await request.json().catch(() => null);
    if (!call || call.jsonrpc !== '2.0' || typeof call.method !== 'string') return response({ error: 'invalid_request' }, 400);
    const ok = (result) => response({ jsonrpc: '2.0', id: call.id ?? null, result });
    const error = (code, message) => response({ jsonrpc: '2.0', id: call.id ?? null, error: { code, message } });
    if (call.method === 'notifications/initialized') return new Response(null, { status: 202 });
    if (call.method === 'initialize') return ok({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'radar-vital', version: '1.0.0' } });
    if (call.method === 'tools/list') return ok({ tools });
    if (call.method !== 'tools/call') return error(-32601, 'Method not found');
    const ctx = Object.assign(makeContext(env.DB, { userId: null }), { env, actorId: grant.collaborator_id, executor: grant.executor });
    const name = call.params?.name;
    let result;
    if (name === 'ramon_lookup_clients') {
      const query = call.params?.arguments?.query;
      if (typeof query !== 'string' || query.trim().length < 2 || query.length > 140) return error(-32602, 'Invalid query');
      result = { clients: await ramonLookupClients(ctx, { p_query: query }) };
    } else if (name === 'ramon_upsert_alert') {
      const parsed = Alert.safeParse(call.params?.arguments?.alert);
      if (!parsed.success || !parsed.data.client_id || !parsed.data.source_ref) return error(-32602, 'Confirmed client and source reference required');
      result = await ramonUpsertAlert(ctx, { p: parsed.data });
    } else return error(-32602, 'Unknown tool');
    return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], isError: result?.ok === false });
  } catch (cause) {
    console.error('oauth-mcp failed', cause?.name || 'error');
    return response({ error: 'internal_error' }, 500);
  }
}
