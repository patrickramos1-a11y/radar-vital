-- Gerado por cloudflare/tools/generate-d1.mjs a partir de cloudflare/schema/triggers.template.sql — não editar à mão.
-- Gatilhos do Radar no D1 (onda 5). Os do Postgres que só existem para RPC estão no Worker
-- (worker/rpc-*.js); aqui ficam os que também valem para gravações diretas pela API (REST).
-- O SQLite não altera NEW: o ajuste é um UPDATE da própria linha depois de gravada
-- (recursive_triggers fica desligado, então o UPDATE não dispara o gatilho de novo).
-- (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') vira o carimbo de hora no formato do D1.

-- Coluna gerada do Postgres (least das quatro respostas), perdida na tradução do esquema.
CREATE TRIGGER "master_plan_self_assessments_indicated_level" AFTER INSERT ON "master_plan_self_assessments"
BEGIN
  UPDATE "master_plan_self_assessments" SET "indicated_level" = min(json_extract(NEW."answers", '$[0]'), json_extract(NEW."answers", '$[1]'),
    json_extract(NEW."answers", '$[2]'), json_extract(NEW."answers", '$[3]')) WHERE rowid = NEW.rowid;
END;
CREATE TRIGGER "master_plan_self_assessments_indicated_level_update" AFTER UPDATE OF "answers" ON "master_plan_self_assessments"
BEGIN
  UPDATE "master_plan_self_assessments" SET "indicated_level" = min(json_extract(NEW."answers", '$[0]'), json_extract(NEW."answers", '$[1]'),
    json_extract(NEW."answers", '$[2]'), json_extract(NEW."answers", '$[3]')) WHERE rowid = NEW.rowid;
END;
