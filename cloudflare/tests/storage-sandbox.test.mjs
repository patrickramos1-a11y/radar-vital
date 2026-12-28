import test from 'node:test';
import assert from 'node:assert/strict';
import { handleStorage } from '../worker/storage.js';

test('arquivos: só imagem comum e PDF abrem direto; o resto abre isolado do app', async () => {
  const served = async (contentType) => {
    const object = { body: 'x', httpEtag: '"1"', writeHttpMetadata: (headers) => { if (contentType) headers.set('Content-Type', contentType); } };
    const url = new URL('https://radar.test/storage/v1/object/public/backlog-files/a');
    const response = await handleStorage(new Request(url), { PHOTOS: { get: async () => object } }, url);
    assert.equal(response.status, 200);
    return response.headers.get('Content-Security-Policy');
  };
  for (const type of ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']) assert.equal(await served(type), null, type);
  for (const type of ['text/html', 'TEXT/HTML', 'image/svg+xml', 'application/xhtml+xml', 'image/png, text/html', 'text/plain', null]) assert.equal(await served(type), 'sandbox', String(type));
});
