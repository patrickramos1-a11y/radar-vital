# Radar Vital na Cloudflare

Migração do Supabase para Worker + D1 + R2, no molde do Financeiro
(`ramos-financeiro-2026/cloudflare`). Plano e ondas: `docs/cloudflare/PLANO-MIGRACAO-CLOUDFLARE.md`.

O app continua o mesmo (React + `supabase-js`). O que muda é quem responde por trás:
um **Worker** serve o app e uma API no mesmo formato do Supabase (`/rest/v1`).

- Worker de ensaio: `radar-vital` — https://radar-vital.patrickramos1-a11y.workers.dev
- Banco: D1 `radar-vital-prod` (id `5ee1f0c0-721b-4f98-925e-7deda5de6124`, região ENAM)
- Fotos: R2 `radar-vital-fotos`
- O site oficial (radar-vital.vercel.app) continua no Supabase até a virada (onda 8).

## Como está organizado

| Peça | O que faz |
| --- | --- |
| `worker/index.js` | Rotas: `/rest/v1/*`, `/auth/v1/*` (sempre "sem usuário") e o app (arquivos de `dist/`) |
| `worker/rest.js` | Tradutor das consultas do `supabase-js` para o D1 (copiado do Financeiro) |
| `worker/access.js` | Regras de acesso (RLS). **Onda 1: tudo fechado** |
| `worker/rpc.js` | As funções do Radar (`supabase.rpc`). Vazio até a onda 5 |
| `worker/schema.generated.js` | Manifesto das tabelas. Vazio até a onda 2 |
| `tools/` | Retrato do esquema, geração do D1, exportação, carga e sincronização |
| `tests/d1-sqlite.mjs` | D1 de mentira (SQLite do Node) para os testes |

## Publicar o Worker de ensaio

```bash
npm run build:cloudflare
```
```bash
cd cloudflare && ../../Plano-mestre/node_modules/.bin/wrangler.exe deploy -c wrangler.jsonc
```

O `vite build` regrava `supabase/functions/mcp/index.ts`: restaure com `git checkout -- supabase/functions/mcp/index.ts` antes de commitar.

## Cuidados (lições do Financeiro)

- Índices desde a primeira migração. Conferir no banco remoto com `SELECT * FROM d1_migrations` e `EXPLAIN QUERY PLAN`.
- Nunca apagar e recarregar tudo em produção: carga inicial com `import-d1.mjs`, depois só `sync-d1.mjs`.
- Não editar uma migração D1 já aplicada: criar uma nova `migrations/000N_*.sql`.
