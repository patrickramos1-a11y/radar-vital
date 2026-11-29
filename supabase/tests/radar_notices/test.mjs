import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    insert into auth.users values
      ('10000000-0000-4000-8000-000000000001'),
      ('10000000-0000-4000-8000-000000000002'),
      ('10000000-0000-4000-8000-000000000003');
  `);
  const migration = new URL("../../migrations/20261129184312_radar_private_notices.sql", import.meta.url);
  await db.exec(readFileSync(migration, "utf-8"));
  const [writer, reader, outsider] = [1, 2, 3].map((s) => "10000000-0000-4000-8000-00000000000" + s);
  await db.query("insert into radar_notice_members values ($1,true), ($2,false)", [writer, reader]);
  const role = async (name, id) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
    await db.exec(name === "anon" ? "set role anon" : "set role authenticated");
  };
  const publish = (title, date = "2026-12-01") => db.query(`
    insert into radar_notices(external_key,kind,category,priority,title,summary,due_on)
    values ('ficticio','lembrete','Operacional','alta',$1,'Exemplo',$2)
    on conflict (external_key) do update set title=excluded.title returning id
  `, [title, date]);

  await role("anon", "");
  await assert.rejects(db.query("select * from radar_notices"), { code: "42501" });
  await assert.rejects(db.query("select * from radar_notice_members"), { code: "42501" });
  await role("authenticated", writer);
  const { id } = (await publish("Primeira versão")).rows[0];
  assert.equal((await publish("Segunda versão")).rows[0].id, id);
  await assert.rejects(publish("Sem data", null), { code: "23514" });
  await assert.rejects(db.query("update radar_notices set created_at = now()"), { code: "42501" });
  assert.equal((await db.query("select title from radar_notices")).rows[0].title, "Segunda versão");

  await role("authenticated", outsider);
  assert.equal((await db.query("select * from radar_notices")).rows.length, 0);
  assert.equal((await db.query("select * from radar_notice_members")).rows.length, 0);
  await assert.rejects(publish("Invasor"), { code: "42501" });
  await assert.rejects(db.query("insert into radar_notice_members values ($1,true)", [outsider]), { code: "42501" });

  await role("authenticated", reader);
  assert.equal((await db.query("select * from radar_notices")).rows.length, 1);
  assert.equal((await db.query("select * from radar_notice_members")).rows.length, 1);
  await assert.rejects(publish("Sem autorização de publicação"), { code: "42501" });
  await assert.rejects(db.query("insert into radar_notice_reads(user_id,notice_id) values ($1,$2)", [writer, id]), { code: "42501" });
  await db.query("insert into radar_notice_reads(user_id,notice_id) values ($1,$2)", [reader, id]);
  assert.equal((await db.query("select * from radar_notice_reads")).rows.length, 1);

  await role("authenticated", writer);
  assert.equal((await db.query("select * from radar_notice_reads")).rows.length, 0);
  assert.equal((await db.query("delete from radar_notice_reads where user_id=$1", [reader])).affectedRows, 0);
  await role("authenticated", reader);
  assert.equal((await db.query("delete from radar_notice_reads where user_id=$1", [reader])).affectedRows, 1);
  console.log("OK: anonimato, allowlist, leitura individual, publicação, idempotência e validação.");
} finally {
  await db.close();
}
