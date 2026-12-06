// Radar Vital na Cloudflare: um Worker serve o app (arquivos do build) e a API que
// substitui o Supabase, no mesmo endereço:
//   /rest/v1/*  → dados e funções (rest.js + rpc.js) sobre o D1
//   /auth/v1/*  → o Radar não usa o login do Supabase (o acesso é por PIN, em rpc.js)
//   o resto     → app React (index.html para as rotas do próprio app)
// Base: ramos-financeiro-2026/cloudflare/worker/index.js.
import { handleRest } from './rest.js';
import { makeContext } from './access.js';
import { json, fromDbError, errorResponse } from './core.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
};
function withHeaders(response, extra = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries({ ...SECURITY_HEADERS, ...extra })) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method === 'OPTIONS' && (path.startsWith('/auth/v1/') || path.startsWith('/rest/v1/'))) {
      // O app chama a API no mesmo endereço; pedidos de outros sites não são aceitos.
      return new Response(null, { status: 204 });
    }
    try {
      if (path.startsWith('/auth/v1/')) {
        // supabase.auth.getUser() recebe "sem usuário", como hoje no Supabase.
        return withHeaders(json({ code: 401, error_code: 'no_authorization', msg: 'Sem login do Supabase no Radar' }, 401), { 'Cache-Control': 'no-store' });
      }
      if (path.startsWith('/rest/v1/')) {
        const ctx = makeContext(env.DB, { userId: null });
        const restPath = decodeURIComponent(path.slice('/rest/v1/'.length));
        return withHeaders(await handleRest(ctx, request, restPath), { 'Cache-Control': 'no-store' });
      }
      const asset = await env.ASSETS.fetch(request);
      // index.html sempre fresco (aponta para os arquivos novos depois de cada publicação).
      const isHtml = (asset.headers.get('Content-Type') || '').includes('text/html');
      return withHeaders(asset, isHtml ? { 'Cache-Control': 'no-cache' } : {});
    } catch (error) {
      console.error('Falha no Worker', error?.stack || error);
      // Erros conhecidos do banco (ex.: limite) chegam com mensagem clara.
      const known = fromDbError(error);
      if (known.code !== 'XX000') return errorResponse(known);
      return json({ code: 'XX000', message: 'Erro interno' }, 500);
    }
  },
};
