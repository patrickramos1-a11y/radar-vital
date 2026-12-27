import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

test('D1 alert migration preserves rows and accepts client-wide autos without a process', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_schema.sql', import.meta.url), 'utf8'));
  db.exec('PRAGMA foreign_keys = ON');
  db.exec("INSERT INTO radar_team_private_integrations (id, label) VALUES ('ramon', 'Ramon')");
  const insert = (id, key, unit, process, type) => db.prepare(`
    INSERT INTO radar_team_private_client_alerts
      (id, integration_id, event_key, client_name_reported, unit, process_ref,
       alert_type, event_kind, summary, original_date, status, next_step, review_state)
    VALUES (?, 'ramon', ?, 'Cliente', ?, ?, ?, 'auto_lavrado', 'Resumo', '2026-12-01', 'aberto', 'Conferir', 'published')
  `).run(id, key, unit, process, type);
  insert('prior', 'prior-key', 'Belém', '123', 'notificacao');
  db.exec("INSERT INTO radar_team_private_client_alert_events (alert_id, operation, after_data) VALUES ('prior', 'INSERT', '{}')");

  db.exec(readFileSync(new URL('../migrations/0006_client_alert_scope_and_category.sql', import.meta.url), 'utf8'));
  assert.equal(db.prepare('SELECT unit FROM radar_team_private_client_alerts WHERE id = ?').get('prior').unit, 'Belém');
  assert.equal(db.prepare("SELECT count(*) n FROM radar_team_private_client_alert_events WHERE alert_id = 'prior'").get().n, 1);
  insert('new', 'new-key', '', '', 'auto_infracao');
  assert.equal(db.prepare('SELECT alert_type FROM radar_team_private_client_alerts WHERE id = ?').get('new').alert_type, 'auto_infracao');
  assert.throws(() => insert('duplicate', 'new-key', '', '', 'auto_infracao'));
  db.close();
});
