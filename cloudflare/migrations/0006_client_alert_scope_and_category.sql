-- Preserva os avisos e permite eventos sem unidade/processo, além de autos de infração.
CREATE TABLE "radar_team_private_client_alerts_new" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "integration_id" TEXT NOT NULL,
  "event_key" TEXT NOT NULL,
  "client_id" TEXT,
  "client_name_reported" TEXT NOT NULL,
  "unit" TEXT NOT NULL,
  "process_ref" TEXT NOT NULL,
  "alert_type" TEXT NOT NULL,
  "event_kind" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "original_date" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "proven_deadline" TEXT,
  "deadline_evidence" TEXT,
  "next_step" TEXT NOT NULL,
  "source_ref" TEXT,
  "review_state" TEXT NOT NULL,
  "review_reason" TEXT,
  "is_historical" INTEGER NOT NULL DEFAULT 0 CHECK ("is_historical" IN (0, 1)),
  "notify" INTEGER NOT NULL DEFAULT 0 CHECK ("notify" IN (0, 1)),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((alert_type IN ('notificacao', 'vistoria', 'protocolo', 'emissao', 'auto_infracao'))),
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE SET NULL,
  CHECK (((length(client_name_reported) >= 1) AND (length(client_name_reported) <= 140))),
  CHECK ((length(deadline_evidence) <= 300)),
  CHECK (((length(event_kind) >= 1) AND (length(event_kind) <= 60))),
  UNIQUE ("integration_id", "event_key"),
  FOREIGN KEY ("integration_id") REFERENCES "radar_team_private_integrations" ("id"),
  CHECK (((length(next_step) >= 1) AND (length(next_step) <= 500))),
  PRIMARY KEY ("id"),
  CHECK (((length(process_ref) >= 0) AND (length(process_ref) <= 120))),
  CHECK ((review_state IN ('published', 'in_review', 'discarded'))),
  CHECK ((length(source_ref) <= 200)),
  CHECK (((length(status) >= 1) AND (length(status) <= 70))),
  CHECK (((length(summary) >= 1) AND (length(summary) <= 1200))),
  CHECK (((length(unit) >= 0) AND (length(unit) <= 140)))
);
INSERT INTO "radar_team_private_client_alerts_new" SELECT * FROM "radar_team_private_client_alerts";
DROP TABLE "radar_team_private_client_alerts";
ALTER TABLE "radar_team_private_client_alerts_new" RENAME TO "radar_team_private_client_alerts";
CREATE INDEX "client_alerts_client_idx" ON "radar_team_private_client_alerts" (client_id, original_date DESC);
CREATE INDEX "client_alerts_process_idx" ON "radar_team_private_client_alerts" (integration_id, process_ref);
