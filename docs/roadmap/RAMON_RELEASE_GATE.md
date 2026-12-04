# Portão de lançamento do Ramon

Estado em 04/12/2026: **fechado**. Esta nota registra a ordem do corte; não
autoriza pular a homologação.

## Destinos confirmados

- Painel AC oficial: `https://radar-vital.vercel.app`, projeto Vercel
  `radar-vital`, produção vinculada a `main`. O bundle publicado aponta para
  `ixiffabjunvpoizdhwtk.supabase.co`.
- Projeto Lovable do editor e da conexão OAuth:
  `ff634e1a-388b-4ec0-8a30-e4b3f23c2e3e`. A URL pública Lovable é
  `https://radar-vital.lovable.app`; ela não substitui o domínio do Painel AC
  em uso. A conexão MCP deve usar apenas o endpoint exibido em **Agent
  integrations** desse projeto.
- O log de aplicação efetivo é `drizzle.__drizzle_migrations` (último índice
  observado: 25), não a lista antiga de `supabase_migrations.schema_migrations`.

## Prévia e homologação

1. Obter acesso administrativo ao projeto Supabase correto e gerar backup
   restaurável, com identificador e ponto de restauração anotados em registro
   privado. Confirmar que o backup pode ser lido/restaurado em ambiente isolado.
2. Em homologação isolada, aplicar as migrations Drizzle `0026`, `0027`,
   `0028`, `0029` nessa ordem. Nunca reaplicar `0025` nem editar SQL já
   aplicado. Conferir o dry-run e o histórico de migrações antes do corte.
3. Com uma conta OAuth de teste diferente da conta humana, cliente AC fictício
   e unidade confirmada, executar lookup, alerta e releitura, replay sem
   notificação, remarcação, processo V2 com vencimento/peso, comentário interno
   e releitura. A trilha privada de comentários aceita apenas processos
   criados pelo Ramon com unidade comprovada: tarefas nativas sem esse vínculo
   precisam de confirmação de unidade no modelo antes de serem comentadas.
   Repetir com cliente/unidade errados, processo de outro cliente,
   campo de canal externo, autoria fornecida pelo cliente, token ou concessão
   ausente/revogada. Verificar visibilidade apenas para o cliente autorizado.
4. Confirmar que o catálogo real do executor da conversa e da rotina contém
   `ramon_lookup_clients`, `ramon_lookup_assignees`,
   `ramon_upsert_alert`, `ramon_create_process` e
   `ramon_comment_process`; fazer chamada OAuth autenticada em cada contexto.
   Manifesto, HTTP 401 e execução local não substituem essa prova.

## Corte, reversão e rotina

Aplicar em produção somente após as provas acima: backup; dry-run; migrations
aditivas; `main`; confirmar sync Lovable; publicar uma versão no domínio
oficial; smoke test com releitura. Se algo falhar antes da ativação, manter as
concessões e a escrita desligadas. Para conter uma falha após ativação, revogar
a conta em `/integracoes/ramon`, desativar a integração no banco pela via
administrativa auditada, parar apenas a escrita da rotina e voltar o
deployment ao commit anterior. Se dados precisarem ser revertidos, restaurar
o backup validado para uma instância isolada e executar reconciliação
controlada; não apagar linhas ou rodar down-migration destrutiva em produção.

Reutilizar a cadência existente de 08h, 13h e 18h em `America/Belem` somente
se o executor provar acesso oficial e isolado à caixa Gmail **Projetos** e ao
MCP OAuth do Radar. A rotina publica apenas alertas internos selecionados.
Processos e comentários dependem de ordem explícita do Patrick. A primeira
carga fica limitada a 27/11–03/12/2026 em Belém, com fonte e cliente/unidade
confirmados, deduplicação e releitura no destino; sem conexão real, não há
carga.
