import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { verifyOAuthBearer } from '../worker/oauth-mcp.js';

test('OAuth bearer verifies signature, issuer, audience and expiry', async () => {
  globalThis.crypto ??= webcrypto;
  const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', keys.publicKey), kid: 'test-key', alg: 'RS256' };
  const env = { RADAR_OAUTH_ISSUER: 'https://issuer.example/auth/v1', RADAR_OAUTH_AUDIENCE: 'authenticated', RADAR_OAUTH_JWKS_URL: 'https://issuer.example/auth/v1/.well-known/jwks.json' };
  const get = async () => new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
  const sign = async (claims) => {
    const data = [Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test-key' })).toString('base64url'), Buffer.from(JSON.stringify(claims)).toString('base64url')].join('.');
    const signature = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, keys.privateKey, new TextEncoder().encode(data));
    return `${data}.${Buffer.from(signature).toString('base64url')}`;
  };
  const claims = { iss: env.RADAR_OAUTH_ISSUER, aud: 'authenticated', sub: 'ramon-account', exp: Math.floor(Date.now() / 1000) + 60 };
  const request = (token) => new Request('https://radar.example/functions/v1/ramon-mcp', { headers: { Authorization: `Bearer ${token}` } });
  const token = await sign(claims);
  assert.deepEqual(await verifyOAuthBearer(request(token), env, get), { issuer: claims.iss, subject: claims.sub });
  // Troca o primeiro caractere da assinatura: o último tem bits de sobra e às vezes não muda nenhum byte.
  const forged = token.replace(/\.([^.])([^.]*)$/, (_, first, rest) => `.${first === 'A' ? 'B' : 'A'}${rest}`);
  assert.equal(await verifyOAuthBearer(request(forged), env, get), null);
  assert.equal(await verifyOAuthBearer(request(await sign({ ...claims, aud: 'other' })), env, get), null);
  assert.equal(await verifyOAuthBearer(request(await sign({ ...claims, exp: 1 })), env, get), null);
});
