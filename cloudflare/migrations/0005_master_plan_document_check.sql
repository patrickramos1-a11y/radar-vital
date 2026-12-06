-- Corrige a trava do documento do Plano Mestre já aplicada pelo 0001 no D1.
-- O ->> do Postgres devolve texto; a tradução antiga usava json_extract, que devolve número
-- para {"version":1}, e no SQLite 1 = '1' é falso: nenhum documento passava na trava.
-- O SQLite não altera CHECK: recria a tabela (mesmas colunas, dados copiados) e seus gatilhos.
-- O gerador (tools/generate-d1.mjs) já gera o 0001 certo; num banco novo isto só recria igual.
PRAGMA defer_foreign_keys = ON;
CREATE TABLE "master_plan_documents_new" (
  "document_key" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "payload" TEXT NOT NULL,
  "updated_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
  CHECK ((document_key = 'universo-ramos')),
  CHECK (((json_type(payload) = 'object') AND (CAST(json_extract(payload, '$.version') AS TEXT) = '1') AND (length(CAST(payload AS BLOB)) <= 2000000))),
  PRIMARY KEY ("document_key"),
  CHECK ((revision >= 0))
);
INSERT INTO "master_plan_documents_new" SELECT * FROM "master_plan_documents";
DROP TABLE "master_plan_documents";
ALTER TABLE "master_plan_documents_new" RENAME TO "master_plan_documents";
CREATE TRIGGER "master_plan_documents_revision_check" BEFORE UPDATE ON "master_plan_documents"
WHEN NEW."revision" IS NOT OLD."revision" + 1
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:master_plan_revision_mismatch');
END;
CREATE TRIGGER "master_plan_documents_archive" AFTER UPDATE ON "master_plan_documents"
BEGIN
  INSERT INTO "master_plan_document_revisions" ("document_key", "revision", "payload") VALUES (OLD."document_key", OLD."revision", OLD."payload");
END;
