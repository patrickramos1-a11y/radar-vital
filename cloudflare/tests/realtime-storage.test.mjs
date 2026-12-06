// Onda 4: tempo real por consulta (migrations/0003_changes.sql + src/integrations/supabase/
// pollingRealtime.ts) e arquivos no R2 (worker/storage.js), pelo MESMO supabase-js do app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import worker from '../worker/index.js';
import { sqliteD1 } from './d1-sqlite.mjs';
import { installPollingRealtime } from '../../src/integrations/supabase/pollingRealtime.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ORIGIN = 'https://radar.test';
const KEY = 'radar-vital-cloudflare';

// R2 em memória com a parte da API que storage.js usa.
function memoryR2() {
  const store = new Map();
  const object = (key, item) => ({
    key,
    body: new Blob([item.data]).stream(),
    httpEtag: `"${key}"`,
    writeHttpMetadata: (headers) => {
      headers.set('Content-Type', item.meta.contentType);
      headers.set('Cache-Control', item.meta.cacheControl);
    },
  });
  return {
    store,
    head: async (key) => (store.has(key) ? { key } : null),
    get: async (key) => (store.has(key) ? object(key, store.get(key)) : null),
    put: async (key, data, options) => { store.set(key, { data: new Uint8Array(data), meta: options.httpMetadata }); },
  };
}

function setup() {
  const db = sqliteD1({ triggers: false });
  const env = { DB: db, PHOTOS: memoryR2(), STORAGE_SIGNING_KEY: 'segredo-de-teste', ASSETS: { fetch: async () => new Response('app') } };
  const fetcher = (input, init) => worker.fetch(new Request(input, init), env);
  const supabase = createClient(ORIGIN, KEY, { global: { fetch: fetcher }, auth: { persistSession: false, autoRefreshToken: false } });
  db.raw.prepare("INSERT INTO clients (id, name, initials) VALUES ('c1', 'Alfa', 'AL')").run();
  return { env, fetcher, supabase };
}

const sourceFiles = (dir) => readdirSync(dir).flatMap((name) => {
  const full = path.join(dir, name);
  return statSync(full).isDirectory() ? sourceFiles(full) : /\.tsx?$/.test(name) ? [full] : [];
});

test('toda tabela acompanhada pelas telas tem aviso de mudança no D1', () => {
  const watched = new Set();
  for (const file of sourceFiles(path.join(ROOT, 'src'))) {
    const text = readFileSync(file, 'utf8');
    if (!text.includes('postgres_changes')) continue;
    for (const match of text.matchAll(/table:\s*['"]([a-z_]+)['"]/g)) watched.add(match[1]);
  }
  const sql = readFileSync(path.join(ROOT, 'cloudflare/migrations/0003_changes.sql'), 'utf8');
  assert.ok(watched.size >= 20);
  for (const table of watched) {
    for (const event of ['insert', 'update', 'delete']) assert.ok(sql.includes(`"_changes_${table}_${event}"`), `${table} sem aviso de ${event}`);
  }
});

test('gravar pela API soma 1 na versão da tabela', async () => {
  const { supabase, fetcher } = setup();
  const versions = async () => (await fetcher(`${ORIGIN}/rest/v1/_changes?tables=clients,priorities,nao_existe`)).json();
  const before = await versions();
  assert.deepEqual(Object.keys(before).sort(), ['clients', 'priorities']);
  await supabase.from('clients').update({ name: 'Alfa 2' }).eq('id', 'c1');
  const after = await versions();
  assert.equal(after.clients, before.clients + 1);
  assert.equal(after.priorities, before.priorities);
});

test('supabase.channel(...) imitado: avisa só o que mudou e entrega payload.new nos INSERT', async () => {
  const { supabase, fetcher } = setup();
  const realFetch = globalThis.fetch;
  globalThis.fetch = fetcher;
  try {
    const { poll } = installPollingRealtime(supabase, ORIGIN, KEY);
    const seen = { clients: 0, priorities: 0, logs: [] };
    const statuses = [];
    const ch = supabase.channel('t')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients' }, () => { seen.clients += 1; })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'priorities' }, () => { seen.priorities += 1; })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'activity_logs' }, (payload) => { seen.logs.push(payload.new.description); })
      .subscribe((status) => statuses.push(status));
    assert.deepEqual(statuses, ['SUBSCRIBED']);
    await new Promise((resolve) => setTimeout(resolve, 20)); // marca versões e a marca d'água
    await poll();
    assert.deepEqual(seen, { clients: 0, priorities: 0, logs: [] });
    await supabase.from('clients').update({ name: 'Beta' }).eq('id', 'c1');
    await supabase.from('activity_logs').insert({ user_name: 'Ana', action_type: 'x', entity_type: 'client', description: 'primeiro' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await supabase.from('activity_logs').insert({ user_name: 'Ana', action_type: 'x', entity_type: 'client', description: 'segundo' });
    await poll();
    assert.deepEqual(seen, { clients: 1, priorities: 0, logs: ['primeiro', 'segundo'] });
    await poll(); // nada mudou: nenhum aviso novo
    assert.deepEqual(seen, { clients: 1, priorities: 0, logs: ['primeiro', 'segundo'] });
    await supabase.removeChannel(ch);
    await supabase.from('clients').update({ name: 'Gama' }).eq('id', 'c1');
    await poll();
    assert.equal(seen.clients, 1); // canal removido não recebe
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('fotos: upload, link assinado e leitura; pasta privada sem link público', async () => {
  const { supabase, fetcher, env } = setup();
  const photos = supabase.storage.from('collaborator-photos');
  const file = new Blob(['foto-bytes'], { type: 'image/png' });
  const up = await photos.upload('ana/1.png', file, { upsert: true });
  assert.equal(up.error, null);
  assert.equal(up.data.fullPath, 'collaborator-photos/ana/1.png');
  assert.equal(env.PHOTOS.store.get('collaborator-photos/ana/1.png').meta.contentType, 'image/png');
  // Sem upsert, o mesmo caminho é recusado; com upsert, substitui.
  assert.equal((await photos.upload('ana/1.png', file)).error?.statusCode, '409');
  assert.equal((await photos.upload('ana/1.png', new Blob(['nova'], { type: 'image/png' }), { upsert: true })).error, null);
  const signed = await photos.createSignedUrl('ana/1.png', 60 * 60 * 24 * 365 * 5);
  assert.equal(signed.error, null);
  assert.ok(signed.data.signedUrl.startsWith(`${ORIGIN}/storage/v1/object/sign/collaborator-photos/ana/1.png?token=`));
  const got = await fetcher(signed.data.signedUrl);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('Content-Type'), 'image/png');
  assert.equal(await got.text(), 'nova');
  // Token adulterado ou de outro arquivo não abre.
  const forged = signed.data.signedUrl.replace('ana/1.png', 'ana/2.png');
  assert.equal((await fetcher(forged)).status, 400);
  assert.equal((await fetcher(`${signed.data.signedUrl}x`)).status, 400);
  // Link assinado de arquivo que não existe: erro, como no Supabase.
  assert.ok((await photos.createSignedUrl('ana/nao-existe.png', 60)).error);
  // Pasta privada não tem link público (como em produção); pasta desconhecida não existe.
  assert.equal((await fetcher(photos.getPublicUrl('ana/1.png').data.publicUrl)).status, 404);
  assert.equal((await supabase.storage.from('outra').upload('a.txt', file)).error?.statusCode, '404');
  assert.ok((await photos.upload('../fora.png', file)).error);
});

test('pasta pública (backlog-files) abre pelo link público', async () => {
  const { supabase, fetcher } = setup();
  const bucket = supabase.storage.from('backlog-files');
  assert.equal((await bucket.upload('a/b.txt', new Blob(['oi'], { type: 'text/plain' }))).error, null);
  const response = await fetcher(bucket.getPublicUrl('a/b.txt').data.publicUrl);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'oi');
});
