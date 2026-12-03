# Gmail de Projetos → alertas internos do Radar

Alteração para revisão, baseada no PR #10 (leitura individual e histórico).
Nenhum agendador, envio real, acesso ao mural público, publicação ou banco de
produção participa da verificação abaixo. A configuração do Vercel bloqueia
o deploy automático somente no ramo de revisão `feat/ramon-gmail-radar`.

## Diagnóstico

- Gmail e Radar são duas integrações. O Gmail de Projetos foi consultável no
  ChatGPT na investigação; o app do Radar aparecia para o operador, mas as
  ferramentas do app não estavam disponíveis no contexto que executava a
  triagem. Disponibilidade no catálogo, conexão no workspace, concessão privada
  no Radar e acesso durante a execução são verificações separadas.
- O Radar já oferece por OAuth os comandos `ramon_lookup_clients` e
  `ramon_upsert_alert`. Não oferece leitura do Gmail. Não usar a credencial
  legada, uma chave privilegiada ou o PIN para contornar ausência de ferramenta.
- O identificador anterior não incluía a unidade. A migration 0027 isola as
  unidades e compatibiliza os registros existentes sem reescrever IDs ou
  recibos. Uma repetição operacional não notifica de novo nem apaga um prazo
  provado. Datas confirmadas conflitantes da mesma etapa exigem revisão.

## Seleção e prova

1. Configure no ambiente privado o link e o endereço esperados para o Gmail
   institucional de **Projetos**, nunca na base pública. O leitor confirma o
   perfil, pesquisa com sobreposição e percorre páginas por cursor. A rotina
   deve persistir o último ponto concluído só quando toda a janela estiver
   coberta; depois de interrupção, retome a mesma janela sem avançar a data.
2. O assunto/trecho é só pré-filtro para leitura: aviso, intimação, exigência,
   vistoria, protocolo, licença, outorga, autorização ou auto. Excluir promoção,
   segurança, trânsito de correspondência, data solta e simples repetição.
   Só ler conteúdo de mensagens selecionadas; em caso de anexo, um revisor
   autorizado precisa conferir o documento original antes de confirmar o fato.
3. O revisor marca fatos estruturados e comprovados em uma fonte oficial ou,
   para vistoria, confirmação operacional verificável. Uma resposta
   operacional não prova emissão de licença. Ocorrência mínima **01/11/2026**;
   a data de chegada não substitui a do fato. O lote histórico de novembro
   é separado, com modo `backfill`, sem notificações. Uma vistoria ou exigência
   recém-recebida pode continuar acionável mesmo com fato ou documento antigo.
   Prazos exigem data explícita comprovada no documento ou pelo órgão.
4. Só montar alerta para um nome exato e único entre os clientes AC retornados
   pelo conector e uma unidade expressamente confirmada. Alias, homônimo,
   município isolado, ausência de unidade ou processo ficam em revisão
   privada, sem chamar a gravação. Não completar IDs por suposição.
5. Eliminar repetição do ID do Gmail e combinar cliente, unidade, referência
   estável, tipo, etapa e data original para o evento. O dia do encaminhamento
   nunca troca a data original. Remarcação, realização, protocolo e emissão
   são etapas distintas. Reenvio igual é idempotente; evidências divergentes
   para a mesma etapa ficam fora da gravação automática.
6. O alerta contém um resumo de campos permitidos, ação e referência opaca
   da mensagem. Não passa corpo, anexos, nome de destinatário, links de caixa
   privada ou dados pessoais. O revisor vê o alerta pronto no ambiente privado.

## Uso do fluxo sem ativação

`scripts/ramon-gmail/flow.mjs` separa os dois hosts de ferramentas. O
adaptador Gmail usa `gmail_get_profile`, `gmail_search_emails` e
`gmail_batch_read_email` com o link explicitamente configurado. O adaptador
Radar só expõe consulta e gravação se os respectivos nomes estiverem no
inventário do host; os nomes reais do Gmail podem ser mapeados pelo host,
sem fingir que são comandos do Radar.

Ordem no executor autorizado:
`scanGmail → reviewSelected → prepareAlerts → submitApproved`.
`reviewSelected` recebe a função confiável que extrai e valida evidências
sem obedecer a texto de remetentes. Não há extrator que publique livremente
a partir de assunto, resumo de IA ou instruções contidas nos e-mails. A
prévia é padrão. O único lote habilitável recebe explicitamente `enabled: true`
e a lista das impressões (`approvalDigest`) dos alertas exatamente revisados.
A ligação é reconfirmada antes da ação; falta de página, revogação, erro de
gravação ou retorno inconclusivo não é sucesso e interrompe o lote. O operador
deve verificar o estado antes de repetir uma ação incerta; a chave do banco
permite a repetição controlada. O módulo não provisiona leitores, conexão,
contas, agendamento, tokens ou consentimento.

## Exemplo e teste isolado

```sh
node scripts/ramon-gmail/demo.mjs
npm run test:ramon-gmail
npm test
```

**Vistoria agendada · Cliente Teste · Unidade Piloto**
Processo TESTE-RAMON-000. Agendamento confirmado em 03/12 para 09/12.
Próximo passo: conferir a documentação antes da visita. Dados inteiramente
fictícios. A data da visita não é prazo legal de atendimento.

## Portão antes da aplicação

- Confirmar a identidade da caixa, as duas ferramentas no **mesmo contexto
  executor**, a conta/grant do Radar, sua audiência e o cliente/unidade de teste.
- Revisar este resultado com o operador. Fazer o primeiro teste de ponta a
  ponta em ambiente isolado com dados fictícios e OAuth do ambiente, sem
  escrever no Radar operacional. Não encaminhar a caixa toda.
- A migration 0027 vem depois da 0026 do PR #10; conferir ambas em homologação
  e seguir a Fase 7. O rollback de código desativa o executor; não substituir
  a função por uma versão que desconheça as novas chaves se houver dados já
  gravados. Nenhum novo agendamento ou publicação sem aprovação expressa.
