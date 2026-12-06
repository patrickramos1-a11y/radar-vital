-- Gerado por cloudflare/tools/generate-d1.mjs a partir de 105 migrações (drizzle/migrations/0025_index_ramon_oauth_grants_collaborator.sql).
-- NÃO editar à mão: altere as migrações do Postgres ou o gerador e gere de novo.

CREATE TABLE "auth_users" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "password_hash" TEXT,
  "raw_user_meta_data" TEXT NOT NULL DEFAULT '{}',
  "raw_app_meta_data" TEXT NOT NULL DEFAULT '{}',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "last_sign_in_at" TEXT
);
CREATE UNIQUE INDEX "auth_users_email" ON "auth_users" (lower("email"));
CREATE TABLE "auth_refresh_tokens" (
  "token_hash" TEXT NOT NULL PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "auth_users" ("id") ON DELETE CASCADE,
  "session_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "expires_at" TEXT NOT NULL,
  "revoked_at" TEXT
);
CREATE INDEX "auth_refresh_tokens_session" ON "auth_refresh_tokens" ("session_id");
CREATE TABLE "auth_login_attempts" (
  "key" TEXT NOT NULL,
  "attempted_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "success" INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "auth_login_attempts_key" ON "auth_login_attempts" ("key", "attempted_at");
CREATE TABLE "_sync_flags" ("flag" TEXT NOT NULL PRIMARY KEY);
-- Conferências dentro de um lote atômico: inserir aqui uma linha com ok = 0 desfaz o lote inteiro.
CREATE TABLE "_assert" ("ok" INTEGER NOT NULL);
CREATE TRIGGER "_assert_check" BEFORE INSERT ON "_assert" WHEN NEW.ok IS NOT 1
BEGIN
  SELECT RAISE(ABORT, 'APP:ASSERT:conferencia do lote falhou');
END;

CREATE TABLE "activity_logs" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "user_name" TEXT NOT NULL,
  "action_type" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT,
  "entity_name" TEXT,
  "client_name" TEXT,
  "description" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "old_value" TEXT,
  "new_value" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE "app_users" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  PRIMARY KEY ("id")
);

CREATE TABLE "audit_client_items" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "audit_id" TEXT NOT NULL,
  "client_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "assignee_id" TEXT,
  "notes" TEXT,
  "started_at" TEXT,
  "completed_at" TEXT,
  "validated_at" TEXT,
  "validated_by" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("assignee_id") REFERENCES "collaborators" ("id") ON DELETE SET NULL,
  UNIQUE ("audit_id", "client_id"),
  FOREIGN KEY ("audit_id") REFERENCES "audits" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE RESTRICT,
  PRIMARY KEY ("id"),
  CHECK ((status IN ('pending', 'in_progress', 'completed', 'validated')))
);

CREATE TABLE "audit_client_results" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "audit_client_item_id" TEXT NOT NULL,
  "audit_criterion_id" TEXT NOT NULL,
  "result" TEXT NOT NULL DEFAULT 'pending',
  "notes" TEXT,
  "evidence_url" TEXT,
  "evaluated_at" TEXT,
  "evaluated_by" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  UNIQUE ("audit_client_item_id", "audit_criterion_id"),
  FOREIGN KEY ("audit_client_item_id") REFERENCES "audit_client_items" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("audit_criterion_id") REFERENCES "audit_criteria" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id"),
  CHECK ((result IN ('pending', 'ok', 'not_ok', 'not_applicable')))
);

CREATE TABLE "audit_criteria" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "audit_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "display_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("audit_id") REFERENCES "audits" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id"),
  CHECK ((length(trim(title)) > 0))
);

CREATE TABLE "audit_events" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "audit_id" TEXT NOT NULL,
  "audit_client_item_id" TEXT,
  "actor_user_id" TEXT NOT NULL DEFAULT 'Sistema',
  "action_type" TEXT NOT NULL,
  "before_data" TEXT,
  "after_data" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("audit_client_item_id") REFERENCES "audit_client_items" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("audit_id") REFERENCES "audits" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id")
);

CREATE TABLE "audits" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "title" TEXT NOT NULL,
  "description" TEXT,
  "objective" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "starts_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "due_at" TEXT,
  "closed_at" TEXT,
  "created_by" TEXT NOT NULL DEFAULT 'Sistema',
  "validated_by" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK (((due_at IS NULL) OR (due_at >= starts_at))),
  PRIMARY KEY ("id"),
  CHECK ((status IN ('draft', 'active', 'closed', 'cancelled'))),
  CHECK ((length(trim(title)) > 0))
);

CREATE TABLE "challenge_completion_conditions" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "challenge_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_required" INTEGER NOT NULL DEFAULT 1 CHECK ("is_required" IN (0, 1)),
  "completed_at" TEXT,
  "completed_by" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("challenge_id") REFERENCES "challenges" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id"),
  CHECK ((sort_order >= 0)),
  CHECK ((length(trim(title)) > 0))
);

CREATE TABLE "challenge_events" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "challenge_id" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL DEFAULT 'Sistema',
  "action_type" TEXT NOT NULL,
  "before_data" TEXT,
  "after_data" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("challenge_id") REFERENCES "challenges" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id")
);

CREATE TABLE "challenge_evidences" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "challenge_id" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "url" TEXT,
  "created_by" TEXT NOT NULL DEFAULT 'Sistema',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("challenge_id") REFERENCES "challenges" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id")
);

CREATE TABLE "challenge_items" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "challenge_id" TEXT NOT NULL,
  "item_type" TEXT NOT NULL,
  "item_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("challenge_id") REFERENCES "challenges" ("id") ON DELETE CASCADE,
  UNIQUE ("challenge_id", "item_type", "item_id"),
  CHECK ((item_type IN ('task', 'priority', 'deliverable'))),
  PRIMARY KEY ("id")
);

CREATE TABLE "challenge_participants" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "challenge_id" TEXT NOT NULL,
  "collaborator_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  UNIQUE ("challenge_id", "collaborator_id"),
  FOREIGN KEY ("challenge_id") REFERENCES "challenges" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE RESTRICT,
  PRIMARY KEY ("id")
);

CREATE TABLE "challenge_value_requests" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "challenge_id" TEXT NOT NULL,
  "collaborator_id" TEXT NOT NULL,
  "justification" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "admin_note" TEXT,
  "requested_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "reviewed_at" TEXT,
  "reviewed_by" TEXT,
  FOREIGN KEY ("challenge_id") REFERENCES "challenges" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE RESTRICT,
  CHECK ((length(trim(justification)) > 0)),
  PRIMARY KEY ("id"),
  CHECK ((status IN ('pending', 'reviewed', 'declined')))
);

CREATE TABLE "challenges" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "title" TEXT NOT NULL,
  "description" TEXT,
  "success_criteria" TEXT NOT NULL,
  "client_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "due_at" TEXT,
  "reward_superstars" INTEGER NOT NULL DEFAULT 0,
  "penalty_stars" INTEGER NOT NULL DEFAULT 0,
  "created_by" TEXT NOT NULL DEFAULT 'Sistema',
  "resolved_by" TEXT,
  "resolved_at" TEXT,
  "resolution_notes" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "challenge_kind" TEXT NOT NULL DEFAULT 'company_general',
  "expected_deliverable" TEXT,
  "evidence_requirements" TEXT,
  "import_key" TEXT,
  "reward_stars" INTEGER NOT NULL DEFAULT 0,
  "reward_status" TEXT NOT NULL DEFAULT 'unpriced',
  "reward_configured_at" TEXT,
  "reward_configured_by" TEXT,
  "completion_mode" TEXT NOT NULL DEFAULT 'guidance',
  CHECK ((challenge_kind IN ('sector', 'project', 'company', 'individual_goal', 'company_general'))),
  CHECK ((((status IN ('won', 'lost')) AND (resolved_at IS NOT NULL)) OR (status NOT IN ('won', 'lost')))),
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE SET NULL,
  CHECK ((completion_mode IN ('guidance', 'checklist', 'mixed'))),
  CHECK ((penalty_stars >= 0)),
  PRIMARY KEY ("id"),
  CHECK ((reward_status IN ('unpriced', 'requested', 'configured', 'non_rewarded'))),
  CHECK ((reward_superstars >= 0)),
  CHECK ((status IN ('draft', 'open', 'accepted', 'in_progress', 'active', 'awaiting_validation', 'won', 'lost', 'cancelled'))),
  CHECK ((length(trim(success_criteria)) > 0)),
  CHECK ((length(trim(title)) > 0))
);

CREATE TABLE "client_collaborator_assignments" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "client_id" TEXT NOT NULL,
  "collaborator_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  UNIQUE ("client_id", "collaborator_id"),
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id")
);

CREATE TABLE "client_comments" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "client_id" TEXT NOT NULL,
  "author_user_id" TEXT,
  "author_name" TEXT NOT NULL DEFAULT 'Patrick',
  "comment_text" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "is_pinned" INTEGER NOT NULL DEFAULT 0 CHECK ("is_pinned" IN (0, 1)),
  "read_celine" INTEGER NOT NULL DEFAULT 0 CHECK ("read_celine" IN (0, 1)),
  "read_gabi" INTEGER NOT NULL DEFAULT 0 CHECK ("read_gabi" IN (0, 1)),
  "read_darley" INTEGER NOT NULL DEFAULT 0 CHECK ("read_darley" IN (0, 1)),
  "read_vanessa" INTEGER NOT NULL DEFAULT 0 CHECK ("read_vanessa" IN (0, 1)),
  "read_patrick" INTEGER NOT NULL DEFAULT 0 CHECK ("read_patrick" IN (0, 1)),
  "comment_type" TEXT NOT NULL DEFAULT 'informativo',
  "required_readers" TEXT NOT NULL DEFAULT '[]',
  "read_timestamps" TEXT NOT NULL DEFAULT '{}',
  "is_closed" INTEGER NOT NULL DEFAULT 0 CHECK ("is_closed" IN (0, 1)),
  "closed_by" TEXT,
  "closed_at" TEXT,
  "is_edited" INTEGER NOT NULL DEFAULT 0 CHECK ("is_edited" IN (0, 1)),
  "is_archived" INTEGER NOT NULL DEFAULT 0 CHECK ("is_archived" IN (0, 1)),
  "archived_by" TEXT,
  "archived_at" TEXT,
  "reply_to_id" TEXT,
  "task_id" TEXT,
  FOREIGN KEY ("author_user_id") REFERENCES "auth_users" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("reply_to_id") REFERENCES "client_comments" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("task_id") REFERENCES "tasks" ("id") ON DELETE SET NULL
);

CREATE TABLE "clients" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "initials" TEXT NOT NULL,
  "logo_url" TEXT,
  "is_priority" INTEGER NOT NULL DEFAULT 0 CHECK ("is_priority" IN (0, 1)),
  "is_active" INTEGER NOT NULL DEFAULT 1 CHECK ("is_active" IN (0, 1)),
  "display_order" INTEGER NOT NULL DEFAULT 1,
  "processes" INTEGER NOT NULL DEFAULT 0,
  "licenses" INTEGER NOT NULL DEFAULT 0,
  "demands_completed" INTEGER NOT NULL DEFAULT 0,
  "demands_in_progress" INTEGER NOT NULL DEFAULT 0,
  "demands_not_started" INTEGER NOT NULL DEFAULT 0,
  "demands_cancelled" INTEGER NOT NULL DEFAULT 0,
  "collaborator_celine" INTEGER NOT NULL DEFAULT 0 CHECK ("collaborator_celine" IN (0, 1)),
  "collaborator_gabi" INTEGER NOT NULL DEFAULT 0 CHECK ("collaborator_gabi" IN (0, 1)),
  "collaborator_darley" INTEGER NOT NULL DEFAULT 0 CHECK ("collaborator_darley" IN (0, 1)),
  "collaborator_vanessa" INTEGER NOT NULL DEFAULT 0 CHECK ("collaborator_vanessa" IN (0, 1)),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "demands_celine" INTEGER NOT NULL DEFAULT 0,
  "demands_gabi" INTEGER NOT NULL DEFAULT 0,
  "demands_darley" INTEGER NOT NULL DEFAULT 0,
  "demands_vanessa" INTEGER NOT NULL DEFAULT 0,
  "lic_validas_count" INTEGER NOT NULL DEFAULT 0,
  "lic_proximo_venc_count" INTEGER NOT NULL DEFAULT 0,
  "lic_fora_validade_count" INTEGER NOT NULL DEFAULT 0,
  "lic_proxima_data_vencimento" TEXT,
  "proc_total_count" INTEGER NOT NULL DEFAULT 0,
  "proc_deferido_count" INTEGER NOT NULL DEFAULT 0,
  "proc_em_analise_orgao_count" INTEGER NOT NULL DEFAULT 0,
  "proc_em_analise_ramos_count" INTEGER NOT NULL DEFAULT 0,
  "proc_notificado_count" INTEGER NOT NULL DEFAULT 0,
  "proc_reprovado_count" INTEGER NOT NULL DEFAULT 0,
  "is_checked" INTEGER NOT NULL DEFAULT 0 CHECK ("is_checked" IN (0, 1)),
  "client_type" TEXT NOT NULL DEFAULT 'AC',
  "is_highlighted" INTEGER NOT NULL DEFAULT 0 CHECK ("is_highlighted" IN (0, 1)),
  "comment_count" INTEGER NOT NULL DEFAULT 0,
  "notif_total_count" INTEGER NOT NULL DEFAULT 0,
  "notif_pendente_count" INTEGER NOT NULL DEFAULT 0,
  "notif_atendida_count" INTEGER NOT NULL DEFAULT 0,
  "municipios" TEXT DEFAULT '[]',
  "cond_atendidas_count" INTEGER NOT NULL DEFAULT 0,
  "cond_a_vencer_count" INTEGER NOT NULL DEFAULT 0,
  "cond_vencidas_count" INTEGER NOT NULL DEFAULT 0,
  "notif_item_atendido_count" INTEGER NOT NULL DEFAULT 0,
  "notif_item_pendente_count" INTEGER NOT NULL DEFAULT 0,
  "notif_item_vencido_count" INTEGER NOT NULL DEFAULT 0,
  "pending_ciencia_count" INTEGER NOT NULL DEFAULT 0,
  "universe_category" TEXT,
  "universe_collaborator_id" TEXT,
  CHECK ((client_type IN ('AC', 'AV', 'UNIVERSO_RAMOS'))),
  PRIMARY KEY ("id"),
  CHECK (((universe_category IS NULL) OR (universe_category IN ('EMPRESA', 'SETOR', 'COLABORADOR', 'PROJETO')))),
  FOREIGN KEY ("universe_collaborator_id") REFERENCES "collaborators" ("id") ON DELETE SET NULL
);

CREATE TABLE "collaborator_comments" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "collaborator_name" TEXT NOT NULL,
  "author_name" TEXT NOT NULL,
  "comment_text" TEXT NOT NULL,
  "context" TEXT NOT NULL DEFAULT 'observacao',
  "is_read" INTEGER NOT NULL DEFAULT 0 CHECK ("is_read" IN (0, 1)),
  "read_at" TEXT,
  "read_by" TEXT,
  "is_archived" INTEGER NOT NULL DEFAULT 0 CHECK ("is_archived" IN (0, 1)),
  "archived_at" TEXT,
  "archived_by" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  PRIMARY KEY ("id")
);

CREATE TABLE "collaborators" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "email" TEXT,
  "color" TEXT NOT NULL DEFAULT '#6366f1',
  "initials" TEXT NOT NULL,
  "user_id" TEXT,
  "is_active" INTEGER NOT NULL DEFAULT 1 CHECK ("is_active" IN (0, 1)),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "role" TEXT NOT NULL DEFAULT 'colaborador',
  "is_central_only" INTEGER NOT NULL DEFAULT 0 CHECK ("is_central_only" IN (0, 1)),
  "photo_url" TEXT,
  UNIQUE ("email"),
  UNIQUE ("name"),
  PRIMARY KEY ("id"),
  FOREIGN KEY ("user_id") REFERENCES "auth_users" ("id") ON DELETE SET NULL
);

CREATE TABLE "deliverable_items" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "deliverable_id" TEXT NOT NULL,
  "item_type" TEXT NOT NULL,
  "item_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("deliverable_id") REFERENCES "deliverables" ("id") ON DELETE CASCADE,
  UNIQUE ("deliverable_id", "item_type", "item_id"),
  PRIMARY KEY ("id"),
  CHECK ((item_type IN ('priority', 'task')))
);

CREATE TABLE "deliverable_ratings" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "deliverable_id" TEXT NOT NULL,
  "rater_name" TEXT NOT NULL,
  "rating_type" TEXT NOT NULL,
  "value" INTEGER NOT NULL DEFAULT 1,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "star_transaction_version" TEXT,
  FOREIGN KEY ("deliverable_id") REFERENCES "deliverables" ("id") ON DELETE CASCADE,
  UNIQUE ("deliverable_id", "rater_name"),
  PRIMARY KEY ("id"),
  CHECK ((rating_type IN ('thumbs', 'star', 'superstar')))
);

CREATE TABLE "deliverables" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "description" TEXT,
  "assigned_to" TEXT NOT NULL DEFAULT '[]',
  "due_date" TEXT,
  "status" TEXT NOT NULL DEFAULT 'concluido',
  "created_by" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "completed_at" TEXT,
  "requester" TEXT,
  "client_id" TEXT,
  "source_priority_id" TEXT,
  "source_task_id" TEXT,
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE SET NULL,
  CHECK ((completed_at IS NOT NULL)),
  CHECK ((status = 'concluido')),
  PRIMARY KEY ("id"),
  FOREIGN KEY ("source_priority_id") REFERENCES "priorities" ("id") ON DELETE CASCADE,
  UNIQUE ("source_priority_id"),
  FOREIGN KEY ("source_task_id") REFERENCES "tasks" ("id") ON DELETE CASCADE,
  UNIQUE ("source_task_id"),
  CHECK ((status IN ('aberto', 'em_andamento', 'concluido', 'cancelado')))
);

CREATE TABLE "master_plan_capability_development_plans" (
  "collaborator_id" TEXT NOT NULL,
  "capability_code" TEXT NOT NULL,
  "target_level" INTEGER NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_by" TEXT NOT NULL,
  FOREIGN KEY ("capability_code") REFERENCES "master_plan_capability_library" ("code") ON DELETE CASCADE,
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("collaborator_id", "capability_code"),
  CHECK (((target_level >= 0) AND (target_level <= 3))),
  FOREIGN KEY ("updated_by") REFERENCES "collaborators" ("id")
);

CREATE TABLE "master_plan_capability_library" (
  "code" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "criteria" TEXT NOT NULL,
  "source_sha256" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK (((json_type(payload) = 'object') AND (CAST(json_extract(payload, '$.code') AS TEXT) = code))),
  CHECK ((json_type(criteria) = 'array')),
  PRIMARY KEY ("code")
);

CREATE TABLE "master_plan_certification_requests" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "collaborator_id" TEXT NOT NULL,
  "capability_code" TEXT NOT NULL,
  "target_level" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "responses" TEXT NOT NULL DEFAULT '{}',
  "reviews" TEXT NOT NULL DEFAULT '{}',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "submitted_at" TEXT,
  "decided_at" TEXT,
  "reviewed_by" TEXT,
  FOREIGN KEY ("capability_code") REFERENCES "master_plan_capability_library" ("code"),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id"),
  PRIMARY KEY ("id"),
  CHECK (((json_type(responses) = 'object') AND (length(CAST(responses AS BLOB)) <= 500000))),
  FOREIGN KEY ("reviewed_by") REFERENCES "collaborators" ("id"),
  CHECK (((json_type(reviews) = 'object') AND (length(CAST(reviews AS BLOB)) <= 200000))),
  CHECK ((status IN ('draft', 'submitted', 'changes_requested', 'approved'))),
  CHECK (((target_level >= 1) AND (target_level <= 3)))
);

CREATE TABLE "master_plan_document_revisions" (
  "document_key" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "payload" TEXT NOT NULL,
  "archived_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("document_key") REFERENCES "master_plan_documents" ("document_key"),
  PRIMARY KEY ("document_key", "revision"),
  CHECK ((revision >= 0))
);

CREATE TABLE "master_plan_documents" (
  "document_key" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "payload" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((document_key = 'universo-ramos')),
  CHECK (((json_type(payload) = 'object') AND (CAST(json_extract(payload, '$.version') AS TEXT) = '1') AND (length(CAST(payload AS BLOB)) <= 2000000))),
  PRIMARY KEY ("document_key"),
  CHECK ((revision >= 0))
);

CREATE TABLE "master_plan_journey_events" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "request_id" TEXT NOT NULL,
  "actor_collaborator_id" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("actor_collaborator_id") REFERENCES "collaborators" ("id"),
  CHECK ((event_type IN ('submitted', 'approved', 'changes_requested'))),
  CHECK ((json_type(payload) = 'object')),
  PRIMARY KEY ("id"),
  FOREIGN KEY ("request_id") REFERENCES "master_plan_certification_requests" ("id") ON DELETE CASCADE
);

CREATE TABLE "master_plan_journey_settings" (
  "settings_key" TEXT NOT NULL,
  "self_assessment_interval_days" INTEGER NOT NULL DEFAULT 15,
  "initial_self_assessment_target" INTEGER NOT NULL DEFAULT 3,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_by" TEXT,
  CHECK (((initial_self_assessment_target >= 1) AND (initial_self_assessment_target <= 12))),
  PRIMARY KEY ("settings_key"),
  CHECK (((self_assessment_interval_days >= 1) AND (self_assessment_interval_days <= 90))),
  CHECK ((settings_key = 'default')),
  FOREIGN KEY ("updated_by") REFERENCES "collaborators" ("id") ON DELETE SET NULL
);

CREATE TABLE "master_plan_library_metadata" (
  "library_key" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "source_sha256" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((library_key = 'responsabilidades-2026')),
  CHECK ((json_type(payload) = 'object')),
  PRIMARY KEY ("library_key")
);

CREATE TABLE "master_plan_manual_catalog_source" (
  "catalog_key" TEXT NOT NULL,
  "source_file" TEXT NOT NULL,
  "source_sha256" TEXT NOT NULL,
  "imported_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((catalog_key = 'responsabilidades-v9')),
  PRIMARY KEY ("catalog_key")
);

CREATE TABLE "master_plan_manual_essential_functions" (
  "sector_id" TEXT NOT NULL,
  "function_id" TEXT NOT NULL,
  "display_order" INTEGER NOT NULL,
  UNIQUE ("sector_id", "display_order"),
  CHECK ((display_order > 0)),
  FOREIGN KEY ("function_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY ("sector_id", "function_id"),
  FOREIGN KEY ("sector_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE "master_plan_manual_items" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "classification" TEXT NOT NULL DEFAULT '',
  "origin" TEXT NOT NULL DEFAULT '',
  "source" TEXT NOT NULL DEFAULT '',
  "nucleus_id" TEXT,
  "sector_id" TEXT,
  "area_id" TEXT,
  "primary_function_id" TEXT,
  "official_source_id" TEXT NOT NULL DEFAULT '',
  "nature" TEXT NOT NULL DEFAULT '',
  "content" TEXT NOT NULL DEFAULT '{}',
  "requirements" TEXT NOT NULL DEFAULT '[]',
  "levels" TEXT NOT NULL DEFAULT '[]',
  FOREIGN KEY ("area_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED,
  CHECK ((json_type(content) = 'object')),
  CHECK ((kind IN ('nucleus', 'sector', 'area', 'function', 'responsibility', 'competency', 'capability'))),
  CHECK ((json_type(levels) = 'array')),
  CHECK ((length(trim(name)) > 0)),
  FOREIGN KEY ("nucleus_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("primary_function_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED,
  CHECK ((json_type(requirements) = 'array')),
  FOREIGN KEY ("sector_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE "master_plan_manual_links" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "from_id" TEXT NOT NULL,
  "to_id" TEXT NOT NULL,
  "classification" TEXT NOT NULL DEFAULT '',
  "content" TEXT NOT NULL DEFAULT '{}',
  CHECK ((json_type(content) = 'object')),
  FOREIGN KEY ("from_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED,
  CHECK ((kind IN ('sector_competency', 'function_sector', 'function_responsibility', 'responsibility_competency'))),
  UNIQUE ("kind", "from_id", "to_id"),
  PRIMARY KEY ("id"),
  FOREIGN KEY ("to_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE "master_plan_manual_sector_aliases" (
  "normalized_alias" TEXT NOT NULL,
  "sector_id" TEXT NOT NULL,
  PRIMARY KEY ("normalized_alias"),
  FOREIGN KEY ("sector_id") REFERENCES "master_plan_manual_items" ("id") DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE "master_plan_responsibility_claims" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "collaborator_id" TEXT NOT NULL,
  "responsibility_source_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "requested_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "decided_at" TEXT,
  "decided_by" TEXT,
  "decision_note" TEXT NOT NULL DEFAULT '',
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("decided_by") REFERENCES "collaborators" ("id") ON DELETE SET NULL,
  CHECK ((length(decision_note) <= 4000)),
  PRIMARY KEY ("id"),
  FOREIGN KEY ("responsibility_source_id") REFERENCES "master_plan_responsibility_library" ("source_id") ON DELETE RESTRICT,
  CHECK ((status IN ('requested', 'approved', 'rejected', 'cancelled')))
);

CREATE TABLE "master_plan_responsibility_library" (
  "source_id" TEXT NOT NULL,
  "payload" TEXT NOT NULL,
  "source_sha256" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK (((json_type(payload) = 'object') AND (CAST(json_extract(payload, '$.sourceId') AS TEXT) = source_id))),
  PRIMARY KEY ("source_id")
);

CREATE TABLE "master_plan_self_assessments" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "collaborator_id" TEXT NOT NULL,
  "capability_code" TEXT NOT NULL,
  "answers" TEXT NOT NULL,
  "indicated_level" INTEGER,
  "comment" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK (((json_array_length(answers) = 4) AND ((json_extract(answers, '$[0]') >= 0) AND (json_extract(answers, '$[0]') <= 3)) AND ((json_extract(answers, '$[1]') >= 0) AND (json_extract(answers, '$[1]') <= 3)) AND ((json_extract(answers, '$[2]') >= 0) AND (json_extract(answers, '$[2]') <= 3)) AND ((json_extract(answers, '$[3]') >= 0) AND (json_extract(answers, '$[3]') <= 3)))),
  FOREIGN KEY ("capability_code") REFERENCES "master_plan_capability_library" ("code"),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id"),
  CHECK (((length(trim(comment)) >= 1) AND (length(trim(comment)) <= 20000))),
  PRIMARY KEY ("id")
);

CREATE TABLE "master_plan_team_certifications" (
  "collaborator_id" TEXT NOT NULL,
  "capability_code" TEXT NOT NULL,
  "certified_level" INTEGER NOT NULL,
  "certified_by" TEXT NOT NULL,
  "certified_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("capability_code") REFERENCES "master_plan_capability_library" ("code") ON DELETE CASCADE,
  FOREIGN KEY ("certified_by") REFERENCES "collaborators" ("id") ON DELETE RESTRICT,
  CHECK (((certified_level >= 1) AND (certified_level <= 3))),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("collaborator_id", "capability_code")
);

CREATE TABLE "master_plan_team_training_requests" (
  "collaborator_id" TEXT NOT NULL,
  "capability_code" TEXT NOT NULL,
  "target_level" INTEGER NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "requested_by" TEXT NOT NULL,
  "requested_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("capability_code") REFERENCES "master_plan_capability_library" ("code") ON DELETE CASCADE,
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("collaborator_id", "capability_code"),
  FOREIGN KEY ("requested_by") REFERENCES "collaborators" ("id") ON DELETE RESTRICT,
  CHECK ((status IN ('requested', 'started', 'completed', 'cancelled'))),
  CHECK (((target_level >= 1) AND (target_level <= 3)))
);

CREATE TABLE "municipalities" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  UNIQUE ("name", "state"),
  PRIMARY KEY ("id")
);

CREATE TABLE "panel_links" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "description" TEXT,
  "url" TEXT NOT NULL,
  "panel_type" TEXT NOT NULL DEFAULT 'Operacional',
  "display_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" INTEGER NOT NULL DEFAULT 1 CHECK ("is_active" IN (0, 1)),
  "icon_name" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  PRIMARY KEY ("id")
);

CREATE TABLE "pdf_client_aliases" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "alias_normalized" TEXT NOT NULL,
  "client_id" TEXT NOT NULL,
  "created_by" TEXT NOT NULL DEFAULT 'Sistema',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  UNIQUE ("alias_normalized"),
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id")
);

CREATE TABLE "pdf_detected_clients" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "pdf_import_id" TEXT NOT NULL,
  "client_name_raw" TEXT NOT NULL,
  "client_name_normalized" TEXT NOT NULL,
  "matched_client_id" TEXT,
  "match_status" TEXT NOT NULL DEFAULT 'pending',
  "match_score" REAL,
  "source_pages" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((match_status IN ('auto', 'linked', 'pending', 'unmatched'))),
  FOREIGN KEY ("matched_client_id") REFERENCES "clients" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("pdf_import_id") REFERENCES "pdf_imports" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id")
);

CREATE TABLE "pdf_imports" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "file_name" TEXT NOT NULL,
  "file_url" TEXT,
  "file_hash" TEXT,
  "file_size" INTEGER,
  "imported_by" TEXT NOT NULL DEFAULT 'Sistema',
  "status" TEXT NOT NULL DEFAULT 'uploaded',
  "report_period_year" INTEGER,
  "report_period_month" INTEGER,
  "raw_metadata" TEXT,
  "total_clients_detected" INTEGER DEFAULT 0,
  "total_clients_matched" INTEGER DEFAULT 0,
  "total_clients_pending" INTEGER DEFAULT 0,
  "total_clients_unmatched" INTEGER DEFAULT 0,
  "error_message" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  PRIMARY KEY ("id"),
  CHECK ((status IN ('uploaded', 'parsing', 'ready', 'imported', 'error')))
);

CREATE TABLE "pdf_metrics" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "pdf_import_id" TEXT NOT NULL,
  "pdf_detected_client_id" TEXT,
  "client_id" TEXT,
  "metric_key" TEXT NOT NULL,
  "metric_label" TEXT NOT NULL,
  "metric_value_number" REAL,
  "metric_value_text" TEXT,
  "metric_unit" TEXT,
  "source_pages" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE SET NULL,
  FOREIGN KEY ("pdf_detected_client_id") REFERENCES "pdf_detected_clients" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("pdf_import_id") REFERENCES "pdf_imports" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id")
);

CREATE TABLE "priorities" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "title" TEXT NOT NULL,
  "description" TEXT,
  "client_id" TEXT,
  "assigned_to" TEXT NOT NULL DEFAULT '[]',
  "due_date" TEXT,
  "status" TEXT NOT NULL DEFAULT 'aberta',
  "weight" INTEGER NOT NULL DEFAULT 3,
  "category" TEXT,
  "created_by" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "completed_at" TEXT,
  "source_task_id" TEXT,
  "universe_item_id" TEXT,
  "weight_changed_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id"),
  CHECK ((COALESCE(json_array_length(assigned_to), 0) <= 1)),
  FOREIGN KEY ("source_task_id") REFERENCES "tasks" ("id") ON DELETE SET NULL,
  CHECK ((status IN ('aberta', 'em_andamento', 'concluida', 'cancelada'))),
  FOREIGN KEY ("universe_item_id") REFERENCES "master_plan_manual_items" ("id") ON DELETE SET NULL,
  CHECK (((weight >= 1) AND (weight <= 5)))
);

CREATE TABLE "profiles" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "user_id" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "avatar_url" TEXT,
  "collaborator_id" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE SET NULL,
  PRIMARY KEY ("id"),
  FOREIGN KEY ("user_id") REFERENCES "auth_users" ("id") ON DELETE CASCADE,
  UNIQUE ("user_id")
);

CREATE TABLE "star_settlement_items" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "settlement_id" TEXT NOT NULL,
  "collaborator_id" TEXT NOT NULL,
  "balance_before" INTEGER NOT NULL,
  "stars_settled" INTEGER NOT NULL,
  "amount_brl" REAL NOT NULL DEFAULT 0,
  "settlement_transaction_id" TEXT,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE RESTRICT,
  PRIMARY KEY ("id"),
  UNIQUE ("settlement_id", "collaborator_id"),
  FOREIGN KEY ("settlement_id") REFERENCES "star_settlements" ("id") ON DELETE CASCADE,
  FOREIGN KEY ("settlement_transaction_id") REFERENCES "star_transactions" ("id") ON DELETE RESTRICT
);

CREATE TABLE "star_settlements" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "period_start" TEXT,
  "period_end" TEXT,
  "star_to_brl" REAL,
  "total_stars" INTEGER NOT NULL DEFAULT 0,
  "total_brl" REAL NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_by" TEXT NOT NULL DEFAULT 'Sistema',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK (((period_end IS NULL) OR (period_start IS NULL) OR (period_end >= period_start))),
  PRIMARY KEY ("id"),
  CHECK (((star_to_brl IS NULL) OR (star_to_brl >= (0))))
);

CREATE TABLE "star_transactions" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "collaborator_id" TEXT NOT NULL,
  "amount" INTEGER NOT NULL,
  "transaction_type" TEXT NOT NULL,
  "source_type" TEXT,
  "source_id" TEXT,
  "reason" TEXT NOT NULL,
  "created_by" TEXT NOT NULL DEFAULT 'Sistema',
  "reverses_transaction_id" TEXT,
  "settlement_id" TEXT,
  "idempotency_key" TEXT NOT NULL,
  "metadata" TEXT NOT NULL DEFAULT '{}',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((amount <> 0)),
  CHECK ((((transaction_type = 'reversal') AND (reverses_transaction_id IS NOT NULL)) OR (transaction_type <> 'reversal'))),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE RESTRICT,
  UNIQUE ("idempotency_key"),
  PRIMARY KEY ("id"),
  CHECK ((length(trim(reason)) > 0)),
  FOREIGN KEY ("reverses_transaction_id") REFERENCES "star_transactions" ("id") ON DELETE RESTRICT,
  FOREIGN KEY ("settlement_id") REFERENCES "star_settlements" ("id") ON DELETE RESTRICT,
  CHECK ((transaction_type IN ('opening_grant', 'deliverable_reward', 'challenge_reward', 'challenge_penalty', 'manual_award', 'manual_penalty', 'adjustment', 'reversal', 'settlement')))
);

CREATE TABLE "system_settings" (
  "key" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "description" TEXT,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_by" TEXT,
  PRIMARY KEY ("key")
);

CREATE TABLE "task_dependencies" (
  "task_id" TEXT NOT NULL,
  "depends_on_task_id" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("depends_on_task_id") REFERENCES "tasks" ("id") ON DELETE CASCADE,
  CHECK ((task_id <> depends_on_task_id)),
  PRIMARY KEY ("task_id", "depends_on_task_id"),
  FOREIGN KEY ("task_id") REFERENCES "tasks" ("id") ON DELETE CASCADE
);

CREATE TABLE "task_priority_policies" (
  "id" INTEGER NOT NULL DEFAULT 1 CHECK ("id" IN (0, 1)),
  "enabled" INTEGER NOT NULL DEFAULT 1 CHECK ("enabled" IN (0, 1)),
  "promotion_after_days" INTEGER NOT NULL DEFAULT 45,
  "weight_step_days" INTEGER NOT NULL DEFAULT 15,
  "maximum_weight" INTEGER NOT NULL DEFAULT 5,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_by" TEXT,
  CHECK (id),
  CHECK (((maximum_weight >= 1) AND (maximum_weight <= 5))),
  PRIMARY KEY ("id"),
  CHECK ((promotion_after_days >= 1)),
  CHECK ((weight_step_days >= 1))
);

CREATE TABLE "task_templates" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "name" TEXT NOT NULL,
  "description" TEXT,
  "default_title" TEXT NOT NULL,
  "default_description" TEXT,
  "default_priority" TEXT NOT NULL DEFAULT 'normal',
  "subtasks" TEXT NOT NULL DEFAULT '[]',
  "is_active" INTEGER NOT NULL DEFAULT 1 CHECK ("is_active" IN (0, 1)),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((default_priority IN ('baixa', 'normal', 'alta', 'urgente'))),
  UNIQUE ("name"),
  PRIMARY KEY ("id"),
  CHECK ((json_type(subtasks) = 'array'))
);

CREATE TABLE "tasks" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "client_id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "completed" INTEGER NOT NULL DEFAULT 0 CHECK ("completed" IN (0, 1)),
  "assigned_to" TEXT NOT NULL DEFAULT '[]',
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "completed_at" TEXT,
  "due_date" TEXT,
  "priority" TEXT NOT NULL DEFAULT 'normal',
  "priority_id" TEXT,
  "modality" TEXT NOT NULL DEFAULT 'levantamento',
  "description" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pendente',
  "parent_task_id" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "source_comment_id" TEXT,
  "recurrence" TEXT NOT NULL DEFAULT 'none',
  "recurrence_origin_id" TEXT,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "scheduled_for" TEXT,
  "external_url" TEXT,
  "created_by" TEXT,
  "priority_changed_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "weight" INTEGER NOT NULL DEFAULT 2,
  "weight_changed_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "recurrence_interval" INTEGER,
  "recurrence_unit" TEXT,
  "recurrence_anchor_date" TEXT,
  "recurrence_anchor_label" TEXT,
  "recurrence_first" TEXT,
  "recurrence_end_date" TEXT,
  "recurrence_max_count" INTEGER,
  "recurrence_lead_days" INTEGER NOT NULL DEFAULT 0,
  "recurrence_paused_at" TEXT,
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE CASCADE,
  CHECK ((modality IN ('levantamento', 'elaboracao', 'regularizacao', 'acompanhamento', 'execucao_operacional'))),
  CHECK (((parent_task_id IS NULL) OR (parent_task_id <> id))),
  FOREIGN KEY ("parent_task_id") REFERENCES "tasks" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("id"),
  CHECK ((priority IN ('baixa', 'normal', 'alta', 'urgente'))),
  FOREIGN KEY ("priority_id") REFERENCES "priorities" ("id") ON DELETE SET NULL,
  CHECK ((recurrence IN ('none', 'weekly', 'monthly', 'custom'))),
  CHECK ((((recurrence = 'custom') = ((recurrence_interval IS NOT NULL) AND (recurrence_unit IS NOT NULL))) AND ((recurrence_interval IS NULL) OR ((recurrence_interval >= 1) AND (recurrence_interval <= 366))) AND ((recurrence_unit IS NULL) OR (recurrence_unit IN ('days', 'months'))))),
  CHECK (((recurrence_end_date IS NULL) OR (recurrence_anchor_date IS NULL) OR (recurrence_end_date >= recurrence_anchor_date))),
  CHECK (((recurrence_first IS NULL) OR (recurrence_first IN ('anchor', 'after_interval')))),
  CHECK (((recurrence_lead_days >= 0) AND (recurrence_lead_days <= 365))),
  CHECK (((recurrence_max_count IS NULL) OR ((recurrence_max_count >= 1) AND (recurrence_max_count <= 1000)))),
  FOREIGN KEY ("recurrence_origin_id") REFERENCES "tasks" ("id") ON DELETE SET NULL,
  CHECK (((recurrence_origin_id IS NULL) OR (recurrence_origin_id <> id))),
  CHECK ((COALESCE(json_array_length(assigned_to), 0) <= 1)),
  FOREIGN KEY ("source_comment_id") REFERENCES "client_comments" ("id") ON DELETE SET NULL,
  CHECK ((status IN ('pendente', 'em_andamento', 'aguardando_cliente', 'aguardando_terceiro', 'bloqueada', 'em_validacao', 'concluida', 'cancelada'))),
  CHECK (((weight >= 1) AND (weight <= 5)))
);

CREATE TABLE "user_roles" (
  "id" TEXT NOT NULL DEFAULT (lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6)))),
  "user_id" TEXT NOT NULL,
  "role" TEXT NOT NULL CHECK ("role" IN ('admin', 'user')),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  PRIMARY KEY ("id"),
  FOREIGN KEY ("user_id") REFERENCES "auth_users" ("id") ON DELETE CASCADE,
  UNIQUE ("user_id", "role")
);

CREATE TABLE "radar_team_private_alert_admins" (
  "collaborator_id" TEXT NOT NULL,
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id"),
  PRIMARY KEY ("collaborator_id")
);

CREATE TABLE "radar_team_private_alert_client_access" (
  "client_id" TEXT NOT NULL,
  "collaborator_id" TEXT NOT NULL,
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id"),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id"),
  PRIMARY KEY ("collaborator_id", "client_id")
);

CREATE TABLE "radar_team_private_alerts" (
  "external_key" TEXT NOT NULL,
  "client_name" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "next_step" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "date_on" TEXT,
  "date_kind" TEXT,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK (((length(category) >= 1) AND (length(category) <= 65))),
  CHECK (((length(client_name) >= 1) AND (length(client_name) <= 140))),
  CHECK (((length(date_kind) >= 1) AND (length(date_kind) <= 90))),
  CHECK (((length(next_step) >= 1) AND (length(next_step) <= 500))),
  PRIMARY KEY ("external_key"),
  CHECK (((length(state) >= 1) AND (length(state) <= 70))),
  CHECK (((length(summary) >= 1) AND (length(summary) <= 1200))),
  CHECK (((length(title) >= 1) AND (length(title) <= 140)))
);

CREATE TABLE "radar_team_private_client_alert_events" (
  "id" INTEGER NOT NULL,
  "alert_id" TEXT NOT NULL,
  "operation" TEXT NOT NULL,
  "before_data" TEXT,
  "after_data" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  PRIMARY KEY ("id")
);

CREATE TABLE "radar_team_private_client_alerts" (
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
  CHECK ((alert_type IN ('notificacao', 'vistoria', 'protocolo', 'emissao'))),
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE SET NULL,
  CHECK (((length(client_name_reported) >= 1) AND (length(client_name_reported) <= 140))),
  CHECK ((length(deadline_evidence) <= 300)),
  CHECK (((length(event_kind) >= 1) AND (length(event_kind) <= 60))),
  UNIQUE ("integration_id", "event_key"),
  FOREIGN KEY ("integration_id") REFERENCES "radar_team_private_integrations" ("id"),
  CHECK (((length(next_step) >= 1) AND (length(next_step) <= 500))),
  PRIMARY KEY ("id"),
  CHECK (((length(process_ref) >= 1) AND (length(process_ref) <= 120))),
  CHECK ((review_state IN ('published', 'in_review', 'discarded'))),
  CHECK ((length(source_ref) <= 200)),
  CHECK (((length(status) >= 1) AND (length(status) <= 70))),
  CHECK (((length(summary) >= 1) AND (length(summary) <= 1200))),
  CHECK (((length(unit) >= 1) AND (length(unit) <= 140)))
);

CREATE TABLE "radar_team_private_confirmed_client_units" (
  "client_id" TEXT NOT NULL,
  "unit_normalized" TEXT NOT NULL,
  FOREIGN KEY ("client_id") REFERENCES "clients" ("id"),
  PRIMARY KEY ("client_id", "unit_normalized")
);

CREATE TABLE "radar_team_private_integrations" (
  "id" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "enabled" INTEGER NOT NULL DEFAULT 1 CHECK ("enabled" IN (0, 1)),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "last_used_at" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE "radar_team_private_pin_accounts" (
  "collaborator_id" TEXT NOT NULL,
  "enabled" INTEGER NOT NULL DEFAULT 1 CHECK ("enabled" IN (0, 1)),
  "pin_hash" TEXT,
  "enrollment_hash" TEXT,
  "enrollment_expires_at" TEXT,
  "failures" INTEGER NOT NULL DEFAULT 0,
  "blocked_until" TEXT,
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id") ON DELETE CASCADE,
  PRIMARY KEY ("collaborator_id")
);

CREATE TABLE "radar_team_private_ramon_oauth_events" (
  "id" INTEGER NOT NULL,
  "user_id" TEXT NOT NULL,
  "collaborator_id" TEXT,
  "action" TEXT NOT NULL,
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  PRIMARY KEY ("id")
);

CREATE TABLE "radar_team_private_ramon_oauth_grants" (
  "user_id" TEXT NOT NULL,
  "collaborator_id" TEXT NOT NULL,
  "enabled" INTEGER NOT NULL DEFAULT 1 CHECK ("enabled" IN (0, 1)),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  FOREIGN KEY ("collaborator_id") REFERENCES "collaborators" ("id"),
  PRIMARY KEY ("user_id")
);

CREATE TABLE "radar_team_private_sessions" (
  "token_hash" TEXT NOT NULL,
  "collaborator_id" TEXT NOT NULL,
  "expires_at" TEXT NOT NULL,
  FOREIGN KEY ("collaborator_id") REFERENCES "radar_team_private_pin_accounts" ("collaborator_id") ON DELETE CASCADE,
  PRIMARY KEY ("token_hash")
);

CREATE INDEX "idx_activity_logs_action_type" ON "activity_logs" (action_type);
CREATE INDEX "idx_activity_logs_created_at" ON "activity_logs" (created_at DESC);
CREATE INDEX "idx_activity_logs_entity_type" ON "activity_logs" (entity_type);
CREATE INDEX "idx_activity_logs_user_name" ON "activity_logs" (user_name);
CREATE INDEX "audit_client_items_audit_status_idx" ON "audit_client_items" (audit_id, status);
CREATE INDEX "audit_client_items_client_idx" ON "audit_client_items" (client_id, created_at DESC);
CREATE INDEX "audit_events_audit_created_at_idx" ON "audit_events" (audit_id, created_at DESC);
CREATE INDEX "audits_status_created_at_idx" ON "audits" (status, created_at DESC);
CREATE INDEX "challenge_completion_conditions_challenge_idx" ON "challenge_completion_conditions" (challenge_id, sort_order);
CREATE INDEX "challenge_events_challenge_created_at_idx" ON "challenge_events" (challenge_id, created_at DESC);
CREATE INDEX "challenge_evidences_challenge_idx" ON "challenge_evidences" (challenge_id, created_at DESC);
CREATE INDEX "challenge_items_challenge_idx" ON "challenge_items" (challenge_id);
CREATE INDEX "challenge_participants_collaborator_idx" ON "challenge_participants" (collaborator_id, challenge_id);
CREATE UNIQUE INDEX "challenge_value_requests_one_pending_per_person" ON "challenge_value_requests" (challenge_id, collaborator_id) WHERE status = 'pending';
CREATE INDEX "challenge_value_requests_queue_idx" ON "challenge_value_requests" (status, requested_at DESC);
CREATE INDEX "challenges_client_id_idx" ON "challenges" (client_id, created_at DESC);
CREATE UNIQUE INDEX "challenges_import_key_unique" ON "challenges" (import_key) WHERE import_key IS NOT NULL;
CREATE INDEX "challenges_internal_lookup_idx" ON "challenges" (client_id, challenge_kind, status, due_at);
CREATE INDEX "challenges_status_due_at_idx" ON "challenges" (status, due_at);
CREATE INDEX "client_comments_task_id_created_at_idx" ON "client_comments" (task_id, created_at DESC) WHERE task_id IS NOT NULL;
CREATE INDEX "idx_client_comments_client_id" ON "client_comments" (client_id);
CREATE INDEX "idx_client_comments_created_at" ON "client_comments" (created_at DESC);
CREATE INDEX "clients_active_type_order_idx" ON "clients" (client_type, is_active, display_order);
CREATE INDEX "clients_universe_category_idx" ON "clients" (client_type, universe_category, is_active, display_order);
CREATE UNIQUE INDEX "clients_universe_collaborator_card_unique" ON "clients" (universe_collaborator_id) WHERE (client_type = 'UNIVERSO_RAMOS') AND (universe_category = 'COLABORADOR') AND (universe_collaborator_id IS NOT NULL);
CREATE INDEX "clients_universe_collaborator_idx" ON "clients" (universe_collaborator_id) WHERE client_type = 'UNIVERSO_RAMOS';
CREATE INDEX "idx_clients_cond_counts" ON "clients" (cond_atendidas_count, cond_a_vencer_count, cond_vencidas_count);
CREATE INDEX "idx_clients_notif_item_atendido" ON "clients" (notif_item_atendido_count);
CREATE INDEX "idx_clients_notif_item_pendente" ON "clients" (notif_item_pendente_count);
CREATE INDEX "idx_clients_notif_item_vencido" ON "clients" (notif_item_vencido_count);
CREATE INDEX "idx_collab_comments_collaborator" ON "collaborator_comments" (collaborator_name);
CREATE INDEX "idx_collab_comments_created" ON "collaborator_comments" (created_at DESC);
CREATE UNIQUE INDEX "collaborators_user_id_unique" ON "collaborators" (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX "idx_deliverable_items_deliv" ON "deliverable_items" (deliverable_id);
CREATE INDEX "idx_deliverable_items_item" ON "deliverable_items" (item_type, item_id);
CREATE INDEX "idx_deliverable_ratings_deliverable" ON "deliverable_ratings" (deliverable_id);
CREATE INDEX "idx_deliverables_client_id" ON "deliverables" (client_id);
CREATE INDEX "idx_deliverables_completed_at" ON "deliverables" (completed_at DESC) WHERE status = 'concluido';
CREATE INDEX "master_plan_development_plans_capability" ON "master_plan_capability_development_plans" (capability_code, target_level);
CREATE UNIQUE INDEX "master_plan_certification_requests_active_level" ON "master_plan_certification_requests" (collaborator_id, capability_code, target_level) WHERE status <> 'approved';
CREATE UNIQUE INDEX "master_plan_certification_requests_approved_level" ON "master_plan_certification_requests" (collaborator_id, capability_code, target_level) WHERE status = 'approved';
CREATE INDEX "master_plan_certification_requests_person_status" ON "master_plan_certification_requests" (collaborator_id, status, created_at DESC);
CREATE INDEX "master_plan_certification_requests_queue" ON "master_plan_certification_requests" (status, submitted_at DESC);
CREATE INDEX "master_plan_journey_events_request_date" ON "master_plan_journey_events" (request_id, created_at DESC);
CREATE INDEX "master_plan_manual_items_kind" ON "master_plan_manual_items" (kind);
CREATE INDEX "master_plan_manual_items_nucleus" ON "master_plan_manual_items" (nucleus_id);
CREATE INDEX "master_plan_manual_items_sector" ON "master_plan_manual_items" (sector_id);
CREATE INDEX "master_plan_manual_links_from" ON "master_plan_manual_links" (from_id);
CREATE INDEX "master_plan_manual_links_to" ON "master_plan_manual_links" (to_id);
CREATE UNIQUE INDEX "master_plan_responsibility_claims_one_open" ON "master_plan_responsibility_claims" (collaborator_id, responsibility_source_id) WHERE status = 'requested';
CREATE INDEX "master_plan_responsibility_claims_queue" ON "master_plan_responsibility_claims" (status, requested_at DESC);
CREATE INDEX "master_plan_self_assessments_person_date" ON "master_plan_self_assessments" (collaborator_id, created_at DESC);
CREATE INDEX "idx_pdf_client_aliases_normalized" ON "pdf_client_aliases" (alias_normalized);
CREATE INDEX "idx_pdf_detected_clients_import_id" ON "pdf_detected_clients" (pdf_import_id);
CREATE INDEX "idx_pdf_detected_clients_match_status" ON "pdf_detected_clients" (match_status);
CREATE INDEX "idx_pdf_metrics_client_id" ON "pdf_metrics" (client_id);
CREATE INDEX "idx_pdf_metrics_import_id" ON "pdf_metrics" (pdf_import_id);
CREATE INDEX "idx_priorities_client" ON "priorities" (client_id);
CREATE INDEX "idx_priorities_status" ON "priorities" (status);
CREATE UNIQUE INDEX "priorities_source_task_unique" ON "priorities" (source_task_id) WHERE source_task_id IS NOT NULL;
CREATE INDEX "priorities_universe_item_id_idx" ON "priorities" (universe_item_id) WHERE universe_item_id IS NOT NULL;
CREATE INDEX "star_settlement_items_collaborator_idx" ON "star_settlement_items" (collaborator_id, settlement_id);
CREATE INDEX "star_transactions_collaborator_created_at_idx" ON "star_transactions" (collaborator_id, created_at DESC);
CREATE INDEX "star_transactions_settlement_idx" ON "star_transactions" (settlement_id);
CREATE INDEX "star_transactions_source_idx" ON "star_transactions" (source_type, source_id);
CREATE INDEX "task_dependencies_depends_on_task_id_idx" ON "task_dependencies" (depends_on_task_id);
CREATE INDEX "idx_tasks_assigned_to" ON "tasks" (assigned_to);
CREATE INDEX "idx_tasks_client_id" ON "tasks" (client_id);
CREATE INDEX "idx_tasks_completed" ON "tasks" (completed);
CREATE INDEX "idx_tasks_priority_id" ON "tasks" (priority_id);
CREATE INDEX "tasks_open_root_weight_idx" ON "tasks" (weight) WHERE (parent_task_id IS NULL) AND (NOT completed);
CREATE INDEX "tasks_parent_task_id_idx" ON "tasks" (parent_task_id);
CREATE INDEX "tasks_recurrence_origin_id_idx" ON "tasks" (recurrence_origin_id);
CREATE UNIQUE INDEX "tasks_recurring_occurrence_unique" ON "tasks" (recurrence_origin_id, due_date) WHERE (recurrence_origin_id IS NOT NULL) AND (due_date IS NOT NULL);
CREATE INDEX "tasks_scheduled_for_idx" ON "tasks" (scheduled_for) WHERE (completed = false) AND (scheduled_for IS NOT NULL);
CREATE INDEX "tasks_source_comment_id_idx" ON "tasks" (source_comment_id);
CREATE INDEX "tasks_status_idx" ON "tasks" (status);
CREATE INDEX "client_alerts_client_idx" ON "radar_team_private_client_alerts" (client_id, original_date DESC);
CREATE INDEX "client_alerts_process_idx" ON "radar_team_private_client_alerts" (integration_id, process_ref);
CREATE INDEX "ramon_oauth_grants_collaborator_idx" ON "radar_team_private_ramon_oauth_grants" (collaborator_id);
CREATE INDEX "radar_team_sessions_collaborator_idx" ON "radar_team_private_sessions" (collaborator_id);
