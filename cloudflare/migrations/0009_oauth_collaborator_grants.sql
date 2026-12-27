CREATE TABLE radar_team_private_oauth_collaborator_grants (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  executor TEXT NOT NULL UNIQUE CHECK (executor IN ('ramon', 'ramon_gestao')),
  collaborator_id TEXT NOT NULL UNIQUE REFERENCES collaborators(id),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  revoked_at TEXT,
  PRIMARY KEY (issuer, subject)
);
