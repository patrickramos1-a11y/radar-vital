# Registro de Decisoes Funcionais

As decisoes abaixo sao consideradas fechadas. Qualquer alteracao deve registrar
o motivo, a data e o impacto neste documento.

## D-001 - Tipos de cliente

O cadastro tera exatamente tres opcoes:

- Cliente AC;
- Cliente AV;
- Universo Ramos.

Dentro de Universo Ramos nao havera distincao obrigatoria entre setor, projeto,
departamento ou iniciativa. Todos usam a mesma natureza de cliente interno.

## D-002 - Isolamento do Universo Ramos

Universo Ramos:

- possui pagina propria;
- usa os mesmos recursos de tarefa, comentario, prioridade e entregavel;
- nao aparece por padrao no Painel AC/AV;
- nao entra nos totais AC/AV;
- nao aparece nas consultas gerais da Central sem selecao explicita;
- nao tera permissoes especificas nesta primeira etapa.

## D-003 - Novo cadastro

Havera um unico comando `Novo cliente`. O usuario escolhe AC, AV ou Universo
Ramos no formulario.

Municipio continua obrigatorio para AC/AV e sera opcional ou oculto para
Universo Ramos.

## D-004 - Visao Unificada

Tarefas, prioridades, entregaveis, auditorias e desafios aparecem juntos na
visao operacional do cliente.

Eles nao serao convertidos para uma unica tabela. A unificacao acontece por um
adaptador de consulta e apresentacao.

## D-005 - Auditorias

- Uma auditoria e uma campanha que abrange clientes AC ativos.
- Varias auditorias podem existir simultaneamente.
- Cada campanha cria um item individual por cliente.
- O painel permite selecionar uma auditoria e visualizar seus estados.
- Apenas Patrick valida e encerra auditorias.
- Auditorias vinculadas ao cliente aparecem na Visao Unificada.

## D-006 - Desafios

- Um desafio pode ter um ou varios participantes.
- Recompensa e penalidade sao configuradas antes da validacao.
- Cada participante recebe recompensa integral.
- Cada participante recebe penalidade integral.
- O vencimento apenas muda o desafio para `aguardando_validacao`.
- Apenas Patrick confirma sucesso ou insucesso.
- Penalidades podem deixar o colaborador com saldo negativo.

## D-007 - Avaliacoes e unidades

- Joinha e reconhecimento visual e vale zero ponto.
- Uma estrela comum vale uma estrela-base.
- A Super Estrela vale dez estrelas-base.
- A recompensa nao e dividida entre os participantes.

## D-008 - Tesouro

- O saldo oficial vem de um livro de transacoes imutavel.
- O Tesouro coletivo e a soma dos saldos individuais, inclusive negativos.
- Patrick pode conceder estrelas sem vinculo obrigatorio com entregavel.
- O credito inicial de 500 estrelas sera uma acao administrativa em lote.
- Zerar uma divida significa criar uma liquidacao, sem apagar o historico.
- Ajustes usam estorno e nova transacao.

## D-009 - Valor financeiro

- Uma estrela-base vale R$ 1,00 na vigencia atual.
- Uma Super Estrela equivale a dez estrelas-base e vale R$ 10,00 na vigencia
  atual.
- A taxa pode variar no futuro, mas cada credito, saque e liquidacao deve
  guardar a taxa aplicada. Valores historicos nao sao recalculados.

## D-010 - Meta coletiva

A meta de 4.000 estrelas e contexto gerencial e nao e requisito obrigatorio da
primeira implementacao. Ela podera ser configurada futuramente como meta anual.

## D-011 - Performance

A Performance nao se limita a entregaveis. Ela deve permitir comparacao
separada e consolidada de:

- estrelas e Super Estrelas;
- joinhas;
- tarefas;
- comentarios;
- prioridades;
- entregaveis;
- desafios;
- auditorias;
- clientes vinculados;
- empresas atendidas;
- tempo medio e atrasos.

## D-012 - Governanca administrativa na versao atual

Patrick e o unico administrador autorizado a:

- validar e encerrar auditorias;
- resolver desafios;
- conceder ou remover estrelas manualmente;
- realizar liquidacoes;
- corrigir movimentacoes financeiras.

Nesta versao, o painel permanece com o fluxo atual de acesso, sem login
obrigatorio. Portanto, essa regra sera operacional e de interface, seguindo o
usuario selecionado no painel. Ela nao constitui uma fronteira de seguranca no
banco enquanto a autenticacao estiver adiada.

## D-013 - Publicacao unica

As fases do roadmap sao etapas internas de desenvolvimento. Nao havera uma
publicacao no Lovable ao final de cada fase.

Todo o pacote sera publicado uma unica vez, depois da validacao integrada das
Fases 0 a 7.

## D-014 - Ambiente isolado

Durante o desenvolvimento:

- o codigo fica em uma branch de integracao separada de `main`;
- o banco usa Supabase local ou projeto de teste;
- commits intermediarios podem ser enviados para a branch de integracao;
- o Supabase de producao permanece sem as novas migrations;
- o Lovable publicado permanece com a versao atual.

## D-015 - Ordem do lancamento final

No ciclo final:

1. gerar backup do banco de producao;
2. revisar o `dry-run` das migrations;
3. aplicar somente migrations compativeis com o acesso atual;
4. confirmar que a versao antiga continua funcional;
5. mesclar a branch de integracao em `main`;
6. confirmar a sincronizacao do Lovable;
7. publicar a atualizacao;
8. executar smoke tests operacionais.

O banco entra primeiro porque o novo frontend dependera das novas estruturas.
As migrations precisam manter compatibilidade temporaria com o frontend antigo.

## D-016 - Autenticacao adiada

O lancamento atual nao tera login, senha, link magico, convite por e-mail nem
cadastro de contas. O painel continuara com o mesmo acesso e seletor de usuario
existentes na versao publicada.

Os artefatos locais de Supabase Auth, `AuthGate`, pagina de login, convite por
e-mail e corte de RLS nao devem ser publicados nesta rodada. Eles permanecem
apenas como estudo tecnico e poderao ser retomados em um roadmap futuro.

## D-017 - Compatibilidade das migrations atuais

As migrations locais de fundacao, auditorias, desafios, Tesouro e Performance
foram inicialmente escritas assumindo `auth.users`, `auth.uid()` e politicas
RLS para usuarios autenticados. Antes do lancamento atual, elas devem ser
revisadas ou substituidas por migrations compativeis com o acesso vigente.

Nenhuma migration que exija login pode ser aplicada no banco de producao nesta
rodada sem nova decisao registrada.

## D-018 - Perfis de recompensa e adesao ao Tesouro

- Perfil profissional e adesao ao Tesouro sao dados separados.
- Producao pode solicitar adesao ao Tesouro; apenas membros ativos participam
  do ranking e do saldo coletivo.
- Estagiarios e prestadores usam recompensa individual e nao participam do
  Tesouro ou ranking.
- Patrick aprova ou encerra adesoes ao Tesouro.

## D-019 - Destino de recompensa de desafios

- Desafio individual de colaborador de producao destina-se obrigatoriamente ao
  Tesouro.
- Desafio geral, de setor, projeto ou empresa permite ao membro ativo de
  producao escolher Tesouro ou saque individual, quando a politica do desafio
  permitir.
- Saque individual de producao paga 25% do valor financeiro aprovado e nao
  registra estrelas nem ranking.
- Estagiario e prestador recebem 100% do valor individual aprovado.
- Nenhum credito ocorre no aceite: Patrick valida a conclusao antes de aplicar
  recompensa ou penalidade.

## D-020 - Entregaveis semanais concluidos (2026-10-21)

Entregaveis representam somente trabalhos concluidos. Uma prioridade concluida
gera uma entrega automaticamente, sem duplicar entregas historicas ja vinculadas.
Entregaveis historicos abertos ou em andamento voltam ao fluxo de prioridades.
Uma entrega concluida tambem pode ser cadastrada manualmente.

A Central de Entregas mostra uma lista agrupada pela semana da conclusao e,
dentro dela, por colaborador. Entregas com varios responsaveis aparecem no grupo
de cada um, mas contam uma unica vez nos totais. A avaliacao segue D-007.
Esta decisao especializa a apresentacao de D-004 sem unificar as tabelas.

## D-021 - Publicacao inicial do Plano Mestre (2026-10-25)

Por solicitacao expressa, o Plano Mestre do Universo Ramos sera publicado como
modulo oficial antes da futura normalizacao completa. Esta e uma excecao
especifica ao ciclo de publicacao unico de D-014/D-015, nao uma liberacao
geral de migrations pendentes do roadmap.

- A migration aditiva cria um documento versionado separado dos registros
  operacionais. Setores, pessoas, desafios, tarefas e comentarios continuam
  nas tabelas atuais e sao lidos sem migracao destrutiva.
- Nucleos, capacidades, responsabilidades, solicitacoes novas, planejamento,
  pedidos de capacitacao e pedidos para assumir responsabilidade sao salvos no
  documento do Plano Mestre. Cadastros anteriores no navegador podem ser
  mesclados mediante acao explicita e exportados em JSON.
- Acesso e permissao seguem o modelo atual sem login de D-016. Portanto, os
  cadastros compartilhados nao tem controle de autoria ou aprovacao confiavel.
  Certificacao, aprovacao e efeitos no trabalho operacional nao sao inferidos.
- Primeiro o usuario aplica e verifica o SQL no projeto correto. So depois o
  frontend e publicado e testado na URL oficial.

## D-022 - Preparacao autenticada do Plano Mestre (2026-10-26)

Por autorizacao expressa, corrigir e aplicar os scripts de fundacao, biblioteca
e jornada oficial, preservando hashes das fontes e o acesso operacional atual.
Publicar a versao atual apos verificacao. Esta autorizacao prepara as regras
autenticadas do modulo; nao ativa `auth_enforced` nem introduz login na interface.
A virada final depende de contas vinculadas, administrador confirmado e testes
autenticados. Permissoes publicas dos dominios operacionais permanecem intactas.

## D-023 - Escopo de jornada por nucleo (2026-10-27)

- A biblioteca de capacidades e comum e continua exibindo todas as capacidades
  cadastradas.
- A jornada de cada colaborador usa apenas as capacidades e competencias do
  nucleo ao qual ele foi vinculado.
- O PAC, a escada de cargos e os 84 pontos existentes pertencem exclusivamente
  ao Nucleo Tecnico. Capacidades de Suporte ou Administrativo nao alteram essa
  promocao.
- Suporte e Administrativo ja possuem seus recortes de capacidades e
  competencias. Seus marcos de promocao serao liberados somente depois da
  definicao formal dos respectivos PACs, metas e cargos.

## D-024 - Processos como caminho final de prioridades e tarefas (2026-11-25)

- Prioridades e tarefas passam a ser apresentadas como Processos: um menu
  unico (`/processos`) e uma unica aba na Central (`?tab=processos`).
- As tabelas continuam separadas, como em D-004. A uniao acontece no
  adaptador `reconcileProcesses` e na tela.
- Endereços antigos continuam funcionando: `/minhas-prioridades` leva a
  `/processos`, e `?tab=priorities` ou `?tab=tasks` abrem a aba Processos.
- Planejamento e repeticao ficam na tarefa raiz. Uma prioridade planejada ou
  repetida ganha a tarefa raiz no momento em que e criada ou editada.
- Repeticao usa a coluna existente `tasks.recurrence` (semanal ou mensal).
  Ao concluir um periodo, o proximo abre como um novo processo com o mesmo
  cliente, responsavel, peso e subtarefas diretas; o indice unico
  `(recurrence_origin_id, due_date)` impede repeticoes duplicadas.
- Intervalos livres (a cada N dias ou meses) ja tem regra em
  `processRecurrence.ts`, mas dependem de migration futura.

## D-025 - Processos v2: tudo vira processo (2026-11-25)

- Substitui a parte de D-024 que mantinha prioridade e tarefa lado a lado.
  O processo e a tarefa raiz; etapas sao as subtarefas.
- Peso de 1 a 5 em `tasks.weight`; peso 5 = Maxima. Nao existe mais promover
  para prioridade nem voltar para tarefa. A urgencia (`tasks.priority`) passa
  a acompanhar o peso.
- A tabela `priorities` fica so como historico. As prioridades abertas foram
  convertidas em processos; as sem cliente foram para RAMOS ENGENHARIA.
- Todo processo principal concluido vira entregavel
  (`deliverables.source_task_id`). Etapas nao viram entregavel.
- Comentario de acompanhamento fica ligado ao processo
  (`client_comments.task_id`).
- Repeticao: processo-mae aberto, com uma etapa por periodo; aceita intervalo
  livre (`recurrence = 'custom'`).
- Envelhecimento automatico nao cria mais prioridades. Os processos que ja
  vieram dele continuam subindo um ponto de peso a cada `weight_step_days`.
- Desenho completo em `docs/roadmap/PROCESSOS_V2.md`.

## D-026 - Entrada geral do Radar por perfil e PIN (2026-11-30)

- Decisao do Patrick (admin) em 30/11/2026: todo o Radar passa a exigir
  perfil + PIN antes de mostrar qualquer tela. Substitui a regra que mantinha
  o acesso sem login na versao publicada.
- PIN de 4 a 8 numeros; no primeiro acesso a pessoa cria o proprio PIN.
  Sessao de 30 dias guardada no aparelho; 5 erros bloqueiam 15 minutos.
- O admin (collaborators.role = 'admin') redefine PINs pelo menu do perfil
  ("PINs da equipe"); cada reset vai para activity_logs.
- Limite conhecido: as tabelas continuam com leitura e escrita publicas no
  banco. O portao protege a interface; fechar o banco exige migrar as
  politicas para sessao verificada em etapa propria.

## D-027 - MCP privado do Ramon com login separado (2026-11-30)

- Patrick autorizou OAuth e uma conta separada exclusivamente para autorizar
  o Ramon, sem novo perfil e sem substituir os colaboradores ou seus PINs.
- O MCP deixa de oferecer o catalogo publico de clientes, colaboradores e
  tarefas. Expoe somente busca limitada de clientes AC ativos/unidades
  confirmadas e criacao/atualizacao dos alertas internos da integracao Ramon.
- A conta precisa ser vinculada por sessao PIN verificada de um administrador
  da lista privada de alertas. A autorizacao e revogavel e nao concede acesso
  administrativo, acesso ao mural publico ou outras tabelas operacionais.
- Login e consentimento OAuth sao excecoes tecnicas ao portao da interface;
  todas as telas de negocio continuam sob o PIN. Nao alterar RLS operacionais.
- A ativacao do OAuth nao comprova publicacao nem execucao de tarefas agendadas
  no ChatGPT; esses fluxos exigem verificacao separada.

## D-028 - Escopo operacional e acompanhamento interno do Ramon (2026-12-04)

- Amplia D-027 por autorizacao expressa do Patrick: o Ramon pode registrar
  alertas internos, criar processos V2 e comentar em processos, somente nos
  clientes AC, unidades e operacoes concedidos individualmente.
- O ator e sempre a conta OAuth dedicada. O PIN humano apenas autoriza e
  revoga; nenhuma entrada do cliente pode informar o autor. O banco confere
  identidade, concessao e vinculos a cada chamada e guarda origem, ID da
  operacao, destino, data e resultado na trilha privada.
- Processos exigem responsavel ativo vinculado ao cliente, peso explicito e
  evidencia quando houver vencimento. Reenvio usa idempotencia no servidor.
  Nenhuma recorrencia, conclusao ou exclusao e executada pelo Ramon.
- D-025 continua definindo o acompanhamento humano em
  `client_comments.task_id`. Como essa tabela tem leitura publica na versao
  atual, os comentarios do Ramon usam a trilha privada
  `ramon_internal_process_comments`, ligada ao ID do processo e exibida no
  acompanhamento interno. Como `tasks` nao registra unidade, a operacao so
  comenta processos criados pelo Ramon com unidade comprovada. Nao alterar as
  politicas operacionais existentes sem outra decisao e teste de compatibilidade.
- A rotina de Gmail recebe apenas a permissao de publicar alertas internos
  selecionados; criacao e comentario de processo exigem ordem explicita do
  Patrick. A permissao OAuth isolada nao ativa nenhuma rotina.

## Decisoes pendentes


| ID | Tema | Momento limite |
| --- | --- | --- |
| P-001 | Valor em reais de uma estrela | Antes da primeira liquidacao |
| P-002 | Forma de pagamento e comprovante | Antes da primeira liquidacao |
| P-003 | Exibicao publica ou privada do valor em reais | Durante a Fase 5 |
| P-004 | Meta anual configuravel no produto | Depois da Fase 6 |
| P-005 | Supabase local ou projeto remoto de teste | Antes de concluir a Fase 0 |
| P-006 | PACs, metas de promocao e cargos dos nucleos Suporte e Administrativo | Antes de liberar a escada desses nucleos |
