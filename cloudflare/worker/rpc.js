// Funções do Radar (as chamadas por supabase.rpc), traduzidas do plpgsql para o Worker.
// Padrão: ramos-financeiro-2026/cloudflare/worker/rpc.js — cada função recebe (ctx, args),
// usa ctx.all/first/run/stmt (+ ctx.db.batch para gravar junto) e devolve o mesmo que a
// função do Postgres. Conferidas nos testes parity-*.test.mjs contra o Postgres.
import { PgError } from './core.js';
import { PIN_RPC } from './rpc-pin.js';
import { STAR_RPC } from './rpc-stars.js';
import { CHALLENGE_RPC } from './rpc-challenges.js';
import { AUDIT_RPC } from './rpc-audits.js';
import { MASTER_PLAN_RPC } from './rpc-master-plan.js';
import { PRIORITY_RPC } from './rpc-priorities.js';

// Funções que o papel anon NÃO pode executar no Supabase: mesma recusa aqui.
const NO_ANON = [
  'master_plan_request_responsibility', 'master_plan_review_responsibility_claim',
  'ramon_lookup_clients', 'ramon_upsert_alert', 'ramon_oauth_bind', 'ramon_oauth_lookup_clients',
  'ramon_oauth_revoke', 'ramon_oauth_status', 'ramon_oauth_upsert_alert',
];
const forbidden = (name) => async () => { throw new PgError(401, '42501', `permission denied for function ${name}`); };

export const RPC = {
  ...PIN_RPC,
  ...STAR_RPC,
  ...CHALLENGE_RPC,
  ...AUDIT_RPC,
  ...MASTER_PLAN_RPC,
  ...PRIORITY_RPC,
  ...Object.fromEntries(NO_ANON.map((name) => [name, forbidden(name)])),
};
// O Radar não tem login do Supabase: tudo entra como anon, então toda função listada é pública.
export const PUBLIC_RPC = new Set(Object.keys(RPC));
