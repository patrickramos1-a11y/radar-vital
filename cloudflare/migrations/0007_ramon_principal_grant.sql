-- Amplia as identidades permitidas, preservando concessões e revogações.
-- Rodar como migração D1 pendente, primeiro apenas em ambiente isolado.
CREATE TABLE radar_team_private_ramon_executor_grants_next (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  executor TEXT NOT NULL CHECK (executor IN ('gestao', 'principal', 'agendado')),
  collaborator_id TEXT NOT NULL REFERENCES collaborators(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  revoked_at TEXT,
  PRIMARY KEY (issuer, subject),
  CHECK (revoked_at IS NULL OR enabled = 0)
) STRICT;

INSERT INTO radar_team_private_ramon_executor_grants_next
  (issuer, subject, executor, collaborator_id, enabled, revoked_at)
SELECT issuer, subject, executor, collaborator_id, enabled, revoked_at
  FROM radar_team_private_ramon_executor_grants;

DROP TABLE radar_team_private_ramon_executor_grants;
ALTER TABLE radar_team_private_ramon_executor_grants_next
  RENAME TO radar_team_private_ramon_executor_grants;

CREATE UNIQUE INDEX ramon_executor_one_enabled
  ON radar_team_private_ramon_executor_grants(executor)
  WHERE enabled = 1 AND revoked_at IS NULL;
