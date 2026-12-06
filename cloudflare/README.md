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
| `worker/index.js` | Rotas: `/rest/v1/*` (e `/rest/v1/_changes`, versões para o tempo real), `/auth/v1/*` (sempre "sem usuário"), `/storage/v1/object/*` e o app (arquivos de `dist/`) |
| `worker/storage.js` | Fotos e PDFs no R2 (upload, link assinado, link público). Segredo: `STORAGE_SIGNING_KEY` |
| `worker/rest.js` | Tradutor das consultas do `supabase-js` para o D1 (copiado do Financeiro) |
| `worker/access.js` | Regras de acesso (o papel do RLS), lidas de `schema.generated.js` |
| `worker/rpc.js` | As funções do Radar (`supabase.rpc`): só a lista; o código fica em `worker/rpc-*.js`, por assunto |
| `worker/schema.generated.js` | Manifesto das tabelas (gerado — não editar à mão) |
| `migrations/0001_schema.sql` | Tabelas e índices do D1 (gerado — não editar à mão) |
| `migrations/0002_views.sql` | As 6 visões, traduzidas à mão do Postgres |
| `migrations/0003_changes.sql` | Versões das tabelas acompanhadas pelas telas (tempo real por consulta) |
| `migrations/0004_triggers.sql` | Gatilhos de negócio, gerados de `schema/triggers.template.sql` (as regras da tradução estão no começo do modelo) |
| `../src/integrations/supabase/pollingRealtime.ts` | Imitação do `supabase.channel` (pergunta as versões a cada 20 s) |
| `schema/supabase-base.sql` | Tabelas que o Lovable criou fora das migrações |
| `schema/postgres-schema.json` | Retrato do Postgres tirado das migrações |
| `schema/untranslated.json` | Regras de validação sem tradução no SQLite (o Worker confere) |
| `tools/` | Retrato do esquema, geração do D1, exportação, carga e sincronização |
| `tests/d1-sqlite.mjs` | D1 de mentira (SQLite do Node) para os testes |
| `tests/rest.test.mjs` | Consultas das telas e regras de acesso, pelo `supabase-js` |
| `tests/views.test.mjs` | Visões do D1 = visões do Postgres (precisa de `PGLITE_MODULE`) |
| `tests/realtime-storage.test.mjs` | Tempo real por consulta e arquivos no R2 |

## Testes

```bash
PGLITE_MODULE="$PWD/node_modules/@electric-sql/pglite/dist/index.js" npm run test:cloudflare
```

## Mudar ou regenerar o esquema

```bash
PGLITE_MODULE="$PWD/node_modules/@electric-sql/pglite/dist/index.js" node cloudflare/tools/replay-postgres-schema.mjs
```
```bash
node cloudflare/tools/check-schema.mjs && npm run d1:generate
```

O retrato segue a linha do tempo de `tools/postgres-replay.mjs` (migrações do Supabase + drizzle, com a lista do que fica de fora e por quê). `check-schema.mjs` precisa dizer "Tudo confere". **Não edite `0001_schema.sql` depois de aplicado**: mudança nova vira `migrations/000N_*.sql`.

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
