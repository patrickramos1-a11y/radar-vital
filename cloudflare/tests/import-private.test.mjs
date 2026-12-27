// Cópia das tabelas privadas: export-private.sql no Postgres → import-private.mjs → D1.
// As linhas têm de chegar iguais e a carga pode rodar duas vezes (atualiza, não duplica).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'node:url';
import { twins, id, skip } from './twin.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT = id(10);
const ANA = id(2);

test('tabelas privadas: exportação do Supabase e carga no D1', { skip, timeout: 180000 }, async () => {
  const t = await twins();
  await t.seed('collaborators', [{ id: ANA, name: 'Ana', initials: 'AN' }]);
  await t.seed('clients', [{ id: CLIENT, name: 'Cliente Ação', initials: 'CA', client_type: 'AC', municipios: ['Matriz'] }]);
  // As migrações semeiam administradores com ids reais (apagados acima, junto com os colaboradores).
  await t.pg.query('delete from radar_team_private.alert_admins');
  // Dados criados pelas próprias funções do Postgres (como em produção).
  await t.pg.query("insert into radar_team_private.alert_admins (collaborator_id) values ($1)", [ANA]);
  await t.pg.query("insert into radar_team_private.confirmed_client_units (client_id, unit_normalized) values ($1, 'matriz')", [CLIENT]);
  await t.pg.query('insert into radar_team_private.pin_accounts (collaborator_id, pin_hash) values ($1, $2)', [ANA, await bcrypt.hash('2580', 10)]);
  await t.pg.query('select public.ramon_upsert_alert($1::jsonb)', [JSON.stringify({
    client_id: CLIENT, client_name: 'Cliente Ação', unit: 'Matriz', alert_type: 'vistoria', event_kind: 'vistoria_agendada',
    process_ref: 'P1', summary: 'Vistoria', original_date: '2027-03-10', status: 'agendada', next_step: 'Preparar',
  })]);

  const query = readFileSync(path.join(here, '../tools/export-private.sql'), 'utf8');
  const exported = (await t.pg.query(query)).rows[0].dados;
  const dir = mkdtempSync(path.join(tmpdir(), 'radar-privado-'));
  const file = path.join(dir, 'privado.json');
  // Formato do download do SQL Editor: [{"dados": ...}].
  writeFileSync(file, JSON.stringify([{ dados: exported }]));
  const load = () => {
    execFileSync(process.execPath, [path.join(here, '../tools/import-private.mjs'), file], { encoding: 'utf8' });
    for (const sql of readFileSync(file.replace(/\.json$/, '.sql'), 'utf8').split('\n').filter(Boolean)) {
      try { t.d1.raw.exec(sql); } catch (error) { throw new Error(`${error.message}: ${sql.slice(0, 160)}`); }
    }
  };
  load();
  load();

  for (const [table, order, cols] of [
    ['radar_team_private_integrations', 'id', 'id, label, enabled'],
    ['radar_team_private_alert_admins', 'collaborator_id', 'collaborator_id'],
    ['radar_team_private_confirmed_client_units', 'client_id', 'client_id, unit_normalized'],
    ['radar_team_private_pin_accounts', 'collaborator_id', 'collaborator_id, pin_hash, failures, enabled'],
    ['radar_team_private_client_alerts', 'id', 'id, event_key, client_id, review_state, is_historical, notify, original_date, created_at'],
    ['radar_team_private_client_alert_events', 'id', 'id, alert_id, operation'],
  ]) {
    const rows = await t.sameRows(table, order, cols, table);
    assert.ok(rows.length > 0, `${table}: tem linhas`);
  }
  assert.equal(t.d1.raw.prepare('select count(*) as n from radar_team_private_sessions').get().n, 0, 'sessões ficam de fora');
  await t.close();
});
