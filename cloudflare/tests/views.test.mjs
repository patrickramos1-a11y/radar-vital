// Equivalência das visões: os mesmos dados no Postgres (todas as migrações do Radar, PGlite)
// e no D1 (SQLite com 0001 + 0002_views.sql); cada visão precisa devolver o mesmo resultado.
// Precisa de PGLITE_MODULE (veja cloudflare/README.md); sem ele o teste é pulado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sqliteD1 } from './d1-sqlite.mjs';
import { toDb } from '../worker/core.js';

const VIEWS = ['audit_campaign_summary', 'challenge_summary', 'collaborator_star_balances', 'star_treasury_summary',
  'collaborator_performance_all_time', 'collaborator_performance_monthly'];
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = { ana: id(1), bruno: id(2), sem: id(3) };
const CLIENT = id(10);
const AUDIT = id(20);
const CH = { ativo: id(30), vencido: id(31), ganho: id(32) };

// Nomes com espaço e maiúsculas diferentes de propósito (lower(trim()) nas visões).
const ROWS = {
  collaborators: [
    { id: C.ana, name: 'Ana Souza', initials: 'AS', color: '#111111' },
    { id: C.bruno, name: 'Bruno', initials: 'BR', color: '#222222' },
    { id: C.sem, name: 'Sem Tarefas', initials: 'ST' },
  ],
  clients: [{ id: CLIENT, name: 'Cliente Teste', initials: 'CT' }, { id: id(11), name: 'Cliente 2', initials: 'C2' }, { id: id(12), name: 'Cliente 3', initials: 'C3' }],
  tasks: [
    { id: id(40), client_id: CLIENT, title: 'feita', assigned_to: ['ana souza '], completed: true, completed_at: '2026-10-15T12:00:00+00:00' },
    { id: id(44), client_id: CLIENT, title: 'feita bruno', assigned_to: ['Bruno'], completed: true, completed_at: '2026-10-20T12:00:00+00:00' },
    { id: id(41), client_id: CLIENT, title: 'atrasada', assigned_to: ['Ana Souza'], completed: false, due_date: '2026-01-10' },
    { id: id(42), client_id: CLIENT, title: 'futura', assigned_to: ['BRUNO'], completed: false, due_date: '2099-01-01' },
    { id: id(43), client_id: CLIENT, title: 'sem dono', assigned_to: [], completed: true, completed_at: '2026-11-02T08:00:00+00:00' },
  ],
  priorities: [
    { id: id(50), title: 'p1', assigned_to: ['Ana Souza'], status: 'concluida' },
    { id: id(51), title: 'p2', assigned_to: ['Bruno'], status: 'aberta' },
  ],
  deliverables: [
    { id: id(60), name: 'd1', assigned_to: ['Bruno', 'Ana Souza'], status: 'concluido', completed_at: '2026-10-21T00:00:00+00:00' },
    { id: id(61), name: 'd2', assigned_to: ['Bruno'], status: 'concluido', completed_at: '2026-11-21T00:00:00+00:00' },
  ],
  client_comments: [
    { id: id(70), client_id: CLIENT, comment_text: 'oi', author_name: ' ana souza', created_at: '2026-09-30T23:00:00+00:00' },
    { id: id(71), client_id: CLIENT, comment_text: 'oi 2', author_name: 'Bruno', created_at: '2026-11-01T00:00:00+00:00' },
  ],
  audits: [{ id: AUDIT, title: 'Auditoria' }, { id: id(21), title: 'Vazia' }],
  audit_client_items: [
    { id: id(80), audit_id: AUDIT, client_id: CLIENT, status: 'validated', assignee_id: C.ana },
    { id: id(81), audit_id: AUDIT, client_id: id(11), status: 'completed', assignee_id: C.ana },
    { id: id(82), audit_id: AUDIT, client_id: id(12), status: 'pending', assignee_id: C.bruno },
  ],
  challenges: [
    { id: CH.ativo, title: 'ativo', success_criteria: 'x', status: 'active', due_at: '2099-01-01T00:00:00+00:00' },
    { id: CH.vencido, title: 'vencido', success_criteria: 'x', status: 'active', due_at: '2026-01-01T00:00:00+00:00' },
    { id: CH.ganho, title: 'ganho', success_criteria: 'x', status: 'won', resolved_at: '2026-10-01T00:00:00+00:00' },
  ],
  challenge_participants: [
    { id: id(90), challenge_id: CH.ativo, collaborator_id: C.ana },
    { id: id(91), challenge_id: CH.vencido, collaborator_id: C.ana },
    { id: id(92), challenge_id: CH.ganho, collaborator_id: C.bruno },
  ],
  challenge_items: [{ id: id(95), challenge_id: CH.ativo, item_type: 'task', item_id: id(40) }],
  star_transactions: [
    { id: id(100), collaborator_id: C.ana, amount: 10, transaction_type: 'manual_award', reason: 'r', idempotency_key: 'k1', created_at: '2026-10-05T00:00:00+00:00' },
    { id: id(101), collaborator_id: C.ana, amount: -3, transaction_type: 'manual_penalty', reason: 'r', idempotency_key: 'k2', created_at: '2026-11-05T00:00:00+00:00' },
    { id: id(102), collaborator_id: C.bruno, amount: 5, transaction_type: 'manual_award', reason: 'r', idempotency_key: 'k3', created_at: '2026-11-06T00:00:00+00:00' },
  ],
  client_collaborator_assignments: [{ id: id(110), client_id: CLIENT, collaborator_id: C.ana }],
};

// Postgres devolve date como Date e bigint/numeric como texto; tudo vira o formato da API.
const normalize = (rows) => rows.map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key,
  value instanceof Date ? value.toISOString().slice(0, 10) : typeof value === 'bigint' ? Number(value) : value])))
  .map((row) => JSON.stringify(row)).sort();

test('visões do D1 = visões do Postgres', { skip: !process.env.PGLITE_MODULE && 'defina PGLITE_MODULE' }, async () => {
  const { openPglite, replayMigrations } = await import('../tools/postgres-replay.mjs');
  const pg = await openPglite();
  await replayMigrations(pg);
  await pg.exec("set session_replication_role = replica"); // dados entram como estão (sem gatilhos)
  await pg.exec('delete from public.clients; delete from public.collaborators'); // dados que as migrações semeiam
  const d1 = sqliteD1({ triggers: false });
  const insertTx = d1.raw.prepare('BEGIN');
  insertTx.run();
  for (const [table, rows] of Object.entries(ROWS)) {
    for (const row of rows) {
      const columns = Object.keys(row);
      await pg.query(`insert into public.${table} (${columns.join(', ')}) values (${columns.map((_, i) => `$${i + 1}`).join(', ')})`, columns.map((c) => row[c]));
      d1.raw.prepare(`insert into "${table}" (${columns.map((c) => `"${c}"`).join(', ')}) values (${columns.map(() => '?').join(', ')})`)
        .run(...columns.map((c) => toDb(table, c, row[c])));
    }
  }
  d1.raw.prepare('COMMIT').run();
  for (const view of VIEWS) {
    const expected = normalize((await pg.query(`select * from public.${view}`)).rows);
    const actual = normalize(d1.raw.prepare(`select * from "${view}"`).all().map((row) => ({ ...row })));
    assert.deepEqual(actual, expected, view);
    assert.ok(expected.length > 0, `${view} sem linhas no teste`);
  }
  await pg.close();
});
