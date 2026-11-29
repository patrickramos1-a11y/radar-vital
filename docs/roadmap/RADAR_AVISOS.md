# Avisos e Lembretes

Piloto restrito na rota `/avisos`, em **Painel AC**. O seletor de perfis existente não autentica pessoas e não dá acesso aos avisos. A navegação e a rota são desligadas por padrão. Este piloto não muda o acesso das outras áreas, nem transforma avisos em tarefas ou entregas.

## Validar em ambiente isolado

1. Use um Supabase de teste, aplique a migration `radar_private_notices` e configure as variáveis públicas do Vite desse ambiente. Nunca use uma chave privilegiada no frontend.
2. Provisione contas autenticadas de teste no Supabase; no banco de teste, inclua explicitamente os UUIDs autorizados em `public.radar_notice_members`. Deixe `can_publish=false` para quem apenas lê. O navegador não pode modificar essa lista.
3. Inicie ou compile com `VITE_RADAR_NOTICES_ENABLED=true`. A sessão desta aba fica somente em memória e não troca o perfil operacional. Não reutilize uma sessão de outra conta.
4. Confira a tela sem login, uma conta fora da lista, uma leitora e uma publicadora. Teste importação, reenvio da mesma chave e leitura independente por conta. O teste PostgreSQL isolado fica em `supabase/tests/radar_notices/test.mjs` e usa PGlite (dependência de execução isolada, como nos outros testes SQL).
5. Antes de produção, confirme com o responsável quem pode ver os avisos, quem publica, se o ambiente está protegido como esperado e como a aplicação acessará o novo módulo. Só então aplicar a migration no ambiente autorizado, provisionar as permissões e ativar a flag.

## Lote para revisão

A conta publicadora pode colar JSON, revisar os cartões e confirmar a publicação. Quem tem acesso à aba vê **todos** os itens publicados; não usar para avisos pessoais. Não inclua conversas, anexos, links privados de e-mail, dados sensíveis ou credenciais. O conteúdo deve ser um resumo de trabalho revisado, com próximo passo verificável. Não trate a data de acompanhamento como vencimento legal sem confirmação.

Exemplo sem dados reais:

```json
[
  {
    "external_key": "piloto-01",
    "kind": "lembrete",
    "category": "Operacional",
    "priority": "normal",
    "title": "Conferir comprovante",
    "summary": "Exemplo de uma checagem interna.",
    "next_step": "Consultar o registro de envio.",
    "due_on": "2026-12-10"
  }
]
```

Tipos: `aviso`, `lembrete`; categorias: `Ambiental`, `SST`, `Operacional`; prioridades: `normal`, `alta`. Data e próximo passo podem ser nulos para avisos; lembrete precisa de data local (Belém). Use uma chave estável por assunto. Reenviar a mesma chave atualiza o cartão sem duplicá-lo nem zerar a leitura; um novo ciclo que precise chamar atenção recebe uma chave nova.

## Sincronização futura

A publicação manual em lote já existe no piloto. O Dot não está conectado ao banco nem publica automaticamente. Para ativar a sincronização, use uma integração de escrita exclusiva para esse módulo, com credenciais no servidor e sem chave de serviço no frontend. Mantenha o mesmo contrato e a chave idempotente; antes de enviar, filtre escopo, público e dados restritos. Não use o repositório, commits ou builds para transportar avisos reais.
