# Ramon → MCP privado do Radar Vital

## Preparação de 03/12/2026 — ainda não publicada

O ramo `feat/ramon-operational-alerts-review` acrescenta a migration
`0029_ramon_scoped_processes.sql` após `0026` → `0027` → `0028`.
Ela inicia sem nenhuma concessão implícita. Na página
[Conexão privada do Ramon](https://radar-vital.lovable.app/integracoes/ramon),
o Patrick usa o PinGate para autorizar a conta OAuth dedicada e seleciona
**Conceder** separadamente para Alertas internos, Criar processos e Comentar
internamente em cada cliente e unidade confirmados. **Revogar** retira cada
concessão; **Revogar autorização → Confirmar revogação** bloqueia a conta
inteira, mesmo com token ainda válido. O PIN nunca é compartilhado com Ramon.

O catálogo preparado passa a conter `ramon_lookup_clients`,
`ramon_lookup_assignees`, `ramon_upsert_alert`, `ramon_create_process` e
`ramon_comment_process`. Processos e comentários só devem ser usados por ordem
explícita do Patrick. `source_ref` é obrigatório e opaco para toda escrita.
Comentários do Ramon usam a trilha privada
`radar_team_private.ramon_internal_process_comments`, exibida no
acompanhamento do processo a perfis internos verificados; não são inseridos em
`client_comments`, cuja leitura pública impede garantir audiência interna.

O endereço MCP oficial deve ser copiado no
[editor do projeto Lovable](https://lovable.dev/projects/ff634e1a-388b-4ec0-8a30-e4b3f23c2e3e),
em **Agent integrations**, copiando o endereço MCP exibido para este aplicativo. Após configurar a
conexão OAuth privada no workspace correto, o proprietário faz o clique
**Aprovar conexão** no consentimento do Radar. Essa URL não foi extraída do
editor nesta sessão; não use um endereço deduzido do manifesto.

O executor desta conversa não lista as ferramentas do Ramon. O conector
Supabase recusou o projeto `ixiffabjunvpoizdhwtk`; portanto não houve backup,
migration, publicação, teste OAuth real, rotina escrita nem carga de 27/11 a
03/12/2026. Os testes PGlite com dados fictícios passam, mas o portão de
lançamento permanece fechado.

## Estado confirmado em 30/11/2026
- OAuth gerenciado ativado, com cadastro dinâmico de clientes. E-mail/senha já estava habilitado; Google e Lovable foram habilitados nesta entrega. A chave assimétrica ES256 já estava ativa.
- Catálogo privado extraído: `ramon_lookup_clients` e `ramon_upsert_alert`. Nenhuma ferramenta de colaboradores, tarefas, mural público ou administração é oferecida nesta revisão.
- Endpoint externo recusou chamada sem autenticação com HTTP 401 e desafio OAuth. Isso não comprova o catálogo autenticado nem a conexão real pelo ChatGPT.
- Publicação solicitada e tela de entrada confirmada no navegador no domínio publicado. Ainda falta autorizar a conta e executar a conexão OAuth real no ChatGPT; a tela publicada e o HTTP 401 não comprovam esse fluxo completo.
- Os testes fictícios passaram; nenhum e-mail ou alerta real foi importado. A conta real foi verificada sem autorização de integração, e a consulta foi recusada como esperado.

## Endereço de teste da tela
Abra a prévia: https://id-preview--ff634e1a-388b-4ec0-8a30-e4b3f23c2e3e.lovable.app/integracoes/ramon

Após confirmar a publicação, a mesma tela fica em https://radar-vital.lovable.app/integracoes/ramon

Esses endereços são telas de autorização, **não URLs de servidor MCP**. No editor Lovable, abra **Agent integrations** e use o endereço MCP mostrado para este aplicativo; não use o antigo arquivo OpenAPI nem configure GPT Actions. Não invente `/mcp` no domínio do site.

## Autorizar sua conta
1. Na tela Conexão privada do Ramon, entre no Radar com seu perfil e PIN administrativo. O PIN é usado somente por você para autorizar o vínculo, nunca pelo Ramon.
2. Entre na conta de autorização com e-mail/senha, Google ou Lovable. Se criar conta por e-mail, confirme o e-mail; criar a conta não concede permissões.
3. Selecione **Autorizar esta conta**. O banco verifica a sessão PIN e a lista privada de administradores, sem confiar nos papéis públicos editáveis.
4. No ChatGPT, se a sua conta/workspace permitir apps MCP personalizados, abra Configurações → Apps e a opção de criar uma conexão personalizada (pode exigir modo de desenvolvedor ou liberação do administrador). Informe o endereço MCP de Agent integrations e selecione OAuth.
5. Na tela do Radar aberta pela conexão, confira o nome do aplicativo, a conta e o endereço de retorno; selecione **Aprovar conexão**. Não cole PIN, senha, chave ou token na conversa.
6. Primeiro teste a consulta fictícia abaixo. Nunca execute publicação fictícia no banco real nesta etapa.

A conta do ChatGPT precisa oferecer criação de apps MCP e chamadas de escrita. Ter um app conectado não comprova que tarefas agendadas possam usá-lo: confirme essa capacidade na sua conta e execute um teste nessa modalidade antes de depender de publicação automática três vezes por dia.

## Revogar
Na tela Conexão privada do Ramon, entre na conta de autorização e selecione **Revogar autorização → Confirmar revogação**. As RPCs passam a recusar imediatamente consultas e gravações dessa conta, inclusive com tokens ainda válidos. Remova também a conexão nos Apps do ChatGPT. Sair da conta não equivale a revogar.

## Consulta fictícia
Ferramenta: `ramon_lookup_clients`

```json
{"query":"Cliente Fictício Inexistente"}
```
Esperado: lista vazia; nenhuma gravação. Uma conta sem vínculo privado ativo deve receber recusa, não acesso público.

## Campos da publicação
Ferramenta: `ramon_upsert_alert`
- `client_id`: UUID retornado pela busca; obrigatório para gravar no caminho OAuth.
- `client_name`: nome exato confirmado.
- `unit`: filial ou instalação específica, nunca município. Unidade desconhecida é recusada no caminho OAuth até confirmação administrativa.
- `alert_type`: `notificacao`, `vistoria`, `protocolo` ou `emissao`.
- `event_kind`: evento estável, distinguindo vistoria agendada, remarcada e realizada; protocolo não é licença emitida.
- `process_ref`: referência estável e sanitizada do processo.
- `summary`: até 1.200 caracteres, sem dados pessoais, conteúdo completo de e-mail, anexos ou links privados.
- `original_date`: data original AAAA-MM-DD; preserve nos reenvios do mesmo evento.
- `status`: situação comprovada, até 70 caracteres.
- `proven_deadline` e `deadline_evidence`: opcionais; prazo somente com comprovação.
- `next_step`: até 500 caracteres; não inventar prazos nem responsáveis.
- `source_ref`: referência interna opaca de auditoria, até 200 caracteres, não mostrada no painel; sem link do Gmail.
- `historical`: true para histórico, sem nova notificação.

Exemplo fictício para banco isolado, **não executar no banco real**:
```json
{
  "client_name":"Cliente Fictício Alfa",
  "unit":"Instalação Fictícia Norte",
  "alert_type":"vistoria",
  "event_kind":"vistoria_agendada",
  "process_ref":"PROC-DEMO-001",
  "summary":"Vistoria fictícia agendada para conferência técnica.",
  "original_date":"2026-11-30",
  "status":"Agendada",
  "next_step":"Conferir documentos técnicos.",
  "source_ref":"origem-ficticia-evento-001",
  "historical":true
}
```
Esperado após a rodada 1: `refused` por cliente e unidade não confirmados, sem
gravação nem notificação. A chave deriva de cliente, unidade, processo, tipo,
evento e data original; reenvio igual preserva o ID e não notifica novamente.
Histórico não substitui eventos mais recentes.

## Rodada 1 operacional — ainda não liberada

A implementação em revisão exige aplicar, somente depois de aprovação e teste
em homologação, as migrations `0026_radar_alert_receipts.sql`,
`0027_ramon_alert_unit_identity.sql` e `0028_ramon_operational_alerts.sql`, nessa
ordem. A 0028 não deve ser executada isoladamente. No caminho OAuth, cliente
ambíguo, unidade não confirmada e campos destinados a outro canal são recusados
sem criar alerta em revisão. O retorno contém `id` e `outcome`: `created`,
`updated`, `already_existed` ou `refused`. A autoria é a conta OAuth dedicada
do Ramon; o PIN do Patrick só serve para autorizar ou revogar o vínculo.

Exemplo exclusivamente fictício de retorno da vistoria para Cliente Teste /
Unidade Piloto, processo TESTE-RAMON-000:

```json
{"ok":true,"id":"00000000-0000-4000-8000-000000000099","created":true,"outcome":"created","review_state":"published","historical":false}
```

Para a liberação real, abra **Agent integrations** no editor Lovable do Radar,
copie de lá o endereço MCP oficial do aplicativo e configure-o como conexão
OAuth personalizada no ChatGPT que executará o Ramon. A URL da tela de login,
o manifesto e um HTTP 401 não comprovam a disponibilidade das ferramentas:
confira `ramon_lookup_clients` e `ramon_upsert_alert` no catálogo desse mesmo
contexto, autorize a conta vinculada e faça primeiro uma consulta fictícia.
Não execute o exemplo de gravação em produção. Revogar na tela de conexão
bloqueia novas chamadas imediatamente, inclusive com token ainda válido.

## Limites e testes
O MCP utiliza credenciais OAuth delegadas e chamadas restritas; não usa o segredo da API legada. Essa API permanece independente, com sua chave revogável, mas não é o caminho solicitado para o ChatGPT.

Testes: `bun supabase/tests/ramon_alerts/test.mjs` e `bun supabase/tests/ramon_alerts/oauth.test.mjs`; testes Vitest de retorno OAuth, PIN e alertas. Cenários: cliente errado/inativo, unidade não confirmada, duplicação, histórico, isolamento entre contas, bloqueio de sessão copiada sem client claim, revogação e auditoria. Telas desktop/mobile e falhas de consentimento também verificadas com respostas fictícias. Não foi validada aprovação OAuth real nem execução em tarefa agendada.
