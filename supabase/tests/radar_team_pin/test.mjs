import { Client } from "pg";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

// Run only on an isolated, empty Postgres database with pgcrypto available.
if (!process.env.RADAR_TEST_DATABASE_URL?.match(/^postgres(?:ql)?:\/\/[^@]+@127\.0\.0\.1:/)) {
  throw new Error("Specify an isolated localhost RADAR_TEST_DATABASE_URL.");
}
const db = new Client({ connectionString: process.env.RADAR_TEST_DATABASE_URL });
await db.connect();
const validId = "10000000-0000-4000-8000-000000000001";
const otherId = "10000000-0000-4000-8000-000000000002";
const one = async (sql, args) => (await db.query(sql, args)).rows[0]?.result;
const login = (id, pin, code = null) => one("select radar_team_pin_enter($1,$2,$3) as result", [id,pin,code]);
const read = (token) => one("select radar_team_alerts_read($1) as result", [token]);
try {
  await db.query(`create role anon; create role authenticated;
    create table public.collaborators(id uuid primary key, name text not null, is_active boolean not null);`);
  await db.query("insert into public.collaborators values ($1,'Exemplo A',true),($2,'Exemplo B',true)", [validId,otherId]);
  await db.query(readFileSync(new URL("../../migrations/20261129191420_radar_alert_pin.sql", import.meta.url), "utf8"));
  const code = await one("select radar_team_private.issue_enrollment($1) as result", [validId]);
  await db.query("insert into radar_team_private.alerts(external_key,client_name,category,title,summary,next_step,state) values ('demo','Exemplo','Taxa','Guia','Guia fictícia','Confirmar','A conferir')");
  await db.query("set role anon");
  await assert.rejects(db.query("select * from radar_team_private.pin_accounts"), { code: "42501" });
  await assert.rejects(db.query("select * from radar_team_private.alerts"), { code: "42501" });
  await assert.rejects(db.query("select radar_team_private.issue_enrollment($1)", [validId]), { code: "42501" });
  assert.deepEqual(await read(null), {ok:false});
  assert.deepEqual(await login(otherId,"652893",code), {ok:false});
  assert.deepEqual(await login(validId,"111111",code), {ok:false});
  assert.deepEqual(await login(validId,"789012",code), {ok:false});
  const setup = await login(validId,"652893",code);
  assert.match(setup.token,/^[a-f0-9]{64}$/);
  assert.deepEqual(await login(validId,"736281",code), {ok:false});
  assert.equal((await read(setup.token)).alerts[0].client_name,"Exemplo");
  await db.query("select radar_team_pin_exit($1)", [setup.token]);
  assert.deepEqual(await read(setup.token), {ok:false});
  assert.ok((await login(validId,"652893")).token);
  for (let i=0; i<5; i++) assert.deepEqual(await login(validId,"923461"), {ok:false});
  assert.deepEqual(await login(validId,"652893"), {ok:false});
  await db.query("reset role");
  await db.query("update radar_team_private.pin_accounts set blocked_until=now()-interval '1 second' where collaborator_id=$1", [validId]);
  await db.query("set role anon");
  const recovered = await login(validId,"652893");
  assert.ok(recovered.token);
  await db.query("reset role");
  await one("select radar_team_private.issue_enrollment($1) as result", [validId]);
  await db.query("set role anon");
  assert.deepEqual(await read(recovered.token), {ok:false});
  assert.deepEqual(await login(validId,"652893"), {ok:false});
  console.log("OK: extensão real, isolamento, adesão, sessão, limite de tentativas e revogação.");
} finally { await db.end(); }
