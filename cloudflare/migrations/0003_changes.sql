-- Avisos de mudança (onda 4): substituem o tempo real do Supabase.
-- Cada gravação numa tabela que alguma tela acompanha soma 1 na versão dela. O app pergunta
-- as versões a cada 20 s (GET /rest/v1/_changes?tables=...) e só relê o que mudou — isso
-- custa ~1 linha lida por tabela, em vez de reler as telas inteiras (limite diário do D1).
-- Tabelas: as que src/ acompanha com supabase.channel(...); conferido em tests/realtime.test.mjs.

CREATE TABLE "_changes" ("table_name" TEXT NOT NULL PRIMARY KEY, "version" INTEGER NOT NULL DEFAULT 0);
INSERT INTO "_changes" ("table_name") VALUES ('activity_logs'), ('audit_client_items'), ('audit_client_results'), ('audit_criteria'), ('audits'), ('challenge_completion_conditions'), ('challenge_items'), ('challenge_participants'), ('challenge_value_requests'), ('challenges'), ('client_comments'), ('clients'), ('collaborator_comments'), ('collaborators'), ('deliverable_items'), ('deliverable_ratings'), ('deliverables'), ('priorities'), ('star_settlements'), ('star_transactions');
CREATE TRIGGER "_changes_activity_logs_insert" AFTER INSERT ON "activity_logs" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'activity_logs'; END;
CREATE TRIGGER "_changes_activity_logs_update" AFTER UPDATE ON "activity_logs" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'activity_logs'; END;
CREATE TRIGGER "_changes_activity_logs_delete" AFTER DELETE ON "activity_logs" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'activity_logs'; END;
CREATE TRIGGER "_changes_audit_client_items_insert" AFTER INSERT ON "audit_client_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_client_items'; END;
CREATE TRIGGER "_changes_audit_client_items_update" AFTER UPDATE ON "audit_client_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_client_items'; END;
CREATE TRIGGER "_changes_audit_client_items_delete" AFTER DELETE ON "audit_client_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_client_items'; END;
CREATE TRIGGER "_changes_audit_client_results_insert" AFTER INSERT ON "audit_client_results" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_client_results'; END;
CREATE TRIGGER "_changes_audit_client_results_update" AFTER UPDATE ON "audit_client_results" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_client_results'; END;
CREATE TRIGGER "_changes_audit_client_results_delete" AFTER DELETE ON "audit_client_results" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_client_results'; END;
CREATE TRIGGER "_changes_audit_criteria_insert" AFTER INSERT ON "audit_criteria" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_criteria'; END;
CREATE TRIGGER "_changes_audit_criteria_update" AFTER UPDATE ON "audit_criteria" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_criteria'; END;
CREATE TRIGGER "_changes_audit_criteria_delete" AFTER DELETE ON "audit_criteria" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audit_criteria'; END;
CREATE TRIGGER "_changes_audits_insert" AFTER INSERT ON "audits" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audits'; END;
CREATE TRIGGER "_changes_audits_update" AFTER UPDATE ON "audits" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audits'; END;
CREATE TRIGGER "_changes_audits_delete" AFTER DELETE ON "audits" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'audits'; END;
CREATE TRIGGER "_changes_challenge_completion_conditions_insert" AFTER INSERT ON "challenge_completion_conditions" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_completion_conditions'; END;
CREATE TRIGGER "_changes_challenge_completion_conditions_update" AFTER UPDATE ON "challenge_completion_conditions" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_completion_conditions'; END;
CREATE TRIGGER "_changes_challenge_completion_conditions_delete" AFTER DELETE ON "challenge_completion_conditions" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_completion_conditions'; END;
CREATE TRIGGER "_changes_challenge_items_insert" AFTER INSERT ON "challenge_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_items'; END;
CREATE TRIGGER "_changes_challenge_items_update" AFTER UPDATE ON "challenge_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_items'; END;
CREATE TRIGGER "_changes_challenge_items_delete" AFTER DELETE ON "challenge_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_items'; END;
CREATE TRIGGER "_changes_challenge_participants_insert" AFTER INSERT ON "challenge_participants" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_participants'; END;
CREATE TRIGGER "_changes_challenge_participants_update" AFTER UPDATE ON "challenge_participants" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_participants'; END;
CREATE TRIGGER "_changes_challenge_participants_delete" AFTER DELETE ON "challenge_participants" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_participants'; END;
CREATE TRIGGER "_changes_challenge_value_requests_insert" AFTER INSERT ON "challenge_value_requests" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_value_requests'; END;
CREATE TRIGGER "_changes_challenge_value_requests_update" AFTER UPDATE ON "challenge_value_requests" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_value_requests'; END;
CREATE TRIGGER "_changes_challenge_value_requests_delete" AFTER DELETE ON "challenge_value_requests" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenge_value_requests'; END;
CREATE TRIGGER "_changes_challenges_insert" AFTER INSERT ON "challenges" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenges'; END;
CREATE TRIGGER "_changes_challenges_update" AFTER UPDATE ON "challenges" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenges'; END;
CREATE TRIGGER "_changes_challenges_delete" AFTER DELETE ON "challenges" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'challenges'; END;
CREATE TRIGGER "_changes_client_comments_insert" AFTER INSERT ON "client_comments" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'client_comments'; END;
CREATE TRIGGER "_changes_client_comments_update" AFTER UPDATE ON "client_comments" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'client_comments'; END;
CREATE TRIGGER "_changes_client_comments_delete" AFTER DELETE ON "client_comments" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'client_comments'; END;
CREATE TRIGGER "_changes_clients_insert" AFTER INSERT ON "clients" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'clients'; END;
CREATE TRIGGER "_changes_clients_update" AFTER UPDATE ON "clients" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'clients'; END;
CREATE TRIGGER "_changes_clients_delete" AFTER DELETE ON "clients" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'clients'; END;
CREATE TRIGGER "_changes_collaborator_comments_insert" AFTER INSERT ON "collaborator_comments" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'collaborator_comments'; END;
CREATE TRIGGER "_changes_collaborator_comments_update" AFTER UPDATE ON "collaborator_comments" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'collaborator_comments'; END;
CREATE TRIGGER "_changes_collaborator_comments_delete" AFTER DELETE ON "collaborator_comments" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'collaborator_comments'; END;
CREATE TRIGGER "_changes_collaborators_insert" AFTER INSERT ON "collaborators" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'collaborators'; END;
CREATE TRIGGER "_changes_collaborators_update" AFTER UPDATE ON "collaborators" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'collaborators'; END;
CREATE TRIGGER "_changes_collaborators_delete" AFTER DELETE ON "collaborators" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'collaborators'; END;
CREATE TRIGGER "_changes_deliverable_items_insert" AFTER INSERT ON "deliverable_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverable_items'; END;
CREATE TRIGGER "_changes_deliverable_items_update" AFTER UPDATE ON "deliverable_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverable_items'; END;
CREATE TRIGGER "_changes_deliverable_items_delete" AFTER DELETE ON "deliverable_items" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverable_items'; END;
CREATE TRIGGER "_changes_deliverable_ratings_insert" AFTER INSERT ON "deliverable_ratings" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverable_ratings'; END;
CREATE TRIGGER "_changes_deliverable_ratings_update" AFTER UPDATE ON "deliverable_ratings" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverable_ratings'; END;
CREATE TRIGGER "_changes_deliverable_ratings_delete" AFTER DELETE ON "deliverable_ratings" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverable_ratings'; END;
CREATE TRIGGER "_changes_deliverables_insert" AFTER INSERT ON "deliverables" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverables'; END;
CREATE TRIGGER "_changes_deliverables_update" AFTER UPDATE ON "deliverables" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverables'; END;
CREATE TRIGGER "_changes_deliverables_delete" AFTER DELETE ON "deliverables" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'deliverables'; END;
CREATE TRIGGER "_changes_priorities_insert" AFTER INSERT ON "priorities" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'priorities'; END;
CREATE TRIGGER "_changes_priorities_update" AFTER UPDATE ON "priorities" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'priorities'; END;
CREATE TRIGGER "_changes_priorities_delete" AFTER DELETE ON "priorities" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'priorities'; END;
CREATE TRIGGER "_changes_star_settlements_insert" AFTER INSERT ON "star_settlements" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'star_settlements'; END;
CREATE TRIGGER "_changes_star_settlements_update" AFTER UPDATE ON "star_settlements" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'star_settlements'; END;
CREATE TRIGGER "_changes_star_settlements_delete" AFTER DELETE ON "star_settlements" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'star_settlements'; END;
CREATE TRIGGER "_changes_star_transactions_insert" AFTER INSERT ON "star_transactions" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'star_transactions'; END;
CREATE TRIGGER "_changes_star_transactions_update" AFTER UPDATE ON "star_transactions" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'star_transactions'; END;
CREATE TRIGGER "_changes_star_transactions_delete" AFTER DELETE ON "star_transactions" BEGIN UPDATE "_changes" SET "version" = "version" + 1 WHERE "table_name" = 'star_transactions'; END;
