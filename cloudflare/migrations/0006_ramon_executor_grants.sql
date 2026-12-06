-- Identidades OAuth do Ramon têm vínculo próprio; não reutilizar os grants Supabase.
-- Não existe concessão inicial nem abertura na API genérica/anon.
CREATE TABLE radar_team_private_ramon_executor_grants (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  executor TEXT NOT NULL CHECK (executor IN ('gestao', 'agendado')),
  collaborator_id TEXT NOT NULL REFERENCES collaborators(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  revoked_at TEXT,
  PRIMARY KEY (issuer, subject),
  CHECK (revoked_at IS NULL OR enabled = 0)
) STRICT;

-- Uma identidade ativa por executor neste módulo. Uma revogação não apaga o histórico.
CREATE UNIQUE INDEX ramon_executor_one_enabled
  ON radar_team_private_ramon_executor_grants(executor)
  WHERE enabled = 1 AND revoked_at IS NULL;
