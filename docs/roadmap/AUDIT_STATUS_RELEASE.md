# Liberação da situação de auditoria

Destino: projeto Lovable `ff634e1a-388b-4ec0-8a30-e4b3f23c2e3e`, banco que
atende `radar-vital.vercel.app`. Esta alteração não migra dados.

1. Confirmar backup recuperável do PostgreSQL e registrar a versão atual do
   frontend e o último registro em `drizzle.__drizzle_migrations`. Se o backup
   não puder ser confirmado, não iniciar a aplicação.
2. Aplicar `0026_audit_status_session_authorization.sql` pelo fluxo de migrations
   do Lovable. Conferir que há exatamente um UUID na tabela privada de
   aprovadores e que os dois RPCs novos existem. Não expor esse UUID na UI.
3. Publicar o frontend validado. Com uma sessão de colaborador, conferir que
   Pendente/Em andamento funcionam e que Concluída não aparece. Com a sessão do
   Patrick, conferir a opção Concluída. Não alterar dados reais só para teste:
   usar um cliente fictício em homologação ou o próximo caso autorizado.
4. Aplicar `0027_retire_legacy_audit_writers.sql` somente depois de confirmar
   que o frontend usa os RPCs novos. Conferir que anon/authenticated não têm
   EXECUTE nos três RPCs antigos e que os novos continuam disponíveis.

Reversão antes de 0027: voltar o frontend anterior; manter 0026 inerte. Depois
de 0027: voltar o frontend anterior e, apenas durante o retorno, restaurar os
grants antigos a anon/authenticated. Isso reabre o comportamento antigo, por
isso deve ser temporário e auditado. As migrations aplicadas não são editadas;
qualquer correção segue em nova migration. Não há restauração de linhas.

Teste isolado: `node supabase/tests/audit_status/test.mjs`. O teste cobre sessão
ausente, colaborador, Patrick, validação sem conclusão, preservação de
observação, avaliação de critérios e revogação dos RPCs legados.
