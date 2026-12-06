-- Visões do Radar no D1, traduzidas à mão das visões do Postgres (onda 3).
-- O supabase-js lê como tabela (só leitura). Mesmas colunas, na mesma ordem.
-- Traduções: unnest(lista) → json_each (listas são JSON no D1); date_trunc('month') →
-- 'AAAA-MM-01'; now() e CURRENT_DATE em UTC, como no Supabase; FILTER existe no SQLite.
-- Conferidas contra o Postgres em cloudflare/tests/views.test.mjs.
-- Diferença conhecida: lower() do SQLite só troca letras sem acento (nomes iguais com
-- maiúsculas acentuadas diferentes não casariam; nos dados de 12/2026 não acontece).

CREATE VIEW "audit_campaign_summary" AS
SELECT audit.id AS audit_id,
  count(item.id) AS total_clients,
  count(item.id) FILTER (WHERE item.status = 'pending') AS pending,
  count(item.id) FILTER (WHERE item.status = 'in_progress') AS in_progress,
  count(item.id) FILTER (WHERE item.status = 'completed') AS completed,
  count(item.id) FILTER (WHERE item.status = 'validated') AS validated,
  CASE WHEN count(item.id) = 0 THEN 0
       ELSE CAST(round(100.0 * count(item.id) FILTER (WHERE item.status = 'validated') / count(item.id)) AS INTEGER)
  END AS progress
FROM audits audit
LEFT JOIN audit_client_items item ON item.audit_id = audit.id
GROUP BY audit.id;

CREATE VIEW "challenge_summary" AS
SELECT challenge.id AS challenge_id,
  count(DISTINCT participant.id) AS participant_count,
  count(DISTINCT item.id) AS linked_item_count,
  CASE WHEN challenge.status = 'active' AND challenge.due_at <= strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'
       THEN 'awaiting_validation' ELSE challenge.status END AS effective_status
FROM challenges challenge
LEFT JOIN challenge_participants participant ON participant.challenge_id = challenge.id
LEFT JOIN challenge_items item ON item.challenge_id = challenge.id
GROUP BY challenge.id;

CREATE VIEW "collaborator_star_balances" AS
SELECT collaborator.id AS collaborator_id,
  collaborator.name AS collaborator_name,
  collaborator.color AS collaborator_color,
  collaborator.photo_url,
  coalesce(sum(tx.amount), 0) AS balance,
  coalesce(sum(tx.amount) FILTER (WHERE tx.amount > 0), 0) AS credits,
  coalesce(sum(tx.amount) FILTER (WHERE tx.amount < 0), 0) AS debits
FROM collaborators collaborator
LEFT JOIN star_transactions tx ON tx.collaborator_id = collaborator.id
GROUP BY collaborator.id, collaborator.name, collaborator.color, collaborator.photo_url;

CREATE VIEW "star_treasury_summary" AS
SELECT coalesce(sum(amount), 0) AS collective_balance,
  coalesce(sum(amount) FILTER (WHERE amount > 0), 0) AS total_credits,
  coalesce(sum(amount) FILTER (WHERE amount < 0), 0) AS total_debits,
  count(*) AS transaction_count
FROM star_transactions;

CREATE VIEW "collaborator_performance_all_time" AS
WITH task_stats AS (
  SELECT c.id AS collaborator_id,
    count(t.id) AS tasks_total,
    count(t.id) FILTER (WHERE t.completed) AS tasks_completed,
    count(t.id) FILTER (WHERE NOT t.completed AND t.due_date IS NOT NULL AND t.due_date < date('now')) AS tasks_overdue
  FROM collaborators c
  LEFT JOIN tasks t ON EXISTS (SELECT 1 FROM json_each(t.assigned_to) a WHERE lower(trim(a.value)) = lower(trim(c.name)))
  GROUP BY c.id
), priority_stats AS (
  SELECT c.id AS collaborator_id,
    count(p.id) AS priorities_total,
    count(p.id) FILTER (WHERE p.status = 'concluida') AS priorities_completed
  FROM collaborators c
  LEFT JOIN priorities p ON EXISTS (SELECT 1 FROM json_each(p.assigned_to) a WHERE lower(trim(a.value)) = lower(trim(c.name)))
  GROUP BY c.id
), deliverable_stats AS (
  SELECT c.id AS collaborator_id,
    count(d.id) AS deliverables_total,
    count(d.id) FILTER (WHERE d.status = 'concluido') AS deliverables_completed
  FROM collaborators c
  LEFT JOIN deliverables d ON EXISTS (SELECT 1 FROM json_each(d.assigned_to) a WHERE lower(trim(a.value)) = lower(trim(c.name)))
  GROUP BY c.id
), comment_stats AS (
  SELECT c.id AS collaborator_id, count(cc.id) AS comments_authored
  FROM collaborators c
  LEFT JOIN client_comments cc ON lower(trim(cc.author_name)) = lower(trim(c.name))
  GROUP BY c.id
), audit_stats AS (
  SELECT c.id AS collaborator_id,
    count(i.id) AS audits_assigned,
    count(i.id) FILTER (WHERE i.status IN ('completed', 'validated')) AS audits_completed
  FROM collaborators c
  LEFT JOIN audit_client_items i ON i.assignee_id = c.id
  GROUP BY c.id
), challenge_stats AS (
  SELECT participant.collaborator_id,
    count(ch.id) FILTER (WHERE ch.status IN ('active', 'awaiting_validation')
      OR (ch.status = 'active' AND ch.due_at <= strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')) AS challenges_active,
    count(ch.id) FILTER (WHERE ch.status = 'won') AS challenges_won
  FROM challenge_participants participant
  JOIN challenges ch ON ch.id = participant.challenge_id
  GROUP BY participant.collaborator_id
), client_stats AS (
  SELECT collaborator_id, count(DISTINCT client_id) AS clients_linked
  FROM client_collaborator_assignments
  GROUP BY collaborator_id
)
SELECT c.id AS collaborator_id,
  c.name AS collaborator_name,
  c.color AS collaborator_color,
  c.photo_url,
  coalesce(task_stats.tasks_total, 0) AS tasks_total,
  coalesce(task_stats.tasks_completed, 0) AS tasks_completed,
  coalesce(task_stats.tasks_overdue, 0) AS tasks_overdue,
  coalesce(priority_stats.priorities_total, 0) AS priorities_total,
  coalesce(priority_stats.priorities_completed, 0) AS priorities_completed,
  coalesce(deliverable_stats.deliverables_total, 0) AS deliverables_total,
  coalesce(deliverable_stats.deliverables_completed, 0) AS deliverables_completed,
  coalesce(comment_stats.comments_authored, 0) AS comments_authored,
  coalesce(audit_stats.audits_assigned, 0) AS audits_assigned,
  coalesce(audit_stats.audits_completed, 0) AS audits_completed,
  coalesce(challenge_stats.challenges_active, 0) AS challenges_active,
  coalesce(challenge_stats.challenges_won, 0) AS challenges_won,
  coalesce(client_stats.clients_linked, 0) AS clients_linked,
  coalesce(treasury.balance, 0) AS official_star_balance
FROM collaborators c
LEFT JOIN task_stats ON task_stats.collaborator_id = c.id
LEFT JOIN priority_stats ON priority_stats.collaborator_id = c.id
LEFT JOIN deliverable_stats ON deliverable_stats.collaborator_id = c.id
LEFT JOIN comment_stats ON comment_stats.collaborator_id = c.id
LEFT JOIN audit_stats ON audit_stats.collaborator_id = c.id
LEFT JOIN challenge_stats ON challenge_stats.collaborator_id = c.id
LEFT JOIN client_stats ON client_stats.collaborator_id = c.id
LEFT JOIN collaborator_star_balances treasury ON treasury.collaborator_id = c.id;

CREATE VIEW "collaborator_performance_monthly" AS
WITH events AS (
  SELECT c.id AS collaborator_id, substr(t.completed_at, 1, 7) || '-01' AS month_start,
    1 AS tasks_completed, 0 AS comments_authored, 0 AS stars_delta
  FROM tasks t
  JOIN json_each(t.assigned_to) a
  JOIN collaborators c ON lower(trim(c.name)) = lower(trim(a.value))
  WHERE t.completed = 1 AND t.completed_at IS NOT NULL
  UNION ALL
  SELECT c.id, substr(cc.created_at, 1, 7) || '-01', 0, 1, 0
  FROM client_comments cc
  JOIN collaborators c ON lower(trim(c.name)) = lower(trim(cc.author_name))
  UNION ALL
  SELECT tx.collaborator_id, substr(tx.created_at, 1, 7) || '-01', 0, 0, tx.amount
  FROM star_transactions tx
)
SELECT collaborator_id, month_start,
  sum(tasks_completed) AS tasks_completed,
  sum(comments_authored) AS comments_authored,
  sum(stars_delta) AS stars_delta
FROM events
GROUP BY collaborator_id, month_start;
