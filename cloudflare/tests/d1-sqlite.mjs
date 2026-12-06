// D1 em memória para os testes: a mesma API (prepare/bind/all/first/run/batch) sobre o
// SQLite embutido do Node, com as migrações reais (0001 esquema + 0002 gatilhos).
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const migrations = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');

export function sqliteD1({ triggers = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(readFileSync(path.join(migrations, '0001_schema.sql'), 'utf8'));
  if (triggers) db.exec(readFileSync(path.join(migrations, '0002_triggers.sql'), 'utf8'));
  // Migrações seguintes (índices etc.), na ordem.
  for (const file of readdirSync(migrations).filter((name) => /^\d{4}_.*\.sql$/.test(name) && name >= '0003').sort()) {
    db.exec(readFileSync(path.join(migrations, file), 'utf8'));
  }
  const plain = (row) => (row ? { ...row } : null);
  const execute = (sql, args) => {
    for (const value of args) {
      if (value === undefined || typeof value === 'boolean') throw new Error(`D1_TYPE_ERROR: Type '${typeof value}' not supported for value '${value}'`);
    }
    const statement = db.prepare(sql);
    if (/^\s*(select|with)\b/i.test(sql) || /\breturning\b/i.test(sql)) return { results: statement.all(...args).map(plain), meta: { changes: 0 } };
    const result = statement.run(...args);
    return { results: [], meta: { changes: Number(result.changes) } };
  };
  const statement = (sql, args = []) => ({
    sql,
    args,
    bind: (...values) => statement(sql, values),
    all: async () => execute(sql, args),
    first: async () => execute(sql, args).results[0] ?? null,
    run: async () => execute(sql, args),
  });
  return {
    raw: db,
    prepare: (sql) => statement(sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const out = statements.map((item) => execute(item.sql, item.args));
        db.exec('COMMIT');
        return out;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
