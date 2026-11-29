# Alertas de clientes · PIN individual

O fluxo observado no Ramos Compras publicado é seleção de perfil, criação ou digitação do PIN, sessão no servidor e saída. O Radar reproduz esse fluxo apenas em **Painel AC → Avisos e Lembretes → Alertas de clientes**. Não conecta identidades de aplicações distintas, nem importa seus PINs. O primeiro acesso exige um código individual de uso único para impedir que outra pessoa escolha o PIN de um perfil ainda não ativado.

## Acesso e publicação

- Os alertas internos nunca passam pelo arquivo de avisos públicos. A interface só consulta a API da mesma origem. A sessão expira em oito horas e fica em cookie seguro, não no armazenamento do navegador acessível a scripts.
- Credenciais e dados internos ficam no esquema privado. A leitura exige sessão ativa confirmada no banco; o perfil selecionado no painel legado não é autenticação. Há bloqueio temporário após tentativas repetidas.
- Ativação e reset são exclusivos da gestão com acesso privilegiado ao banco. Verificar a identidade por fonte de trabalho antes de usar `radar_team_private.issue_enrollment(uuid)`. O código dura 48 horas, deve ser entregue individualmente em canal privado e nunca deve ir para Git, e-mail coletivo ou a lista pública. O operador não pede nem recebe o PIN. Emitir um novo código revoga as sessões anteriores daquele perfil.
- Para suspender o acesso, desabilite a conta na tabela privada de acessos. Não altere permissões das outras áreas do Radar.
- Apenas um processo autorizado de ingestão interna pode inserir ou atualizar a tabela de alertas de clientes. Ela começa vazia. Não copiar anexos, dados pessoais, credenciais ou detalhes que não contribuam para a ação. Use chave estável por cliente e evento.

## Validação e implantação

1. Validar a migration em Postgres isolado com pgcrypto; teste em `supabase/tests/radar_team_pin/test.mjs`.
2. Verificar fluxo HTTP com requisições sem sessão, de outra origem, com PIN válido de teste e após logout. Fazer build, suite de testes e revisão de diff.
3. Verificar projeto e backup de produção. Aplicar a migration aditiva, sem cadastrar pessoas, gerar códigos ou inserir dados reais neste passo.
4. Publicar o frontend e API juntos no Vercel; conferir que o painel público continua abrindo e que a API exige sessão. Só depois organizar a entrega de códigos individuais e a primeira carga interna.
