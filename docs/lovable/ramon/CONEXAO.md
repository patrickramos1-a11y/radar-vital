# Ramon → Alertas de clientes

## Estado
A integração privada está disponível no Lovable Cloud. A tela nova está na prévia; a versão publicada precisa ser republicada. Não foram importados e-mails ou alertas reais. Testes de gravação ocorreram apenas em banco isolado com dados fictícios; no endereço real foram confirmados: autorização válida (busca fictícia vazia), chave inválida (401) e cliente inexistente (422, sem gravação). A tela foi testada com respostas fictícias interceptadas, não com uma entrada real por PIN.

## Conectar no ChatGPT
Se Ramon for um GPT personalizado que ainda permite editar Ações:
1. Abra o GPT → Editar → Configurar → Ações → Criar ação.
2. Importe `https://id-preview--ff634e1a-388b-4ec0-8a30-e4b3f23c2e3e.lovable.app/ramon-openapi.json`. Após republicar, use `https://radar-vital.lovable.app/ramon-openapi.json`.
3. Autenticação: **Chave de API → Bearer**. Cole somente no campo protegido a chave que você gerou/copiou no formulário seguro. Não cole na conversa, no schema ou nas instruções.
4. Mantenha o GPT privado. Se o workspace restringir domínios de ações, o administrador precisa permitir o domínio indicado no campo `servers` do schema importado.
5. Teste primeiro `buscarClientes`, com um nome fictício inexistente: a lista deve vir vazia. Não publique alertas reais antes da conferência.

A integração é uma API OpenAPI para Ações, não é o MCP público anterior. Não use aquele MCP para publicar alertas.

**Limitação importante:** um GPT usa Apps OU Ações, não ambos ao mesmo tempo, conforme a documentação da OpenAI. Se a leitura do Gmail do Ramon depende de Apps ou de uma tarefa agendada, não há garantia de que esta Ação possa ser usada na mesma rotina. É necessário confirmar a modalidade do Ramon antes de prometer publicação automática três vezes ao dia. A OpenAI também anunciou migração dos GPTs para plugins; siga os avisos da sua conta. Nenhuma configuração no ChatGPT foi feita por este projeto.

## Autorizar e revogar
A chave é exclusiva desta integração e não é o PIN de Patrick. Troque `RAMON_API_TOKEN` no formulário seguro de Secrets do Lovable Cloud para revogar a chave antiga; depois substitua a chave nas Ações do ChatGPT e redeploye `ramon-alerts` para confirmar a nova configuração. Você também pode pedir aqui para desativar a integração; isso bloqueia consultas e publicações. O servidor nunca retorna a chave.

## Campos
- `client_id`: UUID retornado por `buscarClientes`; sem ele fica em revisão.
- `client_name`: nome exato retornado pela busca.
- `unit`: filial ou instalação específica, NÃO município. A primeira unidade não confirmada fica em revisão; Patrick confirma explicitamente na tela, e as próximas publicações dessa unidade podem ser liberadas.
- `alert_type`: `notificacao`, `vistoria`, `protocolo` ou `emissao`.
- `event_kind`: evento específico e estável; mantenha distintos `vistoria_agendada`, `vistoria_remarcada`, `vistoria_realizada`, `protocolo_realizado`, `licenca_emitida`.
- `process_ref`: referência estável do processo, sem informações pessoais.
- `summary`: resumo sanitizado, até 1.200 caracteres.
- `original_date`: data original do evento, AAAA-MM-DD. Registros anteriores ao dia de envio são tratados conservadoramente como histórico.
- `status`: situação comprovada, até 70 caracteres.
- `proven_deadline` + `deadline_evidence`: opcionais; envie juntos apenas quando o prazo estiver comprovado. Não deduza prazos.
- `next_step`: próximo passo, até 500 caracteres.
- `source_ref`: identificador interno opaco da origem, até 200 caracteres, guardado na auditoria e excluído da resposta do painel. Sem links privados ou conteúdo de e-mail.
- `historical`: `true` para registros antigos; não gera notificação.

Nunca envie e-mail completo, anexos, nomes de pessoas, telefones, documentos pessoais ou links do Gmail. O servidor recusa padrões comuns de links, e-mails e documentos/telefones; esse filtro não identifica toda informação pessoal em texto livre. O Ramon deve sanitizar os textos antes de enviar.

## Exemplo fictício
Consulta: `buscarClientes(q="Cliente Fictício Alfa")`.
Se não houver cliente real confirmado, não invente UUID: envie sem `client_id` e mantenha em revisão.

```json
{
  "client_name": "Cliente Fictício Alfa",
  "unit": "Instalação Fictícia Norte",
  "alert_type": "vistoria",
  "event_kind": "vistoria_agendada",
  "process_ref": "PROC-DEMO-001",
  "summary": "Vistoria fictícia agendada para conferência técnica da instalação.",
  "original_date": "2026-11-30",
  "status": "Agendada",
  "next_step": "Confirmar a preparação dos documentos técnicos.",
  "source_ref": "origem-demo-evento-001",
  "historical": true
}
```
Resultado esperado: `ok=true`, `review_state=in_review`, sem publicação no painel comum. Não execute este exemplo no banco real nesta etapa.

A chave de evento é derivada de cliente, processo, tipo, evento e data original. Reenvie exatamente esses campos para atualizar o mesmo evento. Respostas no mesmo fio não devem trocar a data original; um evento distinto precisa de `event_kind` distinto. Histórico não substitui o evento mais recente nem gera nova notificação.

## Testes
`bun supabase/tests/ramon_alerts/test.mjs` valida cliente incorreto/inativo, unidade não confirmada, reenvio sem duplicação, eventos distintos, histórico, acesso entre clientes, revogação e auditoria. `bun run test -- src/features/team-alerts/api.test.ts --maxWorkers=2` valida a fronteira HTTP legada.

As permissões iniciais dos novos alertas são copiadas para uma lista privada; alterações nos vínculos públicos antigos não concedem automaticamente acesso a esses alertas. Mudanças futuras dessa lista devem ser realizadas por um operador autorizado, não pela integração Ramon. O restante do Radar conserva as permissões anteriores.
