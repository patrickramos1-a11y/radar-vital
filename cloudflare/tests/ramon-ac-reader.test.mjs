import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { createRamonAcReader } from '../worker/ramon-ac-reader.js';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const migration = name => readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8');
const fixture = ({ migratePrincipal = true } = {}) => {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys=ON');
  sql.exec(migration('0001_schema.sql'));
  sql.exec(migration('0006_ramon_executor_grants.sql'));
  const clients = [[1,'AC',1],[2,'AC',1],[3,'AV',1],[4,'AC',0],[5,'AC',1]];
  for (const [n,type,active] of clients) {
    sql.prepare('INSERT INTO clients(id,name,initials,client_type,is_active) VALUES (?,?,?,?,?)')
      .run(id(n),'Cliente Teste '+n,'CT',type,active);
    if(n!==5) sql.prepare('INSERT INTO radar_team_private_confirmed_client_units VALUES (?,?)').run(id(n),'unidade piloto');
  }
  for (const [n,role,disabled] of [[10,'colaborador',0],[11,'administrador',0],[12,'colaborador',1],[13,'colaborador',0],[14,'colaborador',0]]) {
    sql.prepare('INSERT INTO collaborators(id,name,initials,role,is_central_only) VALUES (?,?,?,?,?)')
      .run(id(n),'Colab Teste '+n,'CT',role,disabled);
    for (const c of [1,3,4,5]) sql.prepare('INSERT INTO client_collaborator_assignments(client_id,collaborator_id) VALUES (?,?)').run(id(c),id(n));
  }
  sql.prepare('INSERT INTO client_collaborator_assignments(client_id,collaborator_id) VALUES (?,?)').run(id(2),id(14));
  const g=sql.prepare('INSERT INTO radar_team_private_ramon_executor_grants(issuer,subject,executor,collaborator_id,enabled) VALUES (?,?,?,?,?)');
  const issuer='https://issuer.example.invalid';
  g.run(issuer,'subject-gestao','gestao',id(10),1);
  g.run(issuer,'subject-rotina','agendado',id(13),1);
  const db = { prepare: statement => ({ bind: (...args) => ({
    all: async () => ({ results: sql.prepare(statement).all(...args).map(x=>({...x})) }),
  }) }) };
  const claim={ issuer, audience:'urn:radar-test', subject:'subject-gestao',
    expiresAt:Date.now()/1000+360, executor:'gestao',scopes:['mcp:read'] };
  const read=opts=>createRamonAcReader({db,issuer,audience:claim.audience,
    validateBearer:async t=>t==='valido'?{...claim,...opts}:null});
  const migrate = () => sql.exec(migration('0007_ramon_principal_grant.sql'));
  const grantPrincipal = () => g.run(issuer,'subject-principal','principal',id(14),1);
  if (migratePrincipal) { migrate(); grantPrincipal(); }
  return {read,sql,migrate,grantPrincipal};
};
const header='Bearer valido';
const authorized=[{clientId:id(1),clientName:'Cliente Teste 1',unit:'unidade piloto'}];
test('consulta com mcp:read, sem mcp:write, e relê D1 por ID em nova chamada', async()=>{
  const {read}=fixture();
  assert.deepEqual(await read()(header,{clientId:id(1)}),authorized);
  assert.deepEqual(await read()(header,{clientId:id(1)}),authorized);
});
test('o executor agendado usa concessão própria', async()=>{
  const {read}=fixture();
  assert.deepEqual(await read({executor:'agendado',subject:'subject-rotina'})(header,{clientId:id(1)}),authorized);
  assert.deepEqual(await read({executor:'agendado'})(header,{clientId:id(1)}),[]);
});
test('não enumera clientes alheios, desativados, AV ou sem unidade confirmada', async()=>{
  const {read}=fixture();
  for(const n of [2,3,4,5,999]) assert.deepEqual(await read()(header,{clientId:id(n)}),[]);
});
test('revogar ou desativar bloqueia o token anterior e a nova leitura', async()=>{
  const {read,sql}=fixture(); const lookup=read();
  assert.deepEqual(await lookup(header,{clientId:id(1)}),authorized);
  sql.exec("UPDATE radar_team_private_ramon_executor_grants SET enabled=0,revoked_at='2026-12-06T18:00:00Z' WHERE executor='gestao'");
  assert.deepEqual(await lookup(header,{clientId:id(1)}),[]);
  sql.prepare('UPDATE collaborators SET is_active=0 WHERE id=?').run(id(13));
  assert.deepEqual(await read({executor:'agendado',subject:'subject-rotina'})(header,{clientId:id(1)}),[]);
});
test('papel administrador ou perfil só Central não amplia acesso', async()=>{
  const {read,sql}=fixture();
  for(const n of [11,12]){
    sql.prepare("UPDATE radar_team_private_ramon_executor_grants SET collaborator_id=? WHERE executor='gestao'").run(id(n));
    assert.deepEqual(await read()(header,{clientId:id(1)}),[]);
  }
});
test('token ausente, invalidado, expirado, público e audiência divergente recusados', async()=>{
  const {read}=fixture();
  for(const [auth,opts] of [[null,{}],['Bearer chave-publica',{}],[header,{expiresAt:0}],[header,{audience:'outra'}],[header,{issuer:'https://outro.invalid'}]]) {
    await assert.rejects(read(opts)(auth,{clientId:id(1)}),{status:401});
  }
  await assert.rejects(read({scopes:['mcp:write']})(header,{clientId:id(1)}),{status:403});
  await assert.rejects(read()(header,{clientId:id(1),audience:'public'}),{status:400});
  await assert.rejects(read()(header,{clientId:'não é UUID'}),{status:400});
});
test('concessão nasce apagada e não volta a valer após revogação', async()=>{
  const {sql}=fixture();
  sql.exec("UPDATE radar_team_private_ramon_executor_grants SET enabled=0,revoked_at='2026-12-06T18:00:00Z' WHERE executor='gestao'");
  assert.throws(()=>sql.exec("UPDATE radar_team_private_ramon_executor_grants SET enabled=1 WHERE executor='gestao'"));
  sql.prepare("INSERT INTO radar_team_private_ramon_executor_grants(issuer,subject,executor,collaborator_id) VALUES (?,?,?,?)").run('issuer','pending','gestao',id(10));
  assert.equal(sql.prepare("SELECT enabled FROM radar_team_private_ramon_executor_grants WHERE subject='pending'").get().enabled,0);
});

test('as duas contas e o agendado usam três concessões distintas', async()=>{
  const {read}=fixture();
  const principal=read({executor:'principal',subject:'subject-principal'});
  const gestao=read(), agendado=read({executor:'agendado',subject:'subject-rotina'});
  assert.deepEqual(await principal(header,{clientId:id(1)}),authorized);
  assert.deepEqual(await principal(header,{clientId:id(2)}),[{clientId:id(2),clientName:'Cliente Teste 2',unit:'unidade piloto'}]);
  assert.deepEqual(await gestao(header,{clientId:id(2)}),[]);
  assert.deepEqual(await agendado(header,{clientId:id(2)}),[]);
  assert.deepEqual(await read({executor:'principal'})(header,{clientId:id(1)}),[]);
  await assert.rejects(read({executor:'inventado'})(header,{clientId:id(1)}),{status:401});
  await assert.rejects(gestao(header,{clientId:id(1),executor:'principal'}),{status:400});
});
test('a revogação de uma conta não derruba as outras duas', async()=>{
  const {read,sql}=fixture();
  const subjects={gestao:'subject-gestao',principal:'subject-principal',agendado:'subject-rotina'};
  const checks=Object.fromEntries(Object.entries(subjects).map(([executor,subject])=>[executor,read({executor,subject})]));
  const request={clientId:id(1)};
  for (const lookup of Object.values(checks)) assert.deepEqual(await lookup(header,request),authorized);
  sql.prepare('UPDATE radar_team_private_ramon_executor_grants SET enabled=0, revoked_at=? WHERE executor=?')
    .run('2026-12-06T22:00:00Z','principal');
  assert.deepEqual(await checks.principal(header,request),[]);
  assert.deepEqual(await checks.gestao(header,request),authorized);
  assert.deepEqual(await checks.agendado(header,request),authorized);
});
test('migração conserva concessões, revogações e unicidade de cada executor', ()=>{
  const {sql,migrate,grantPrincipal}=fixture({migratePrincipal:false});
  sql.prepare('UPDATE radar_team_private_ramon_executor_grants SET enabled=0, revoked_at=? WHERE executor=?')
    .run('2026-12-06T22:00:00Z','gestao');
  const list=()=>sql.prepare('SELECT * FROM radar_team_private_ramon_executor_grants ORDER BY issuer,subject').all();
  const before=list();
  migrate();
  assert.deepEqual(list(),before);
  assert.deepEqual(sql.prepare('PRAGMA foreign_key_check').all(),[]);
  grantPrincipal();
  const grant=sql.prepare('INSERT INTO radar_team_private_ramon_executor_grants(issuer,subject,executor,collaborator_id,enabled) VALUES (?,?,?,?,1)');
  assert.throws(()=>grant.run('issuer','segundo','principal',id(14)),/UNIQUE constraint/);
  assert.throws(()=>grant.run('issuer','inventado','inventado',id(14)),/CHECK constraint/);
  assert.throws(()=>sql.exec("UPDATE radar_team_private_ramon_executor_grants SET enabled=1 WHERE executor='gestao'"),/CHECK constraint/);
});
