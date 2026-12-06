// Peças comuns da API na Cloudflare: erros no formato do PostgREST, datas e conversão de tipos.
import { TABLES } from './schema.generated.js';

export class PgError extends Error {
  constructor(status, code, message, details = null, hint = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.hint = hint;
  }
}
// Mesmo mapeamento de código → status HTTP que o PostgREST usa.
const STATUS_BY_CODE = { '23505': 409, '23503': 409, '23502': 400, '23514': 400, '22023': 400, '42501': 403, P0001: 400, '22P02': 400 };
export const raise = (message, code = 'P0001') => new PgError(STATUS_BY_CODE[code] || 400, code, message);
export const denied = (table) => new PgError(403, '42501', `new row violates row-level security policy for table "${table}"`);

// Erro do D1/SQLite → erro do Postgres. Gatilhos usam RAISE(ABORT, 'APP:<código>:<texto>').
export function fromDbError(error) {
  if (error instanceof PgError) return error;
  const text = String(error?.message || error);
  const fin = /APP:([0-9A-Z]{5}):(.*?)(?=: SQLITE_|$)/s.exec(text);
  if (fin) return new PgError(STATUS_BY_CODE[fin[1]] || 400, fin[1], fin[2].trim());
  if (/exceeded D1's free tier|exceeded.*daily.*limit/i.test(text)) return limitError();
  if (text.includes('UNIQUE constraint failed')) return new PgError(409, '23505', 'duplicate key value violates unique constraint', text.replace(/^.*UNIQUE constraint failed: /, ''));
  if (text.includes('FOREIGN KEY constraint failed')) return new PgError(409, '23503', 'insert or update on table violates foreign key constraint');
  if (text.includes('NOT NULL constraint failed')) return new PgError(400, '23502', `null value in column violates not-null constraint`, text.replace(/^.*NOT NULL constraint failed: /, ''));
  if (text.includes('CHECK constraint failed')) return new PgError(400, '23514', 'new row violates check constraint', text.replace(/^.*CHECK constraint failed: /, ''));
  console.error('D1: falha inesperada', text);
  return new PgError(500, 'XX000', 'database error');
}

// Limite do D1 da conta (Workers Paid desde 12/2026: cota mensal; o grátis zerava às 21h de Brasília).
export const limitError = () => new PgError(503, 'D1LIM', 'Limite do banco da Cloudflare atingido. Avise o administrador do Radar.');
export const json = (data, status = 200, headers = {}) =>
  new Response(data === undefined ? null : JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
export const errorResponse = (error) => {
  const failure = fromDbError(error);
  return json({ code: failure.code, details: failure.details, hint: failure.hint, message: failure.message }, failure.status);
};

// ---------- Datas ----------
// Carimbo no formato que o Postgres/PostgREST devolve (UTC, "+00:00").
export const nowTs = () => new Date().toISOString().replace('Z', '+00:00');
// Forma canônica (UTC, microssegundos) para comparar versões (updated_at) vindas do app.
export function canonTs(value) {
  if (value == null) return null;
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d+))?(Z|[+-]\d{2}(?::?\d{2})?)?$/.exec(String(value).trim());
  if (!match) return String(value);
  let zone = match[4] || 'Z';
  if (/^[+-]\d{2}$/.test(zone)) zone += ':00';
  else if (/^[+-]\d{4}$/.test(zone)) zone = `${zone.slice(0, 3)}:${zone.slice(3)}`;
  const seconds = Date.parse(`${match[1]}T${match[2]}${zone}`);
  if (Number.isNaN(seconds)) return String(value);
  const base = new Date(seconds).toISOString().slice(0, 19);
  return `${base}.${(match[3] || '').padEnd(6, '0').slice(0, 6)}`;
}
export const sameTs = (a, b) => canonTs(a) === canonTs(b);
// "Hoje" em São Paulo (o Postgres usava now() at time zone 'America/Sao_Paulo').
export const spToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
export const isIsoDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

// ---------- Dinheiro ----------
// numeric do Postgres é exato; aqui os valores vêm como número JSON com até 2 casas.
export const isCents = (value) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
export const money = (value) => Math.round(Number(value) * 100) / 100;
export const sameMoney = (a, b) => a != null && b != null && Math.round(Number(a) * 100) === Math.round(Number(b) * 100);

// ---------- Tipos ----------
export const columnKind = (table, column) => TABLES[table]?.columns[column];
export function toDb(table, column, value) {
  if (value === undefined || value === null) return null;
  const kind = columnKind(table, column);
  if (kind === 'bool') return value === true || value === 'true' || value === 1 ? 1 : 0;
  if (kind === 'json') return JSON.stringify(value);
  if ((kind === 'int' || kind === 'num') && typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value);
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}
export function fromDb(table, row) {
  if (!row) return row;
  const out = {};
  for (const [key, value] of Object.entries(row)) {
    const kind = columnKind(table, key);
    if (value === null || value === undefined) out[key] = null;
    else if (kind === 'bool') out[key] = value === 1 || value === true;
    else if (kind === 'json') {
      try {
        out[key] = typeof value === 'string' ? JSON.parse(value) : value;
      } catch {
        out[key] = value;
      }
    } else out[key] = value;
  }
  return out;
}
export const quoteId = (name) => `"${String(name).replaceAll('"', '""')}"`;
export const uuid = () => crypto.randomUUID();
export const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// md5(texto)::uuid do Postgres — usado para ids determinísticos dos comandos idempotentes.
export function md5Uuid(text) {
  const hex = md5Hex(text);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
// MD5 (RFC 1321) — o Web Crypto do Worker não oferece MD5.
function md5Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const words = new Uint32Array((((bytes.length + 8) >>> 6) + 1) * 16);
  for (let i = 0; i < bytes.length; i += 1) words[i >>> 2] |= bytes[i] << ((i % 4) * 8);
  words[bytes.length >>> 2] |= 0x80 << ((bytes.length % 4) * 8);
  const bitLength = bytes.length * 8;
  words[words.length - 2] = bitLength >>> 0;
  words[words.length - 1] = Math.floor(bitLength / 0x100000000);
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let chunk = 0; chunk < words.length; chunk += 16) {
    let a = a0, b = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i += 1) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      const shift = S[(i >>> 4) * 4 + (i % 4)];
      const sum = (a + f + K[i] + words[chunk + g]) >>> 0;
      a = d; d = c; c = b;
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0; b0 = (b0 + b) >>> 0; c0 = (c0 + c) >>> 0; d0 = (d0 + d) >>> 0;
  }
  return [a0, b0, c0, d0].map((word) => [0, 8, 16, 24].map((shift) => ((word >>> shift) & 0xff).toString(16).padStart(2, '0')).join('')).join('');
}
