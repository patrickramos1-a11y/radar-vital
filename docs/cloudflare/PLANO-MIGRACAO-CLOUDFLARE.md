# Plano: Radar Vital sai do Supabase e vai para a Cloudflare

Versão 2 — 06/12/2026. Molde: a migração do Financeiro (`patrickramos1-a11y/ramos-financeiro-2026`, pasta `cloudflare/`), no ar desde 19/11/2026.

## Andamento

| Onda | Situação |
|---|---|
| 0 — Pasta limpa | **Feita em 06/12**: worktree `radar-vital-cloudflare`, branch `cloudflare/migracao`, a partir da `main` (e1d5999) |
| 1 — Base copiada | **Feita em 06/12**: kit do Financeiro em `cloudflare/` (limpo do que era só do Financeiro), D1 `radar-vital-prod`, R2 `radar-vital-fotos`, Worker de ensaio https://radar-vital.patrickramos1-a11y.workers.dev (abre a tela de PIN, banco vazio, acesso fechado) |
| 2 — Esquema | **Feita em 06/12**: 68 tabelas + 81 índices no D1 `radar-vital-prod` (conferido em `d1_migrations`); retrato confere com o banco real (veja abaixo) |
| 3 — API genérica | **Feita em 06/12**: regras de acesso iguais às do Supabase, 6 visões no D1 (`0002_views.sql`, conferido em `d1_migrations`), testes das consultas das telas; Worker de ensaio republicado |
| 4 — Tempo real e fotos | **Feita em 06/12**: avisos de mudança no D1 (`0003_changes.sql`, conferido em `d1_migrations`), imitação do `supabase.channel` (20 s), arquivos no R2 (`worker/storage.js`); Worker de ensaio republicado |
| 5 — Funções e gatilhos | **Feita em 06/12**: 45 funções no Worker (mais 9 que seguem recusadas à chave pública, como hoje) (`worker/rpc-*.js`), 23 gatilhos no D1 (`0004_triggers.sql`, conferido em `d1_migrations`), cada uma comparada com o Postgres original (17 testes); Worker de ensaio republicado |
| 6 — Dados e arquivos | **Feita em 06/12**: 6.272 linhas de 57 tabelas no D1 `radar-vital-prod`, conferidas uma a uma (contagem e impressão digital) e as 6 visões iguais às do Supabase (saldos de estrelas inclusive); 64 arquivos no R2 com os links trocados; ponte do PIN no Worker (20 testes); Worker de ensaio republicado |
| 7 — Ensaio | **Aprovada em 06/12**: o Patrick entrou com o PIN no Worker de ensaio e disse "pode virar" |
| 8 — Virada | **Feita em 06/12 (~20h45 UTC)**: tabelas privadas copiadas pelo SQL Editor (Lovable), exportação final + `copy-files` + `sync-d1` (só os 64 links de arquivos mudaram; conferido tabela por tabela), PR #13 mesclado na `main`; radar-vital.vercel.app agora só repassa para o Worker. Conferido: tela de PIN com os perfis reais, todas as chamadas no próprio endereço, console sem erro |
| 9 — Desligar | Depois de alguns dias. **Antes de pausar o Supabase, cada pessoa precisa entrar uma vez** (ponte do PIN; veja abaixo) |

### Virada (onda 8) — o que ficou de fora e o que fazer

- **PINs:** o Lovable escondeu os hashes na exportação (`[OCULTO POR SEGURANÇA]`), então as contas de PIN não foram copiadas. Cada pessoa entra uma vez com o PIN de sempre e a ponte grava no D1. Contas no Supabase: 5 colaboradores; no D1, já entrou 1. Quem não entrar antes de pausar o Supabase precisa de PIN zerado pelo admin.
- **Ramon:** nunca gravou alerta (`client_alerts` vazio, `last_used_at` nulo). A Ação do ChatGPT passa a usar `https://radar-vital.vercel.app/functions/v1/ramon-alerts` com o token novo (`cloudflare/export/ramon-token.txt`).
- **Conector OAuth do Ramon:** há uma autorização (30/11), nunca usada. Continua no Supabase (função `mcp`) e o que gravar iria para lá, não para o D1: não usar; decidir antes da onda 9 se vale refazer no Worker.
- **Abas antigas abertas** antes da virada ainda falam com o Supabase até recarregar.
- **Corrigido na virada:** `sync-d1.mjs` agora reaplica os links do R2 (`files-map.json`), cria contas citadas em `auth_users` e ignora as visões.
- **Desfazer, se preciso:** reverter o merge do PR #13 na `main` (a Vercel volta a montar o app com o Supabase); o que foi gravado no D1 depois disso teria de ser copiado de volta à mão.

### Onda 7 — roteiro do ensaio (para o Patrick)

Endereço: https://radar-vital.patrickramos1-a11y.workers.dev — dados reais copiados em 06/12 (até 05/12 16h).

1. **Entrar com o seu PIN de sempre.** No primeiro acesso, o Worker confere o PIN uma vez no Supabase e guarda; depois não pergunta mais lá. PIN errado conta tentativa no Supabase também.
2. **Abrir cada tela e comparar com o site oficial** (radar-vital.vercel.app): Dashboard, Avisos, Comentários, Relatórios PDF, Jackbox (e o unificado), Central de Entregas, Processos, Minhas Prioridades, Universo Ramos e Plano Mestre, Auditorias, Tesouro, Config e TV. Conferir números, fotos, logos e saldos de estrelas.
3. **Gravar coisas de teste à vontade** (prioridade, comentário, estrela, auditoria). Tudo o que for gravado aqui é descartável: na virada, `sync-d1` apaga do D1 o que não existe no Supabase.
4. **Atualização automática:** mudanças feitas em outra aba aparecem em até 20 s (não é instantâneo como hoje).
5. **Vai aparecer vazio, e é esperado:** alertas privados do Ramon, integração Ramon (`/integracoes/ramon`) e registros pessoais do Plano Mestre que o Supabase esconde da chave pública.
6. **Aprovar:** dizer "pode virar" (ou listar o que achou errado).

**Conferido por Claude em 06/12 (sem PIN):** D1 com as 5 migrações e os dados (1.032 tarefas, 99 clientes, 11 colaboradores); Worker publicado depois do último commit; rotas `/`, `/rest/v1`, `/_changes`, `/auth/v1` respondendo; tabelas privadas e de PIN fechadas; tela de PIN com os 6 perfis e sem erro no console; testes automáticos (`npm run test:cloudflare`).

**Achado:** o Worker responde `/rest/v1` mesmo sem a chave pública (o Supabase pede a chave). A chave já vai dentro do site, então a exposição prática é a mesma de hoje; entra junto com "exigir a sessão do PIN no Worker", depois da virada.

**Ensaio aprovado pelo Patrick em 06/12** ("pode virar"; entrou com o PIN: a ponte criou a conta e a sessão no D1). Antes de virar, ele escolheu levar o Ramon para o Worker.

**Pendências antes da onda 8 (virada):**
- ~~Ramon pela rota com token~~ **feito 06/12**: `/functions/v1/ramon-alerts` no Worker (`worker/ramon.js`), mesmas validações da função do Supabase; `ramon_lookup_clients` e `ramon_upsert_alert` em `worker/rpc-ramon.js`, fora da API pública, comparadas com o Postgres em `tests/parity-ramon.test.mjs` (o teste pega mudanças nas regras de histórico e de unidade). Token novo gerado em 06/12 (o antigo não estava guardado): segredo `RAMON_API_TOKEN` no Worker e cópia local em `cloudflare/export/ramon-token.txt` (fora do Git). Na virada, trocar endereço e token na Ação do Ramon no ChatGPT.
- ~~`api/radar-team.ts`~~: não precisa; a tela de alertas já chama `radar_team_client_alerts_*` pelo `supabase.rpc`, que o Worker atende.
- **Tabelas privadas** (alertas do Ramon, administradores, PINs, OAuth): o esquema `radar_team_private` não sai pela API, nem com chave de serviço. Caminho sem passar senha: o Patrick roda `cloudflare/tools/export-private.sql` no SQL Editor do Supabase, baixa como JSON em `cloudflare/export/privado.json`, e `node cloudflare/tools/import-private.mjs cloudflare/export/privado.json --remote` carrega (atualiza pela chave; pode repetir até a virada, nunca depois). Testado de ponta a ponta em `tests/import-private.test.mjs`.
- **Ramon por OAuth (conector MCP)**: depende do login do Supabase. A cópia mostra se há autorização ativa (`ramon_oauth_grants`); se houver, decidir o caminho antes de desligar o Supabase.
- Páginas `/integracoes/*` (login do OAuth) não funcionam no build da Cloudflare (`integrationClient` recebe `same-origin`); ficam com o item acima.
- Atualizar o `package-lock.json` (`bcryptjs`).

### O que a onda 2 descobriu

- **O histórico de migrações tinha três fontes misturadas.** São elas:
  - migrações com nome de código, aplicadas pelo Lovable;
  - a pasta `drizzle`, aplicada pelo Lovable a partir de 10/2026;
  - migrações com nome legível, escritas no repositório. Muitas delas entraram no banco como cópia do Lovable, às vezes com diferenças.

  `cloudflare/tools/postgres-replay.mjs` monta uma linha do tempo única e lista, com o motivo, as 27 que ficam de fora: 18 cópias, 1 com SQL inválido, 3 só de dados, 2 que nunca rodaram, 1 cuja versão aplicada é a drizzle 0006 e 2 que dependem de outras que não entraram.
- **Três tabelas nunca tiveram migração** (`activity_logs`, `app_users` e a já apagada `apt_demands`). Estão descritas em `cloudflare/schema/supabase-base.sql`.
- **Duas migrações drizzle com número repetido** (0012 e 0013 do Plano Mestre) rodaram, mas não estavam no diário.
- **Conferência:**
  - `cloudflare/tools/check-schema.mjs` compara o retrato com `types.ts` e não acha nenhuma diferença (57 tabelas, 6 visões, colunas e obrigatoriedade iguais).
  - A consulta direta ao banco real (só colunas, sem ler dados) confirmou as 63 tabelas e visões com exatamente essas colunas.
- **Tradução para o SQLite:**
  - listas (`text[]`) viram JSON;
  - as regras de validação ganharam tradução para JSON e texto;
  - 5 regras de formato (expressão regular, Plano Mestre) ficam para o Worker, listadas em `cloudflare/schema/untranslated.json`.
- **Tamanho:** cerca de 6.300 linhas no total; a maior tabela é `tasks`, com 1.032. Os índices do Postgres cobrem os filtros das telas.
- **Para as próximas ondas:**
  - as **6 visões** (desempenho, saldos de estrelas, resumos) usam SQL do Postgres e entram na onda 3, como VIEW do SQLite ou consulta no Worker;
  - os **37 gatilhos** entram na onda 5;
  - o **login do Ramon por OAuth** (`src/features/ramon-oauth`) usa o login do Supabase e precisa de um caminho próprio antes da virada.

### O que a onda 3 descobriu

- **Regras de acesso.** As telas entram com a chave pública (papel `anon`). As regras do D1 saem geradas dos privilégios e das políticas do banco real (`generate-d1.mjs` → `schema.generated.js`, aplicadas por `worker/access.js`):
  - a maioria das tabelas: leitura e gravação livres para quem tem a chave pública;
  - auditorias, desafios, estrelas e Plano Mestre: só leitura (gravação pelas funções da onda 5);
  - tabelas privadas (`radar_team_private_*`, PINs, sessões): fechadas;
  - visões: só leitura.
- **Atenção (já é assim hoje, não foi criado agora):** quem tem a chave pública — que vai dentro do site — consegue ler e gravar a maioria das tabelas sem passar pelo PIN. O PIN protege as telas, não os dados. A migração copia isso para não mudar nada no dia da virada. Fechar de verdade (exigir a sessão do PIN no Worker) fica como melhoria depois da virada, porque o Worker deixa isso simples.
- **Visões.** As 6 visões foram reescritas para o SQLite em `migrations/0002_views.sql`. `tests/views.test.mjs` coloca os mesmos dados no Postgres (todas as migrações, PGlite) e no D1 e compara as 6: iguais. Diferença conhecida: `lower()` do SQLite não troca maiúsculas acentuadas (nomes com acento escritos de jeitos diferentes não se juntariam; nos dados de hoje não acontece).
- **Consultas das telas.** O app usa um conjunto pequeno: colunas, `order`, `eq`/`neq`/`in`, `not is null`, `limit`, `single`/`maybeSingle`, insert/update/delete com retorno e um `upsert`. Sem junções embutidas. `tests/rest.test.mjs` passa por todas pelo mesmo `supabase-js`.
- **Índices.** As buscas por cliente, tarefa, auditoria, colaborador e data usam índice (EXPLAIN QUERY PLAN).
- **Cuidado para a onda 4:** a visão de desempenho (`collaborator_performance_all_time`) cruza tarefas × pessoas e lê ~10 mil linhas por consulta. Com atualização a cada 15–30 s em várias telas abertas, isso pesa no limite diário de leituras da conta (5 milhões, somando todos os D1). A atualização automática deve olhar primeiro se algo mudou e só então reler.

### O que a onda 4 fez e descobriu

- **Tempo real sem WebSocket.** Cada tabela que alguma tela acompanha (20 tabelas) ganhou gatilhos que somam 1 numa versão (`migrations/0003_changes.sql`). O app pergunta as versões a cada 20 s (`GET /rest/v1/_changes`), só com a aba visível e na hora em que a aba volta, e só avisa a tela da tabela que mudou. Custa ~1 linha lida por tabela por pergunta, em vez de reler as telas — resolve o cuidado da onda 3.
  - A imitação fica em `src/integrations/supabase/pollingRealtime.ts` e só liga no build da Cloudflare. **As 14 telas não mudaram.**
  - O histórico (`useActivityLogs`) recebe as linhas novas de verdade (`payload.new`), buscadas por data.
  - Um teste confere que toda tabela usada em `postgres_changes` no `src/` tem os gatilhos; tela nova que acompanhar outra tabela faz o teste falhar.
- **Arquivos no R2.** `worker/storage.js` faz o que o app usa: enviar (com e sem substituir), link assinado (HMAC, segredo `STORAGE_SIGNING_KEY` já configurado no Worker) e link público. Pastas como em produção: `collaborator-photos` e `pdf-reports` privadas, `backlog-files` pública.
- **Achado (já é assim hoje):** a importação de PDF guarda um *link público* de uma pasta *privada*; em produção esse link responde "Bucket not found". Ou seja, o botão de abrir o PDF importado não funciona hoje. A migração mantém igual; corrigir é simples depois da virada (trocar por link assinado).
- **Para a onda 6 (dados):** copiar os arquivos do Supabase para o R2 e trocar os endereços gravados no banco (`collaborators.photo_url` guarda link assinado do Supabase, que deixa de valer).
- O número `0003` ficou com os avisos; os gatilhos de negócio da onda 5 vão para `0004_triggers.sql`.

### O que a onda 5 fez e descobriu

- **Funções.** Cada função que o app chama foi traduzida do plpgsql para o Worker, por assunto: PIN (`rpc-pin.js`), estrelas e avaliações (`rpc-stars.js`), desafios (`rpc-challenges.js`), auditorias (`rpc-audits.js`), Plano Mestre (`rpc-master-plan.js`), prioridades e tarefas (`rpc-priorities.js`). Cada uma grava tudo junto ou nada (`batch`).
- **Como foi conferido.** `tests/twin.mjs` monta dois bancos com os mesmos dados: o Postgres com todas as migrações e as funções originais (PGlite) e o D1 com o Worker, chamado pelo mesmo `supabase-js`. Cada chamada roda nos dois e o teste exige a mesma resposta (ou o mesmo erro) e as mesmas linhas no fim. São 17 testes, todos passando.
- **Gatilhos.** Os 37 gatilhos do Postgres viraram 23 no D1, e o restante ficou dentro das funções. Os do sincronismo prioridade ↔ tarefa ↔ entrega foram os mais difíceis: o SQLite não deixa um gatilho mudar a linha antes de gravar, então ela é ajustada logo depois; e uma tabelinha `_trigger_state` faz o papel do `pg_trigger_depth()`, para a prioridade e a tarefa não ficarem se atualizando em círculo. As regras estão no começo de `schema/triggers.template.sql`. No D1 real, `recursive_triggers` está desligado, como a tradução precisa.
- **Achados:**
  - O D1 tinha perdido uma coluna calculada (`master_plan_self_assessments.indicated_level`, a menor das 4 respostas); voltou por gatilho.
  - As entregas só aceitam "concluída com data"; quem preenche a data que falta agora é o Worker, antes de gravar.
  - Quando a gravação passa por gatilho, a API relê a linha para devolver o valor final (o `RETURNING` do SQLite não vê o ajuste). Diferença pequena: ao criar uma prioridade com cliente, a resposta já traz a tarefa ligada (no Postgres vinha vazia e aparecia na leitura seguinte).
  - `demote_priority_to_task`, que o app tenta chamar, não existe nem no Postgres de hoje; o app já usa o caminho alternativo, e o Worker responde igual (função não encontrada).
  - Funções que ninguém chama (`has_role`, `is_auth_enforced`, `cleanup_old_activity_logs`, `clear_challenge_completion_conditions`, `set_challenge_completion_mode`, a `update_audit_client_item` antiga, `refresh_client_priority_star`, `recalculate_pending_ciencia`, `task_*_for_*`) não foram traduzidas.
  - As funções do Ramon por OAuth continuam recusadas para a chave pública, como hoje; o caminho próprio delas segue pendente para antes da virada.
  - Na virada, atualizar o `package-lock.json` (a dependência nova `bcryptjs` entrou pelo bun).

### O que a onda 6 fez e descobriu

- **Como copiar de novo (na virada):**
  1. `node cloudflare/tools/export-supabase.mjs` → pasta em `cloudflare/export/` (fora do git);
  2. `node cloudflare/tools/copy-files.mjs <pasta>` → manda fotos, logos e o PDF para o R2 e grava os links novos em `files-map.json`;
  3. `node cloudflare/tools/import-d1.mjs sql <pasta>` → `import.sql`; carregar com `wrangler d1 execute radar-vital-prod --remote --file …` (só com o D1 vazio; se falhar, o D1 volta como estava);
  4. `node cloudflare/tools/import-d1.mjs verify <pasta> --remote` → confere tabela por tabela.
- **Arquivos.** 9 fotos de colaboradores, 6 logos que eram fotos do Storage, 39 logos que estavam *dentro* do banco como texto (`data:image…`, até 2,1 MB cada — passa do máximo de um valor no D1) e o PDF importado. Todos foram para o R2 (`collaborator-photos/client-logos/{id}` para os logos embutidos) com link assinado por 5 anos, como o app já faz com as fotos. O PDF agora abre (antes o link era público numa pasta privada).
- **Achado — trava do Plano Mestre:** a tradução da regra do documento (`payload->>'version' = '1'`) comparava número com texto no SQLite e recusaria **todo** documento do Plano Mestre. Corrigido no gerador (`->>` agora vira texto) e no D1 pela migração `0005_master_plan_document_check.sql`, que recria só essa tabela.
- **Achado — contas antigas de login:** comentários, colaboradores e perfis apontam para `auth.users`, que a chave pública não lê. Como o Radar entra por PIN, a carga cria uma conta vazia por id citado (`legado-{id}@radar.invalid`), só para as ligações fecharem.
- **Ordem da carga:** linhas que citam outra da mesma tabela (estorno de estrelas, resposta de comentário, subtarefa) entram depois da citada; adiar não servia porque o estorno exige a ligação preenchida.
- **Ponte do PIN pronta** (`legacyEnter` em `worker/rpc-pin.js`, `tests/pin-bridge.test.mjs`): quem não tem conta de PIN no D1 tem o PIN conferido uma vez no Supabase; se ele aceitar, o mesmo PIN vira hash no D1. Supabase sem resposta → acesso negado, nunca "primeiro acesso". Variáveis `LEGACY_SUPABASE_URL/KEY` já configuradas no Worker de ensaio. Não foi testada com PIN real (erro lá contaria tentativa de alguém).
- **Ficou de fora da cópia (a chave pública não lê):** PINs e sessões (resolvido pela ponte), alertas privados do Ramon (`radar_team_private_*`: alertas, administradores, acessos), integrações e OAuth do Ramon, e tabelas pessoais do Plano Mestre escondidas pela RLS (`system_settings`, `user_roles` e afins vieram vazias). Para copiar essas, seria preciso uma chave de serviço do Supabase, só para uma leitura.
- **Cuidado para depois:** o app grava logo de cliente como texto no banco; logo acima de ~2 MB não cabe no D1. Vale trocar o envio de logo para o R2 (como as fotos).


- Workers Paid (US$ 5/mês) **já assinado**.
- Telas que hoje atualizam sozinhas: atualização a cada 15–30 s **serve**.
- Deixar de usar o Lovable neste projeto: **sim**.
- Acesso: continua **por PIN**, como hoje em radar-vital.vercel.app.

## Retrato da `main` (06/12)

A pasta local estava numa branch antiga, 324 commits atrás. O retrato abaixo vem da `main`:

- **76 tabelas**, 205 funções e 61 gatilhos no SQL (`supabase/migrations`, com 106 arquivos, e `drizzle/migrations`, com 29).
- **35 funções `rpc`** chamadas pelo app.
- **53 arquivos** do app usam o Supabase.
- **14 telas** com tempo real.
- **Fotos:** bucket `collaborator-photos`.
- **2 funções na nuvem:**
  - `ramon-alerts`: integração do Ramon (ChatGPT) com token próprio.
  - `mcp`: plugin do Lovable, que sai.
- **1 função na Vercel:** `api/radar-team.ts`, para os alertas da equipe, com cookie seguro.

### Como o PIN funciona hoje

1. A pessoa escolhe o perfil e digita o PIN (de 4 a 8 números).
2. O app chama `radar_team_pin_enter`.
3. O banco confere o PIN, que fica guardado só como embaralhamento bcrypt na tabela privada `radar_team_private.pin_accounts`.
4. Se estiver certo, o banco cria uma sessão (o token fica guardado no navegador, com o nome `radar_pin_session`).
5. Depois de 5 erros, o perfil fica bloqueado por 15 minutos.
6. O primeiro acesso cadastra o PIN.
7. O gestor pode zerar o PIN de alguém (`radar_team_pin_reset`).

### Como o PIN fica na Cloudflare

Mesma tela e mesmas regras. As funções `radar_team_*` passam para o Worker, que usa bcrypt (biblioteca em JavaScript puro).

**Ninguém precisa recriar o PIN.** A tabela privada não sai pelo export comum, então seguimos a saída do Financeiro:
- No primeiro acesso depois da virada, o Worker confere o PIN digitado uma vez no Supabase.
- Se estiver certo, o Worker grava o embaralhamento no D1.
- Depois de alguns dias, essa ponte é desligada (variáveis `LEGACY_SUPABASE_*`).
- Quem não entrar nesse período tem o PIN zerado pelo gestor, como já acontece hoje.

## O que aprendemos com o Financeiro

**1. O app quase não muda.** O Financeiro não reescreveu as telas. O Worker responde **no mesmo formato do Supabase** (`/rest/v1`, `/auth/v1`), e o `supabase-js` continua no app. A única troca no código das telas foi o endereço, em `src/integrations/supabase/client.ts`:

```ts
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL === 'same-origin'
  ? window.location.origin
  : import.meta.env.VITE_SUPABASE_URL;
```

Para o Radar, isso significa que os **53 arquivos que usam o Supabase ficam como estão**. Era a parte mais cara da versão 1 deste plano, e sai da lista.

**2. O esquema do banco é gerado, não digitado.** `replay-postgres-schema.mjs` roda todas as migrações num Postgres local (PGlite) e tira um retrato. `generate-d1.mjs` transforma esse retrato nas tabelas do D1 e no manifesto que o Worker usa.

**3. As regras de negócio são provadas iguais.** O teste de equivalência roda o mesmo roteiro (50+ operações) no Postgres original e no Worker + D1, e compara o resultado, as mensagens de erro e o estado final. Isso dá segurança para as estrelas e a tesouraria.

**4. A cópia dos dados tem ferramentas prontas.**
- `export-supabase.mjs`: só lê do Supabase.
- `import-d1.mjs sql` e `import-d1.mjs verify`: carregam no D1 e conferem contagem e "impressão digital" de cada tabela.
- `sync-d1.mjs`: na virada, copia só as diferenças.

**5. A publicação já está resolvida.**
- O Worker serve o app e a API, com `run_worker_first` só para as rotas de API.
- A Vercel só repassa (`vercel.json` com rewrites e a pasta `vercel-proxy/`, sem build).
- Publicar = `npm run build:cloudflare` + `wrangler deploy`. Um push sozinho não atualiza nada.

**6. Os tropeços do Financeiro, para não repetir.**
- **Índices desde o primeiro dia.** Em 26/11 o Financeiro sozinho leu 3,5 mi de linhas por dia, varrendo tabela inteira, e derrubou todos os sistemas da conta.
- **A migração do D1 só vale quando aplicada no banco remoto.** Conferir com `SELECT * FROM d1_migrations` e `EXPLAIN QUERY PLAN`, não só com `migrations list`.
- **Nunca usar `import-d1 --reset` em produção.**
- **Não editar uma migração D1 já aplicada.** Sempre criar uma nova `000N_*.sql`.
- **Publicar de uma pasta limpa** (worktree), porque outras conversas usam a mesma pasta.

## O que o Radar tem e o Financeiro não tinha

| Peça | Como resolver |
|---|---|
| Tempo real em 14 telas (`supabase.channel(...)`) | Uma "imitação" do `channel` no `client.ts`: em vez de escutar o banco, chama o mesmo aviso a cada 30 s, só com a aba visível, e ao voltar para a aba. **Os 14 arquivos não mudam.** |
| Fotos (`storage.from('collaborator-photos')`: upload e link assinado) | Rota `/storage/v1` no Worker gravando no **R2**. Copiar as fotos atuais. |
| Acesso por PIN (funções `radar_team_*`, bcrypt, sessão com token) | Funções no Worker e ponte de primeiro acesso (seção acima). |
| `api/radar-team.ts` (alertas da equipe, com cookie) | Vira rota do próprio Worker, com o mesmo cookie `__Host-radar-team`. |
| `ramon-alerts` (Ramon/ChatGPT) | Rota `/functions/v1/ramon-alerts` no Worker, com o mesmo token. Trocar o endereço no Ramon na virada. |
| 35 funções `rpc` (PIN, estrelas, tesouraria, desafios, auditorias, oportunidades, notas) | Traduzir em `worker/rpc.js`, no mesmo padrão do Financeiro, com teste de equivalência. **É o grosso do trabalho.** |
| Migrações incompletas no repo | Antes de gerar o esquema, conferir o retrato contra o banco real. O Supabase publica a lista de tabelas e colunas em `/rest/v1/` com a chave pública, e a contagem por tabela vem do export. |

## O que reaproveitar do Financeiro

| Arquivo | Uso no Radar |
|---|---|
| `worker/index.js`, `core.js`, `rest.js` | Copiar quase igual (`rest.js` tem 7 trechos do Financeiro para limpar) |
| `worker/auth.js` | Bloqueio após 5 erros e ponte `LEGACY_SUPABASE_*`; o login por senha vira login por PIN |
| `worker/access.js` | Regras de acesso do Radar |
| `worker/rpc.js` | Só o padrão; as 35 funções são do Radar |
| `tools/replay-postgres-schema.mjs`, `postgres-replay.mjs`, `sync-d1.mjs` | Copiar igual |
| `tools/generate-d1.mjs`, `export-supabase.mjs`, `import-d1.mjs` | Copiar e limpar os nomes do Financeiro |
| `tests/` (equivalência, `d1-sqlite.mjs`, `fixture.mjs`) | Copiar a base; o roteiro é do Radar |
| `wrangler.jsonc`, `vercel.json`, `vercel-proxy/`, `.env.cloudflare`, `build:cloudflare` | Copiar e trocar os nomes |

O Radar ganha uma cópia própria desses arquivos, sem ligação com o repo do Financeiro.

## Etapas

0. **Pasta limpa** — trabalhar num worktree novo a partir da `main` (`radar-vital-cloudflare`). A pasta principal está numa branch antiga e é usada por outras conversas.
1. **Base copiada** — pasta `cloudflare/` com Worker, ferramentas e testes do Financeiro, limpos para o Radar. Criar o D1 `radar-vital-prod`, o R2 e o Worker `radar-vital`.
2. **Esquema** — retrato das migrações (`supabase/` + o que faltar), conferido contra o banco real, e geração das tabelas D1 **com índices** para as consultas das telas.
3. **API genérica** — `rest.js` respondendo às 76 tabelas. Teste: abrir cada tela contra o Worker local com dados de exemplo.
4. **Tempo real e fotos** — imitação do `channel` (30 s) e rota de storage no R2.
5. **Regras de negócio** — as 35 funções em `rpc.js` e os gatilhos, com o teste de equivalência Postgres × D1. Começar pelo PIN, depois estrelas e tesouraria.
6. **Dados** — export → import → verify num D1 de ensaio, mais a cópia das fotos.
7. **Ensaio** — Worker de ensaio com os dados reais; o Patrick usa e aprova.
8. **Virada** — `sync-d1` (só diferenças), a Vercel passa a repassar para o Worker, conferência no site oficial.
9. **Desligar** — depois de alguns dias, pausar o Supabase e tirar o Lovable do caminho (`.lovable`, plugin MCP).

As etapas 3, 4 e 5 andam em paralelo depois da etapa 2. O site atual continua no ar, sem mudança, até a etapa 8, como pede o AGENTS.md (uma publicação só).
