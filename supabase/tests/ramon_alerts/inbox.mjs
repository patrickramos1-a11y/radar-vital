import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

const db = new PGlite();
const one = async (sql, args=[]) => Object.values((await db.query(sql,args)).rows[0])[0];
await db.exec(`
 create role anon; create role authenticated; create role service_role;
 create table public.clients(id uuid primary key default gen_random_uuid(),name text not null,is_active boolean not null default true,client_type text not null default 'AC',municipios text[]);
 create table public.collaborators(id uuid primary key default gen_random_uuid(),name text not null,role text not null default 'colaborador',is_active boolean not null default true);
 create table public.client_collaborator_assignments(client_id uuid,collaborator_id uuid);
 create schema radar_team_private;
 create table radar_team_private.test_sessions(token text primary key, collaborator_id uuid);
 create function radar_team_private.session_collaborator(p_token text) returns uuid language sql stable as
 $$ select collaborator_id from radar_team_private.test_sessions where token = p_token $$;
`);
for (const path of ['20261130210000_ramon_client_alerts.sql','20261130211000_ramon_alert_safety.sql','20261130212000_ramon_private_authorization.sql']) {
 await db.exec(readFileSync(new URL(`../../migrations/${path}`,import.meta.url),'utf8'));
}
await db.exec(readFileSync(new URL('../../../drizzle/migrations/0026_radar_alert_receipts.sql',import.meta.url),'utf8'));
for (const [name, role] of [['alfa','colaborador'],['outra-alfa','colaborador'],['beta','colaborador'],['admin','admin']]) {
 const id = await one('insert into collaborators(name, role) values($1,$2) returning id',[name,role]);
 await db.query('insert into radar_team_private.test_sessions values($1,$2)', [name,id]);
 if (role === 'admin') await db.query('insert into radar_team_private.alert_admins values($1)',[id]);
}
const a = await one("insert into clients(name) values('Cliente Fictício Águas') returning id");
const b = await one("insert into clients(name) values('Cliente Fictício Beta') returning id");
await db.query(`insert into radar_team_private.alert_client_access
 select case when name='beta' then $2::uuid else $1::uuid end,id from collaborators where role <> 'admin'`,[a,b]);
await db.query("insert into radar_team_private.confirmed_client_units values ($1,'instalacao norte'),($2,'instalacao sul')",[a,b]);
const now = await one("select current_date::text");
const later = await one("select (current_date+1)::text");
const payload = {client_id:a,client_name:'Cliente Fictício Águas',unit:'Instalação Norte',alert_type:'vistoria',event_kind:'vistoria_agendada',process_ref:'PROC-TESTE',summary:'Vistoria fictícia',original_date:now,status:'Agendada',proven_deadline:later,deadline_evidence:'Documento simulado',next_step:'Conferir'};
const up = (p) => one('select public.ramon_upsert_alert($1::jsonb)',[JSON.stringify(p)]);
await db.exec('set role service_role');
const first = await up(payload);
const inf = await up({...payload, alert_type:'auto_infracao',event_kind:'auto_lavrado',process_ref:'PROC-AUTO'});
const review = await up({...payload, unit:'Unidade incerta',process_ref:'PROC-PENDENTE'});
assert.equal(first.ok,true);
assert.equal(inf.ok,true);
assert.equal(review.review_state,'in_review');
const yesterday = await one("select (current_date-1)::text");
const olderNotice = await up({...payload, alert_type:'notificacao', event_kind:'notificacao_recebida',
 process_ref:'PROC-COM-PRAZO', original_date:yesterday, proven_deadline:later});
assert.equal(olderNotice.historical,false,'newly received older-dated notices are actionable');
const sameProcess = await up({...payload, event_kind:'vistoria_remarcada', process_ref:'PROC-COM-PRAZO', original_date:now});
assert.equal(sameProcess.historical,false);
const backfill = await up({...payload, event_kind:'vistoria_registro_antigo', process_ref:'PROC-CARGA', original_date:yesterday, historical:true});
assert.equal(backfill.historical,true,'explicit backfill remains historical');
assert.equal((await up({...payload,alert_type:'notificacao',event_kind:'notificacao_recebida',
 process_ref:'PROC-COM-PRAZO',original_date:yesterday,historical:true})).historical,false,'replay cannot implicitly archive a live event');

await db.exec('reset role; set role anon');
const feed = (token, pane='unread', {kind=null,search=null,from=null,to=null,offset=0}={}) =>
 one('select public.radar_team_alert_inbox($1,$2,$3,$4,$5,$6,$7)',[token,pane,kind,search,from,to,offset]);
const mark = (token,id,read=true) => one('select public.radar_team_alert_mark_read($1,$2,$3)',[token,id,read]);
assert.equal((await feed('inválido')).ok,false);
assert.equal((await feed('beta')).total,0);
assert.deepEqual((await feed('beta')).counts,{});
assert.equal((await mark('beta',first.id)).ok,false);
assert.equal((await mark('inválido',first.id)).ok,false);
assert.equal((await mark('alfa',review.id)).ok,false);
assert.equal((await feed('admin','review')).total,1);
assert.equal((await feed('alfa','review')).total,0);
assert.equal((await feed('alfa')).counts.vistoria,2);
const actionable = await feed('alfa','unread',{kind:'notificacao'});
assert.equal(actionable.alerts[0].id,olderNotice.id);
assert.equal(actionable.alerts[0].proven_deadline,later);
assert.equal((await feed('alfa','history',{search:'PROC-CARGA'})).alerts[0].id,backfill.id);
assert.equal((await feed('alfa')).counts.auto_infracao,1);
await assert.rejects(db.query('select * from radar_team_private.client_alert_reads'));
assert.equal((await mark('alfa',first.id)).ok,true);
assert.equal((await mark('alfa',first.id)).ok,true);
assert.equal((await feed('alfa')).counts.vistoria,1);
assert.equal((await feed('outra-alfa')).counts.vistoria,2);
const history = await feed('alfa','history',{kind:'vistoria',search:'instalacao norte',from:now,to:now});
assert.equal(history.total,1);
assert.equal(history.alerts[0].status,'Agendada');
assert.equal(history.alerts[0].proven_deadline,later);
assert.equal(history.alerts[0].next_step,'Conferir');
assert.equal((await feed('alfa','history',{search:'aguas'})).total,2);
assert.equal((await feed('alfa','history',{search:'PROC-TESTE'})).total,1);
assert.equal((await feed('alfa','history',{from:later})).total,0);
assert.equal((await feed('beta','history',{search:'PROC-TESTE'})).total,0);
await db.exec('reset role; set role service_role');
assert.equal((await up({...payload,source_ref:'reenviado'})).id,first.id);
const newEvent = await up({...payload, event_kind:'vistoria_remarcada'});
assert.notEqual(newEvent.id,first.id);
await db.exec('reset role; set role anon');
assert.equal((await feed('alfa','history')).alerts[0].id,first.id);
assert.ok((await feed('alfa','unread',{kind:'vistoria'})).alerts.some((row) => row.id===newEvent.id));
assert.equal((await mark('alfa',first.id,false)).ok,true);
assert.equal((await feed('alfa')).counts.vistoria,3);
await db.exec('reset role');
await db.query(`insert into radar_team_private.client_alerts(integration_id,event_key,client_id,client_name_reported,unit,
 process_ref,alert_type,event_kind,summary,original_date,status,next_step,review_state,is_historical)
 select 'ramon','antigo-'||i,$1,'Cliente Fictício Águas','Instalação Norte',
 case when i=410 then 'ARQUIVO-ANTIGO' else 'PROC-ARQUIVO' end,
 'protocolo','protocolo_realizado','Evento fictício',current_date-i,'Protocolado','Nenhuma ação','published',true
 from generate_series(1,410) i`,[a]);
await db.exec('set role anon');
const archive = await feed('alfa','history',{offset:390});
assert.equal(archive.total,411);
assert.equal(archive.alerts.length,21);
assert.equal((await feed('alfa','history',{search:'arquivo-antigo'})).alerts[0].process_ref,'ARQUIVO-ANTIGO');
assert.equal((await feed('beta','history',{search:'arquivo-antigo'})).total,0);
await db.close();
console.log('OK: leituras individuais, reenvio, tipos, histórico >400, prazos e isolamento em PostgreSQL fictício.');
