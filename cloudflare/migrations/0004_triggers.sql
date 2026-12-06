-- Gerado por cloudflare/tools/generate-d1.mjs a partir de cloudflare/schema/triggers.template.sql — não editar à mão.
-- Gatilhos do Radar no D1 (onda 5), traduzidos dos gatilhos do Postgres.
-- Regras da tradução:
--  * O SQLite não altera NEW. O que o Postgres ajustava num BEFORE vira um UPDATE da própria
--    linha no começo do gatilho AFTER (recursive_triggers fica desligado: esse UPDATE não
--    dispara o mesmo gatilho de novo). O RETURNING não vê esse ajuste; o Worker relê a linha
--    (rest.js, REREAD).
--  * Os vários gatilhos AFTER de uma tabela viram um só, na ordem alfabética do Postgres.
--  * "UPDATE OF coluna" vira "a coluna mudou".
--  * pg_trigger_depth() vira a tabela _trigger_state: quem grava em outra tabela marca o seu
--    nome enquanto grava, e o gatilho do outro lado confere a marca. Cada gatilho usa marcas
--    próprias (_i/_u): a marca de um ainda está lá quando o outro roda aninhado.
--  * WITH não é aceito dentro de gatilho: a árvore de subtarefas vem da visão _task_descendants.
--  * Erros: RAISE(ABORT, 'APP:<código>:<mensagem>') vira o erro do Postgres no Worker (core.js).
-- (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') vira o carimbo de hora no formato do D1.

CREATE TABLE IF NOT EXISTS "_trigger_state" ("name" TEXT PRIMARY KEY);

CREATE VIEW IF NOT EXISTS "_task_descendants" AS
WITH RECURSIVE tree ("root_id", "id", "completed", "status", "depth") AS (
  SELECT "parent_task_id", "id", "completed", "status", 1 FROM "tasks" WHERE "parent_task_id" IS NOT NULL
  UNION ALL
  SELECT tree."root_id", task."id", task."completed", task."status", tree."depth" + 1 FROM "tasks" AS task JOIN tree ON task."parent_task_id" = tree."id"
)
SELECT * FROM tree;

-- ---------- tarefas ----------
-- guard_open_subtasks
CREATE TRIGGER "tasks_guard_open_subtasks" BEFORE UPDATE ON "tasks"
WHEN (NEW."completed" = 1 OR NEW."status" = 'concluida') AND OLD."completed" = 0
  AND EXISTS (SELECT 1 FROM "_task_descendants" WHERE "root_id" = NEW."id" AND "completed" = 0 AND "status" <> 'cancelada')
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:Existem subtarefas abertas. Confirme a conclusão de todas.');
END;

-- sync_task_operational_status + sync_task_weight (BEFORE INSERT), sync_completed_process_deliverable
CREATE TRIGGER "tasks_after_insert" AFTER INSERT ON "tasks"
BEGIN
  UPDATE "tasks" SET
    "completed" = CASE WHEN NEW."completed" = 1 OR NEW."status" = 'concluida' THEN 1 WHEN NEW."status" = 'cancelada' THEN 0 ELSE NEW."completed" END,
    "status" = CASE WHEN NEW."completed" = 1 OR NEW."status" = 'concluida' THEN 'concluida' ELSE NEW."status" END,
    "completed_at" = CASE WHEN NEW."completed" = 1 OR NEW."status" = 'concluida' THEN coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'))
      WHEN NEW."status" = 'cancelada' THEN NULL ELSE NEW."completed_at" END,
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
    "weight" = CASE WHEN NEW."weight" = 2 AND NEW."priority" IS NOT 'normal'
      THEN (CASE NEW."priority" WHEN 'baixa' THEN 1 WHEN 'alta' THEN 3 WHEN 'urgente' THEN 4 ELSE 2 END) ELSE NEW."weight" END,
    "priority" = CASE WHEN NEW."weight" <> 2 AND NEW."priority" = 'normal'
      THEN (CASE WHEN NEW."weight" >= 4 THEN 'urgente' WHEN NEW."weight" = 3 THEN 'alta' WHEN NEW."weight" = 2 THEN 'normal' ELSE 'baixa' END) ELSE NEW."priority" END
  WHERE rowid = NEW.rowid;
  -- Entrega da tarefa principal concluída.
  UPDATE "deliverables" SET "source_task_id" = coalesce("source_task_id", NEW."id"), "status" = 'concluido',
    "completed_at" = coalesce("completed_at", (SELECT "completed_at" FROM "tasks" WHERE rowid = NEW.rowid), (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')), "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  WHERE "id" = (SELECT d."id" FROM "deliverables" AS d WHERE d."source_task_id" = NEW."id" OR (NEW."priority_id" IS NOT NULL AND d."source_priority_id" = NEW."priority_id")
      ORDER BY coalesce(d."source_task_id" = NEW."id", 0) DESC LIMIT 1)
    AND NEW."parent_task_id" IS NULL AND (SELECT "completed" FROM "tasks" WHERE rowid = NEW.rowid) = 1;
  INSERT INTO "deliverables" ("name", "description", "client_id", "assigned_to", "due_date", "status", "created_by", "created_at", "updated_at", "completed_at", "source_task_id", "source_priority_id")
  SELECT t."title", t."description", t."client_id", t."assigned_to", t."due_date", 'concluido', t."created_by", t."created_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'), coalesce(t."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')), t."id",
    (SELECT p."id" FROM "priorities" AS p WHERE p."id" = t."priority_id")
  FROM "tasks" AS t WHERE t.rowid = NEW.rowid AND t."parent_task_id" IS NULL AND t."completed" = 1
    AND NOT EXISTS (SELECT 1 FROM "deliverables" AS d WHERE d."source_task_id" = NEW."id" OR (NEW."priority_id" IS NOT NULL AND d."source_priority_id" = NEW."priority_id"));
  INSERT INTO "deliverable_items" ("deliverable_id", "item_type", "item_id")
  SELECT d."id", 'task', NEW."id" FROM "deliverables" AS d
  WHERE d."id" = (SELECT x."id" FROM "deliverables" AS x WHERE x."source_task_id" = NEW."id" OR (NEW."priority_id" IS NOT NULL AND x."source_priority_id" = NEW."priority_id")
      ORDER BY coalesce(x."source_task_id" = NEW."id", 0) DESC LIMIT 1)
    AND NEW."parent_task_id" IS NULL AND (SELECT "completed" FROM "tasks" WHERE rowid = NEW.rowid) = 1
    AND NOT EXISTS (SELECT 1 FROM "deliverable_items" AS i WHERE i."deliverable_id" = d."id" AND i."item_type" = 'task' AND i."item_id" = NEW."id");
END;

-- stamp_task_priority_changed_at + sync_task_operational_status + sync_task_weight (BEFORE UPDATE),
-- sync_completed_process_deliverable, sync_task_to_priority
CREATE TRIGGER "tasks_after_update" AFTER UPDATE ON "tasks"
BEGIN
  UPDATE "tasks" SET
    "priority_changed_at" = CASE WHEN NEW."priority" IS NOT OLD."priority" THEN (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') ELSE NEW."priority_changed_at" END,
    "completed" = CASE WHEN NEW."completed" IS NOT OLD."completed" THEN NEW."completed"
      WHEN NEW."status" IS NOT OLD."status" THEN (NEW."status" = 'concluida') ELSE NEW."completed" END,
    "status" = CASE WHEN NEW."completed" IS NOT OLD."completed"
      THEN (CASE WHEN NEW."completed" = 1 THEN 'concluida' WHEN NEW."status" = 'concluida' THEN 'pendente' ELSE NEW."status" END) ELSE NEW."status" END,
    "completed_at" = CASE WHEN NEW."completed" IS NOT OLD."completed" THEN (CASE WHEN NEW."completed" = 1 THEN coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')) END)
      WHEN NEW."status" IS NOT OLD."status" THEN (CASE WHEN NEW."status" = 'concluida' THEN coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')) END) ELSE NEW."completed_at" END,
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'),
    "priority" = CASE WHEN NEW."weight" IS NOT OLD."weight" AND NEW."priority" IS OLD."priority"
      THEN (CASE WHEN NEW."weight" >= 4 THEN 'urgente' WHEN NEW."weight" = 3 THEN 'alta' WHEN NEW."weight" = 2 THEN 'normal' ELSE 'baixa' END) ELSE NEW."priority" END,
    "weight" = CASE WHEN NEW."weight" IS OLD."weight" AND NEW."priority" IS NOT OLD."priority" AND NEW."priority_id" IS NULL
        AND NOT EXISTS (SELECT 1 FROM "priorities" WHERE "source_task_id" = NEW."id")
      THEN (CASE NEW."priority" WHEN 'baixa' THEN 1 WHEN 'alta' THEN 3 WHEN 'urgente' THEN 4 ELSE 2 END) ELSE NEW."weight" END
  WHERE rowid = NEW.rowid;
  UPDATE "tasks" SET "weight_changed_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') WHERE rowid = NEW.rowid AND "weight" IS NOT OLD."weight";
  -- Entrega: cria ao concluir, apaga ao reabrir (só tarefa principal).
  UPDATE "deliverables" SET "source_task_id" = coalesce("source_task_id", NEW."id"), "status" = 'concluido',
    "completed_at" = coalesce("completed_at", (SELECT "completed_at" FROM "tasks" WHERE rowid = NEW.rowid), (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')), "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  WHERE "id" = (SELECT d."id" FROM "deliverables" AS d WHERE d."source_task_id" = NEW."id" OR (NEW."priority_id" IS NOT NULL AND d."source_priority_id" = NEW."priority_id")
      ORDER BY coalesce(d."source_task_id" = NEW."id", 0) DESC LIMIT 1)
    AND NEW."parent_task_id" IS NULL AND OLD."completed" = 0 AND (SELECT "completed" FROM "tasks" WHERE rowid = NEW.rowid) = 1;
  INSERT INTO "deliverables" ("name", "description", "client_id", "assigned_to", "due_date", "status", "created_by", "created_at", "updated_at", "completed_at", "source_task_id", "source_priority_id")
  SELECT t."title", t."description", t."client_id", t."assigned_to", t."due_date", 'concluido', t."created_by", t."created_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'), coalesce(t."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')), t."id",
    (SELECT p."id" FROM "priorities" AS p WHERE p."id" = t."priority_id")
  FROM "tasks" AS t WHERE t.rowid = NEW.rowid AND t."parent_task_id" IS NULL AND OLD."completed" = 0 AND t."completed" = 1
    AND NOT EXISTS (SELECT 1 FROM "deliverables" AS d WHERE d."source_task_id" = NEW."id" OR (NEW."priority_id" IS NOT NULL AND d."source_priority_id" = NEW."priority_id"));
  INSERT INTO "deliverable_items" ("deliverable_id", "item_type", "item_id")
  SELECT d."id", 'task', NEW."id" FROM "deliverables" AS d
  WHERE d."id" = (SELECT x."id" FROM "deliverables" AS x WHERE x."source_task_id" = NEW."id" OR (NEW."priority_id" IS NOT NULL AND x."source_priority_id" = NEW."priority_id")
      ORDER BY coalesce(x."source_task_id" = NEW."id", 0) DESC LIMIT 1)
    AND NEW."parent_task_id" IS NULL AND OLD."completed" = 0 AND (SELECT "completed" FROM "tasks" WHERE rowid = NEW.rowid) = 1
    AND NOT EXISTS (SELECT 1 FROM "deliverable_items" AS i WHERE i."deliverable_id" = d."id" AND i."item_type" = 'task' AND i."item_id" = NEW."id");
  DELETE FROM "deliverables" WHERE "source_task_id" = NEW."id" AND NEW."parent_task_id" IS NULL AND OLD."completed" = 1
    AND (SELECT "completed" FROM "tasks" WHERE rowid = NEW.rowid) = 0;
  -- sync_task_to_priority (não roda quando a própria prioridade mandou mudar a tarefa).
  INSERT INTO "_trigger_state" ("name") SELECT 't2p'
  WHERE NEW."priority_id" IS NOT NULL AND NEW."parent_task_id" IS NULL
    AND NOT EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" IN ('p2t', 'p2w', 'p2w_i'))
    AND (NEW."priority_id" IS NOT OLD."priority_id" OR NEW."title" IS NOT OLD."title" OR NEW."description" IS NOT OLD."description"
      OR NEW."client_id" IS NOT OLD."client_id" OR NEW."assigned_to" IS NOT OLD."assigned_to" OR NEW."due_date" IS NOT OLD."due_date"
      OR NEW."status" IS NOT OLD."status" OR NEW."completed" IS NOT OLD."completed" OR NEW."completed_at" IS NOT OLD."completed_at");
  UPDATE "priorities" SET "source_task_id" = coalesce("source_task_id", t."id"), "title" = t."title", "description" = t."description",
    "client_id" = t."client_id", "assigned_to" = t."assigned_to", "due_date" = t."due_date",
    "status" = CASE WHEN t."completed" = 1 THEN 'concluida' WHEN t."status" = 'cancelada' THEN 'cancelada' WHEN t."status" = 'pendente' THEN 'aberta' ELSE 'em_andamento' END,
    "completed_at" = CASE WHEN t."completed" = 1 THEN t."completed_at" END, "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  FROM "tasks" AS t
  WHERE t.rowid = NEW.rowid AND "priorities"."id" = t."priority_id" AND EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 't2p');
  DELETE FROM "_trigger_state" WHERE "name" = 't2p';
END;

-- remove_priority_with_task
CREATE TRIGGER "tasks_after_delete" AFTER DELETE ON "tasks"
WHEN OLD."parent_task_id" IS NULL AND OLD."priority_id" IS NOT NULL
BEGIN
  DELETE FROM "priorities" WHERE "id" = OLD."priority_id";
END;

-- validate_task_dependency_clients
CREATE TRIGGER "task_dependencies_same_client" BEFORE INSERT ON "task_dependencies"
WHEN (SELECT "client_id" FROM "tasks" WHERE "id" = NEW."task_id") IS NOT (SELECT "client_id" FROM "tasks" WHERE "id" = NEW."depends_on_task_id")
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:Task dependencies must belong to the same client');
END;
CREATE TRIGGER "task_dependencies_same_client_update" BEFORE UPDATE ON "task_dependencies"
WHEN (SELECT "client_id" FROM "tasks" WHERE "id" = NEW."task_id") IS NOT (SELECT "client_id" FROM "tasks" WHERE "id" = NEW."depends_on_task_id")
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:Task dependencies must belong to the same client');
END;

-- ---------- prioridades ----------
-- ensure_priority_task, sync_client_priority_star, sync_completed_priority_deliverable, sync_priority_weight_to_process
CREATE TRIGGER "priorities_after_insert" AFTER INSERT ON "priorities"
BEGIN
  INSERT INTO "_trigger_state" ("name") SELECT 'ensure_i'
  WHERE NEW."client_id" IS NOT NULL AND NEW."source_task_id" IS NULL AND NEW."category" IS NOT 'auto_task_aging'
    AND NOT EXISTS (SELECT 1 FROM "tasks" WHERE "priority_id" = NEW."id");
  INSERT INTO "tasks" ("client_id", "title", "description", "assigned_to", "due_date", "status", "completed", "completed_at", "created_at", "priority_id", "priority")
  SELECT NEW."client_id", NEW."title", NEW."description", NEW."assigned_to", NEW."due_date",
    CASE NEW."status" WHEN 'concluida' THEN 'concluida' WHEN 'em_andamento' THEN 'em_andamento' WHEN 'cancelada' THEN 'cancelada' ELSE 'pendente' END,
    NEW."status" = 'concluida', NEW."completed_at", NEW."created_at", NEW."id", 'alta'
  WHERE EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'ensure_i');
  UPDATE "priorities" SET "source_task_id" = (SELECT "id" FROM "tasks" WHERE "priority_id" = NEW."id" ORDER BY rowid DESC LIMIT 1)
  WHERE "id" = NEW."id" AND EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'ensure_i');
  DELETE FROM "_trigger_state" WHERE "name" = 'ensure_i';
  UPDATE "clients" SET "is_priority" = EXISTS (SELECT 1 FROM "priorities" AS p WHERE p."client_id" = NEW."client_id" AND p."status" IN ('aberta', 'em_andamento')),
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') WHERE "id" = NEW."client_id";
  INSERT INTO "deliverables" ("name", "description", "client_id", "assigned_to", "due_date", "status", "created_by", "created_at", "updated_at", "completed_at", "source_priority_id")
  SELECT NEW."title", NEW."description", NEW."client_id", NEW."assigned_to", NEW."due_date", 'concluido', NEW."created_by", NEW."created_at", NEW."updated_at",
    coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')), NEW."id"
  WHERE NEW."status" = 'concluida' AND julianday(coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'))) >= julianday('2026-10-21T03:00:00Z')
  ON CONFLICT ("source_priority_id") DO UPDATE SET "name" = excluded."name", "description" = excluded."description", "client_id" = excluded."client_id",
    "assigned_to" = excluded."assigned_to", "due_date" = excluded."due_date", "status" = 'concluido', "updated_at" = excluded."updated_at", "completed_at" = excluded."completed_at";
  INSERT INTO "deliverable_items" ("deliverable_id", "item_type", "item_id")
  SELECT d."id", 'priority', NEW."id" FROM "deliverables" AS d
  WHERE d."source_priority_id" = NEW."id" AND NEW."status" = 'concluida' AND julianday(coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'))) >= julianday('2026-10-21T03:00:00Z')
    AND NOT EXISTS (SELECT 1 FROM "deliverable_items" AS i WHERE i."deliverable_id" = d."id" AND i."item_type" = 'priority' AND i."item_id" = NEW."id");
  INSERT INTO "_trigger_state" ("name") VALUES ('p2w_i');
  UPDATE "tasks" SET "weight" = max(1, min(5, NEW."weight"))
  WHERE ("id" = NEW."source_task_id" OR (NEW."source_task_id" IS NULL AND "priority_id" = NEW."id" AND "parent_task_id" IS NULL))
    AND "weight" IS NOT max(1, min(5, NEW."weight"));
  DELETE FROM "_trigger_state" WHERE "name" = 'p2w_i';
END;

-- stamp_priority_weight_changed_at (BEFORE UPDATE), ensure_priority_task, sync_client_priority_star,
-- sync_completed_priority_deliverable, sync_priority_to_task, sync_priority_weight_to_process
CREATE TRIGGER "priorities_after_update" AFTER UPDATE ON "priorities"
BEGIN
  UPDATE "priorities" SET "weight_changed_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') WHERE rowid = NEW.rowid AND NEW."weight" IS NOT OLD."weight";
  INSERT INTO "_trigger_state" ("name") SELECT 'ensure_u'
  WHERE NEW."client_id" IS NOT OLD."client_id" AND NEW."client_id" IS NOT NULL AND NEW."source_task_id" IS NULL AND NEW."category" IS NOT 'auto_task_aging'
    AND NOT EXISTS (SELECT 1 FROM "tasks" WHERE "priority_id" = NEW."id");
  INSERT INTO "tasks" ("client_id", "title", "description", "assigned_to", "due_date", "status", "completed", "completed_at", "created_at", "priority_id", "priority")
  SELECT NEW."client_id", NEW."title", NEW."description", NEW."assigned_to", NEW."due_date",
    CASE NEW."status" WHEN 'concluida' THEN 'concluida' WHEN 'em_andamento' THEN 'em_andamento' WHEN 'cancelada' THEN 'cancelada' ELSE 'pendente' END,
    NEW."status" = 'concluida', NEW."completed_at", NEW."created_at", NEW."id", 'alta'
  WHERE EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'ensure_u');
  UPDATE "priorities" SET "source_task_id" = (SELECT "id" FROM "tasks" WHERE "priority_id" = NEW."id" ORDER BY rowid DESC LIMIT 1)
  WHERE "id" = NEW."id" AND EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'ensure_u');
  DELETE FROM "_trigger_state" WHERE "name" = 'ensure_u';
  UPDATE "clients" SET "is_priority" = EXISTS (SELECT 1 FROM "priorities" AS p WHERE p."client_id" = "clients"."id" AND p."status" IN ('aberta', 'em_andamento')),
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  WHERE "id" IN (NEW."client_id", OLD."client_id") AND (NEW."client_id" IS NOT OLD."client_id" OR NEW."status" IS NOT OLD."status");
  INSERT INTO "deliverables" ("name", "description", "client_id", "assigned_to", "due_date", "status", "created_by", "created_at", "updated_at", "completed_at", "source_priority_id")
  SELECT NEW."title", NEW."description", NEW."client_id", NEW."assigned_to", NEW."due_date", 'concluido', NEW."created_by", NEW."created_at", NEW."updated_at",
    coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')), NEW."id"
  WHERE NEW."status" = 'concluida' AND OLD."status" IS NOT 'concluida' AND julianday(coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'))) >= julianday('2026-10-21T03:00:00Z')
  ON CONFLICT ("source_priority_id") DO UPDATE SET "name" = excluded."name", "description" = excluded."description", "client_id" = excluded."client_id",
    "assigned_to" = excluded."assigned_to", "due_date" = excluded."due_date", "status" = 'concluido', "updated_at" = excluded."updated_at", "completed_at" = excluded."completed_at";
  INSERT INTO "deliverable_items" ("deliverable_id", "item_type", "item_id")
  SELECT d."id", 'priority', NEW."id" FROM "deliverables" AS d
  WHERE d."source_priority_id" = NEW."id" AND NEW."status" = 'concluida' AND OLD."status" IS NOT 'concluida'
    AND julianday(coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'))) >= julianday('2026-10-21T03:00:00Z')
    AND NOT EXISTS (SELECT 1 FROM "deliverable_items" AS i WHERE i."deliverable_id" = d."id" AND i."item_type" = 'priority' AND i."item_id" = NEW."id");
  DELETE FROM "deliverables" WHERE "source_priority_id" = NEW."id" AND OLD."status" = 'concluida' AND NEW."status" IS NOT 'concluida';
  -- sync_priority_to_task (não roda quando a própria tarefa mandou mudar a prioridade).
  INSERT INTO "_trigger_state" ("name") SELECT 'p2t'
  WHERE NEW."source_task_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 't2p')
    AND (NEW."title" IS NOT OLD."title" OR NEW."description" IS NOT OLD."description" OR NEW."client_id" IS NOT OLD."client_id"
      OR NEW."assigned_to" IS NOT OLD."assigned_to" OR NEW."due_date" IS NOT OLD."due_date" OR NEW."status" IS NOT OLD."status"
      OR NEW."completed_at" IS NOT OLD."completed_at");
  UPDATE "tasks" SET "title" = NEW."title", "description" = NEW."description", "client_id" = NEW."client_id", "assigned_to" = NEW."assigned_to",
    "due_date" = NEW."due_date", "completed" = NEW."status" = 'concluida',
    "completed_at" = CASE WHEN NEW."status" = 'concluida' THEN coalesce(NEW."completed_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')) END,
    "status" = CASE NEW."status" WHEN 'concluida' THEN 'concluida' WHEN 'cancelada' THEN 'cancelada' WHEN 'em_andamento' THEN 'em_andamento' ELSE 'pendente' END
  WHERE "id" = NEW."source_task_id" AND EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'p2t');
  DELETE FROM "_trigger_state" WHERE "name" = 'p2t';
  -- sync_priority_weight_to_process: "UPDATE OF source_task_id" vale sempre que veio da tarefa (t2p),
  -- e aí o gatilho da tarefa já está rodando: o ajuste de urgência vai junto.
  INSERT INTO "_trigger_state" ("name") SELECT 'p2w'
  WHERE NEW."weight" IS NOT OLD."weight" OR NEW."source_task_id" IS NOT OLD."source_task_id" OR EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 't2p');
  UPDATE "tasks" SET "weight" = max(1, min(5, NEW."weight"))
  WHERE ("id" = NEW."source_task_id" OR (NEW."source_task_id" IS NULL AND "priority_id" = NEW."id" AND "parent_task_id" IS NULL))
    AND "weight" IS NOT max(1, min(5, NEW."weight"))
    AND EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'p2w') AND NOT EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 't2p');
  UPDATE "tasks" SET "weight" = max(1, min(5, NEW."weight")),
    "priority" = CASE WHEN max(1, min(5, NEW."weight")) >= 4 THEN 'urgente' WHEN max(1, min(5, NEW."weight")) = 3 THEN 'alta'
      WHEN max(1, min(5, NEW."weight")) = 2 THEN 'normal' ELSE 'baixa' END,
    "weight_changed_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00'), "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  WHERE ("id" = NEW."source_task_id" OR (NEW."source_task_id" IS NULL AND "priority_id" = NEW."id" AND "parent_task_id" IS NULL))
    AND "weight" IS NOT max(1, min(5, NEW."weight"))
    AND EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'p2w') AND EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 't2p');
  DELETE FROM "_trigger_state" WHERE "name" = 'p2w';
END;

-- sync_client_priority_star
CREATE TRIGGER "priorities_after_delete" AFTER DELETE ON "priorities"
BEGIN
  UPDATE "clients" SET "is_priority" = EXISTS (SELECT 1 FROM "priorities" AS p WHERE p."client_id" = OLD."client_id" AND p."status" IN ('aberta', 'em_andamento')),
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') WHERE "id" = OLD."client_id";
END;

-- ---------- entregas ----------
-- ensure_completed_deliverable_date fica no Worker (rest.js): o CHECK do D1 roda antes de um gatilho AFTER.

-- ---------- comentários dos clientes ----------
-- update_client_comment_count + update_pending_ciencia_trigger (recalculate_pending_ciencia)
CREATE TRIGGER "client_comments_after_insert" AFTER INSERT ON "client_comments"
BEGIN
  UPDATE "clients" SET "comment_count" = "comment_count" + 1, "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') WHERE "id" = NEW."client_id";
  UPDATE "clients" SET "pending_ciencia_count" = (SELECT count(*) FROM "client_comments" AS c WHERE c."client_id" = "clients"."id" AND c."comment_type" = 'ciencia'
      AND c."is_closed" = 0 AND EXISTS (SELECT 1 FROM json_each(c."required_readers") AS r WHERE json_type(c."read_timestamps", '$.' || json_quote(r."value")) IS NULL)),
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  WHERE "id" = NEW."client_id" AND NEW."comment_type" = 'ciencia';
END;
CREATE TRIGGER "client_comments_after_update" AFTER UPDATE ON "client_comments"
WHEN NEW."comment_type" = 'ciencia' OR OLD."comment_type" = 'ciencia'
BEGIN
  UPDATE "clients" SET "pending_ciencia_count" = (SELECT count(*) FROM "client_comments" AS c WHERE c."client_id" = "clients"."id" AND c."comment_type" = 'ciencia'
      AND c."is_closed" = 0 AND EXISTS (SELECT 1 FROM json_each(c."required_readers") AS r WHERE json_type(c."read_timestamps", '$.' || json_quote(r."value")) IS NULL)),
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  WHERE "id" = NEW."client_id" OR ("id" = OLD."client_id" AND OLD."client_id" IS NOT NEW."client_id" AND OLD."comment_type" = 'ciencia');
END;
CREATE TRIGGER "client_comments_after_delete" AFTER DELETE ON "client_comments"
BEGIN
  UPDATE "clients" SET "comment_count" = "comment_count" - 1, "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00') WHERE "id" = OLD."client_id";
  UPDATE "clients" SET "pending_ciencia_count" = (SELECT count(*) FROM "client_comments" AS c WHERE c."client_id" = "clients"."id" AND c."comment_type" = 'ciencia'
      AND c."is_closed" = 0 AND EXISTS (SELECT 1 FROM json_each(c."required_readers") AS r WHERE json_type(c."read_timestamps", '$.' || json_quote(r."value")) IS NULL)),
    "updated_at" = (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')
  WHERE "id" = OLD."client_id" AND OLD."comment_type" = 'ciencia';
END;

-- ---------- outros ----------
-- cleanup_activity_logs_on_insert: registros com mais de 60 dias saem a cada novo registro.
CREATE TRIGGER "activity_logs_cleanup" AFTER INSERT ON "activity_logs"
BEGIN
  DELETE FROM "activity_logs" WHERE "created_at" < strftime('%Y-%m-%dT%H:%M:%f', 'now', '-60 days') || '+00:00';
END;

-- set_initial_challenge_reward_status (o Worker já aplica nas funções; aqui vale para a API).
CREATE TRIGGER "challenges_initial_reward_status" AFTER INSERT ON "challenges"
WHEN NEW."reward_status" = 'unpriced' AND (coalesce(NEW."reward_stars", 0) > 0 OR coalesce(NEW."reward_superstars", 0) > 0 OR coalesce(NEW."penalty_stars", 0) > 0)
BEGIN
  UPDATE "challenges" SET "reward_status" = 'configured', "reward_configured_at" = coalesce(NEW."reward_configured_at", (strftime('%Y-%m-%dT%H:%M:%f', 'now') || '+00:00')) WHERE rowid = NEW.rowid;
END;

-- archive_master_plan_document (o updated_at vem do "touch" do Worker).
CREATE TRIGGER "master_plan_documents_revision_check" BEFORE UPDATE ON "master_plan_documents"
WHEN NEW."revision" IS NOT OLD."revision" + 1
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:master_plan_revision_mismatch');
END;
CREATE TRIGGER "master_plan_documents_archive" AFTER UPDATE ON "master_plan_documents"
BEGIN
  INSERT INTO "master_plan_document_revisions" ("document_key", "revision", "payload") VALUES (OLD."document_key", OLD."revision", OLD."payload");
END;

-- master_plan_guard_identity_links: pela API (anon) ninguém liga ou troca login. As funções do
-- Worker que rodavam como dono (SECURITY DEFINER) marcam 'definer' e passam.
CREATE TRIGGER "collaborators_identity_insert" BEFORE INSERT ON "collaborators"
WHEN NEW."user_id" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'definer')
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:identity_link_requires_verified_bootstrap');
END;
CREATE TRIGGER "collaborators_identity_update" BEFORE UPDATE ON "collaborators"
WHEN NOT EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'definer')
  AND (NEW."user_id" IS NOT OLD."user_id" OR (OLD."user_id" IS NOT NULL AND (NEW."email" IS NOT OLD."email" OR NEW."is_active" IS NOT OLD."is_active")))
BEGIN
  SELECT RAISE(ABORT, CASE WHEN NEW."user_id" IS NOT OLD."user_id" THEN 'APP:P0001:identity_link_requires_verified_bootstrap'
    ELSE 'APP:P0001:linked_identity_requires_administration' END);
END;
CREATE TRIGGER "profiles_identity_insert" BEFORE INSERT ON "profiles"
WHEN NOT EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'definer')
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:identity_link_requires_verified_bootstrap');
END;
CREATE TRIGGER "profiles_identity_update" BEFORE UPDATE ON "profiles"
WHEN NOT EXISTS (SELECT 1 FROM "_trigger_state" WHERE "name" = 'definer')
  AND (NEW."user_id" IS NOT OLD."user_id" OR NEW."collaborator_id" IS NOT OLD."collaborator_id")
BEGIN
  SELECT RAISE(ABORT, 'APP:P0001:identity_link_requires_verified_bootstrap');
END;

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
