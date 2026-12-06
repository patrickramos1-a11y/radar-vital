// Funções do Radar (as 35 chamadas por supabase.rpc), traduzidas do plpgsql para o Worker.
// Padrão: ramos-financeiro-2026/cloudflare/worker/rpc.js — cada função recebe (ctx, args),
// usa ctx.all/first/stmt e devolve o mesmo que a função do Postgres. Entram na onda 5,
// começando pelo PIN (radar_team_*), cada uma com o passo no teste de equivalência.
export const RPC = {};
// Funções que respondem sem sessão (ex.: entrar com PIN).
export const PUBLIC_RPC = new Set();
