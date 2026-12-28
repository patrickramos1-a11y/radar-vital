// Arquivos do Radar no R2 (onda 4): imita o pedaço do Storage do Supabase que o app usa.
//   POST|PUT /storage/v1/object/{pasta}/{caminho}       → upload (x-upsert: true substitui)
//   POST     /storage/v1/object/sign/{pasta}/{caminho}  → link assinado ({ expiresIn } em segundos)
//   GET      /storage/v1/object/sign/{pasta}/{caminho}?token=…
//   GET      /storage/v1/object/public/{pasta}/{caminho} (só pastas públicas)
// Pastas e regras como em produção (12/2026): fotos e PDFs privadas, backlog-files pública;
// o papel anon pode enviar e ler nas três. O objeto fica no R2 como "{pasta}/{caminho}".
// O link assinado usa HMAC com o segredo STORAGE_SIGNING_KEY (wrangler secret put).
import { json } from './core.js';

const BUCKETS = { 'collaborator-photos': { public: false }, 'pdf-reports': { public: false }, 'backlog-files': { public: true } };

const fail = (status, error, message) => json({ statusCode: String(status), error, message }, status);
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
async function signToken(secret, key, expires) {
  return `${expires}.${await hmac(secret, `${key}:${expires}`)}`;
}
async function validToken(secret, key, token) {
  const [expires, mac] = String(token || '').split('.');
  if (!/^\d+$/.test(expires || '') || Number(expires) < Math.floor(Date.now() / 1000)) return false;
  const expected = await hmac(secret, `${key}:${expires}`);
  // Comparação em tempo constante.
  if (!mac || mac.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < mac.length; i += 1) diff |= mac.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// Tipos que o navegador mostra sem executar nada. O resto (HTML, SVG…) abre isolado do app:
// o arquivo mora no mesmo endereço e, sem isso, um script nele leria a sessão de quem abrisse.
const PASSIVE_TYPE = /^(image\/(png|jpeg|webp|gif|avif)|application\/pdf)$/;

function serve(object) {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'max-age=3600');
  if (!PASSIVE_TYPE.test(headers.get('Content-Type') ?? '')) headers.set('Content-Security-Policy', 'sandbox');
  return new Response(object.body, { headers });
}

// Divide "{pasta}/{caminho}"; caminho vazio ou com ".." é recusado.
function split(rest) {
  const [bucket, ...parts] = rest.split('/');
  const path = parts.join('/');
  if (!BUCKETS[bucket]) return { error: fail(404, 'Bucket not found', 'Bucket not found') };
  if (!path || parts.some((part) => part === '..' || part === '')) return { error: fail(400, 'Invalid key', 'Invalid key') };
  return { bucket, path, key: `${bucket}/${path}` };
}

export async function handleStorage(request, env, url) {
  const route = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
  const method = request.method;

  if (route.startsWith('public/') && method === 'GET') {
    const target = split(route.slice('public/'.length));
    if (target.error) return target.error;
    if (!BUCKETS[target.bucket].public) return fail(404, 'Bucket not found', 'Bucket not found'); // como o Supabase faz com pasta privada
    const object = await env.PHOTOS.get(target.key);
    return object ? serve(object) : fail(404, 'not_found', 'Object not found');
  }

  if (route.startsWith('sign/')) {
    const target = split(route.slice('sign/'.length));
    if (target.error) return target.error;
    if (!env.STORAGE_SIGNING_KEY) throw new Error('STORAGE_SIGNING_KEY não configurado');
    if (method === 'POST') {
      const { expiresIn } = await request.json().catch(() => ({}));
      if (!Number.isFinite(expiresIn) || expiresIn <= 0) return fail(400, 'Invalid expiresIn', 'expiresIn is required');
      if (!(await env.PHOTOS.head(target.key))) return fail(400, 'not_found', 'Object not found');
      const token = await signToken(env.STORAGE_SIGNING_KEY, target.key, Math.floor(Date.now() / 1000) + Math.floor(expiresIn));
      return json({ signedURL: `/object/sign/${encodeURI(target.key)}?token=${token}` });
    }
    if (method === 'GET') {
      if (!(await validToken(env.STORAGE_SIGNING_KEY, target.key, url.searchParams.get('token')))) return fail(400, 'InvalidJWT', 'invalid signature');
      const object = await env.PHOTOS.get(target.key);
      return object ? serve(object) : fail(404, 'not_found', 'Object not found');
    }
  }

  if (method === 'POST' || method === 'PUT') {
    const target = split(route);
    if (target.error) return target.error;
    const upsert = method === 'PUT' || request.headers.get('x-upsert') === 'true';
    if (!upsert && (await env.PHOTOS.head(target.key))) return fail(409, 'Duplicate', 'The resource already exists');
    let body;
    let contentType = request.headers.get('content-type') || 'application/octet-stream';
    let cacheControl = request.headers.get('cache-control') || 'max-age=3600';
    if (contentType.startsWith('multipart/form-data')) {
      const form = await request.formData();
      const file = [...form.values()].find((value) => typeof value === 'object');
      if (!file) return fail(400, 'Invalid file', 'No file in the request');
      body = await file.arrayBuffer();
      contentType = file.type || 'application/octet-stream';
      const seconds = form.get('cacheControl');
      if (seconds) cacheControl = `max-age=${seconds}`;
    } else {
      body = await request.arrayBuffer();
    }
    if (body.byteLength > 50 * 1024 * 1024) return fail(413, 'Payload too large', 'The object exceeded the maximum allowed size');
    await env.PHOTOS.put(target.key, body, { httpMetadata: { contentType, cacheControl } });
    return json({ Id: crypto.randomUUID(), Key: target.key });
  }

  return fail(400, 'Not supported', `Operação de arquivo não suportada: ${method} ${route.split('/')[0]}`);
}
