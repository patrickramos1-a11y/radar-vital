// Tempo real na Cloudflare (onda 4 da migração): imita supabase.channel(...) sem WebSocket.
// A cada 20 s (só com a aba visível, e na hora em que a aba volta) pergunta ao Worker as
// versões das tabelas acompanhadas (GET /rest/v1/_changes) e chama os avisos só das que
// mudaram. Assim as 14 telas que usam .channel().on('postgres_changes', ...) não mudam.
// Avisos de INSERT recebem payload.new (o histórico usa): as linhas novas são buscadas por
// created_at. Os outros recebem só o aviso (as telas relêem os dados).
import type { SupabaseClient } from '@supabase/supabase-js';

export const POLL_MS = 20_000;

type Row = Record<string, unknown>;
type Listener = { table: string; event: string; callback: (payload: Row) => void; since?: string };
type Channel = { listeners: Listener[]; on: (...args: unknown[]) => Channel; subscribe: (cb?: (status: string) => void) => Channel; unsubscribe: () => Promise<'ok'> };

export function installPollingRealtime(client: SupabaseClient, baseUrl: string, apiKey: string) {
  const channels = new Set<Channel>();
  const versions = new Map<string, number>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;
  const headers = { apikey: apiKey, Authorization: `Bearer ${apiKey}` };
  const getJson = async (path: string) => {
    const response = await fetch(`${baseUrl}/rest/v1/${path}`, { headers });
    if (!response.ok) throw new Error(`tempo real: ${response.status}`);
    return response.json();
  };

  // Marca d'água dos avisos de INSERT: a linha mais nova que já existe.
  const startInsert = async (listener: Listener) => {
    const rows = await getJson(`${listener.table}?select=created_at&order=created_at.desc&limit=1`).catch(() => []);
    listener.since = rows[0]?.created_at ?? '1970-01-01T00:00:00+00:00';
  };

  const notify = async (listener: Listener) => {
    if (listener.event !== 'INSERT') {
      listener.callback({ schema: 'public', table: listener.table, eventType: listener.event, new: {}, old: {} });
      return;
    }
    if (!listener.since) return;
    const rows: Row[] = await getJson(`${listener.table}?select=*&created_at=gt.${encodeURIComponent(listener.since)}&order=created_at.asc&limit=100`);
    for (const row of rows) {
      listener.since = String(row.created_at);
      listener.callback({ schema: 'public', table: listener.table, eventType: 'INSERT', new: row, old: {} });
    }
  };

  const poll = async () => {
    if (running || typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    const listeners = [...channels].flatMap((channel) => channel.listeners);
    const tables = [...new Set(listeners.map((listener) => listener.table))];
    if (!tables.length) return;
    running = true;
    try {
      const current: Record<string, number> = await getJson(`_changes?tables=${tables.join(',')}`);
      for (const table of tables) {
        const before = versions.get(table);
        const now = current[table];
        if (now === undefined) continue;
        versions.set(table, now);
        if (before === undefined || before === now) continue; // primeira leitura só marca a versão
        for (const listener of listeners.filter((item) => item.table === table)) await notify(listener).catch(() => {});
      }
    } catch {
      // Sem rede ou Worker fora: tenta de novo na próxima volta.
    } finally {
      running = false;
    }
  };

  const ensureTimer = () => {
    if (timer || !channels.size) return;
    timer = setInterval(() => void poll(), POLL_MS);
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void poll(); });
  }

  const channel = () => {
    const created: Channel = {
      listeners: [],
      on(type, filter, callback) {
        const { table, event = '*' } = (filter ?? {}) as { table?: string; event?: string };
        if (type === 'postgres_changes' && table) created.listeners.push({ table, event, callback: callback as Listener['callback'] });
        return created;
      },
      subscribe(callback) {
        channels.add(created);
        for (const listener of created.listeners) if (listener.event === 'INSERT') void startInsert(listener);
        ensureTimer();
        void poll(); // marca as versões já na entrada
        callback?.('SUBSCRIBED');
        return created;
      },
      async unsubscribe() {
        channels.delete(created);
        if (!channels.size && timer) { clearInterval(timer); timer = null; }
        return 'ok';
      },
    };
    return created;
  };

  const target = client as unknown as Record<string, unknown>;
  target.channel = channel;
  target.removeChannel = (item: Channel) => item.unsubscribe();
  target.removeAllChannels = async () => Promise.all([...channels].map((item) => item.unsubscribe()));
  return { poll, channels };
}
