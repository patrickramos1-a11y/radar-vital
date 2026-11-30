# Alertas: leitura individual e histórico

A aba Novos mostra apenas as categorias com itens ainda não lidos. Concluir a
leitura muda somente a visualização daquele perfil; prazo e situação do evento
não mudam. O histórico preserva os registros anteriores e aceita filtros de
tipo, período e texto (cliente, unidade ou processo). A revisão continua
separada. Auto de infração é um tipo próprio; o tipo dos itens antigos não muda.

Verificação com dados fictícios:
- `node supabase/tests/ramon_alerts/inbox.mjs`
- `npm test -- --run src/features/team-alerts/TeamAlerts.test.tsx`

Antes do deploy, validar a migração aditiva 0026 em banco de teste e seguir a
política de lançamento do projeto, incluindo backup e conferência em
produção. Aplicar a migração antes da interface. Os RPCs anteriores continuam
disponíveis e não é necessário apagar ou importar registros para testar.

O primeiro lançamento em operação entra na fila ainda que a ocorrência seja
de data anterior. A importação histórica usa a opção explícita `historical: true`.
Eventos distintos de um processo são independentes e não arquivam seus
vizinhos; reenvio não transforma um alerta operacional em histórico.
