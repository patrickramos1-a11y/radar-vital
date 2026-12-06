// Copia para o R2 (pelo Worker) os arquivos que os dados exportados apontam e grava
// <pasta>/files-map.json com os links novos; import-d1.mjs troca os links ao gerar o SQL.
//
//   RADAR_WORKER=https://… node cloudflare/tools/copy-files.mjs <pasta-da-exportação>
//
// - Link do Storage do Supabase (assinado ou público): baixa e grava na mesma pasta/caminho.
// - Logo embutido em texto (data:image/…;base64): vira arquivo collaborator-photos/client-logos/{id}.{ext}.
//   Alguns passam de 2 MB, o máximo de um valor no D1.
// - Link novo: assinado pelo Worker por 5 anos, como o app faz com as fotos.
// Outros valores (ex.: /universe-sectors/…, imagens do próprio site) ficam como estão.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || '');
const worker = (process.env.RADAR_WORKER || 'https://radar-vital.patrickramos1-a11y.workers.dev').replace(/\/$/, '');
const headers = { apikey: process.env.RADAR_APIKEY || 'radar-vital-cloudflare' };
// Chave pública do Supabase (.env): baixa da pasta privada quando o link guardado não abre
// (o PDF foi salvo com link público numa pasta que é privada).
const env = existsSync('.env') ? Object.fromEntries(readFileSync('.env', 'utf8').split(/\r?\n/).map((line) => /^\s*([A-Z_]+)\s*=\s*"?([^"]*)"?\s*$/.exec(line)).filter(Boolean).map((m) => [m[1], m[2]])) : {};
const anon = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const FIVE_YEARS = 60 * 60 * 24 * 365 * 5;
const FIELDS = [['collaborators', 'photo_url'], ['clients', 'logo_url'], ['pdf_imports', 'file_url']];
const STORAGE = /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/(?:sign|public)\/([^/]+)\/([^?]+)/;

async function send(key, bytes, type) {
  const put = await fetch(`${worker}/storage/v1/object/${key}`, { method: 'POST', headers: { ...headers, 'content-type': type, 'x-upsert': 'true' }, body: bytes });
  if (!put.ok) throw new Error(`upload ${key}: ${put.status} ${await put.text()}`);
  const sign = await fetch(`${worker}/storage/v1/object/sign/${key}`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ expiresIn: FIVE_YEARS }) });
  if (!sign.ok) throw new Error(`assinatura ${key}: ${sign.status} ${await sign.text()}`);
  return `${worker}/storage/v1${(await sign.json()).signedURL}`;
}

const map = {};
let copied = 0;
for (const [table, column] of FIELDS) {
  for (const row of JSON.parse(readFileSync(path.join(dir, `${table}.json`), 'utf8'))) {
    const value = row[column];
    if (!value) continue;
    let key, bytes, type;
    const storage = STORAGE.exec(value);
    const data = /^data:([^;,]+);base64,(.*)$/s.exec(value);
    if (storage) {
      key = `${storage[1]}/${decodeURIComponent(storage[2])}`;
      let response = await fetch(value);
      if (!response.ok && anon) response = await fetch(`${new URL(value).origin}/storage/v1/object/authenticated/${storage[1]}/${storage[2]}`, { headers: { apikey: anon, authorization: `Bearer ${anon}` } });
      if (!response.ok) { console.log(`AVISO ${table}.${column} ${row.id}: ${response.status} ao baixar ${key} (link mantido)`); continue; }
      type = response.headers.get('content-type') || 'application/octet-stream';
      bytes = new Uint8Array(await response.arrayBuffer());
    } else if (data) {
      type = data[1];
      key = `collaborator-photos/client-logos/${row.id}.${type.split('/')[1].replace('svg+xml', 'svg').replace('jpeg', 'jpg')}`;
      bytes = Buffer.from(data[2], 'base64');
    } else continue;
    ((map[table] ??= {})[row.id] ??= {})[column] = await send(key, bytes, type);
    copied += 1;
    console.log(`OK ${table}.${column} → ${key} (${bytes.length} bytes)`);
  }
}
writeFileSync(path.join(dir, 'files-map.json'), `${JSON.stringify(map, null, 2)}\n`);
console.log(`\n${copied} arquivo(s) copiados; links novos em files-map.json.`);
