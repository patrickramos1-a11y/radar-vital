import { useEffect, useState, type FormEvent } from "react";
import { Lock } from "@/components/icones";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { formatPublicNoticeDate } from "@/features/public-notices/notices";

type Alert = {
  external_key: string; client_name: string; category: string; title: string; summary: string;
  next_step: string; state: string; date_on: string | null; date_kind: string | null;
};
type Feed = { name: string; alerts: Alert[] };
type FeedState = Feed | "loading" | "signed-out" | "unavailable";

async function request(action: "alerts" | "enter" | "exit", payload?: object, signal?: AbortSignal) {
  return fetch(`/api/radar-team?action=${action}`, {
    method: payload ? "POST" : "GET",
    credentials: "same-origin",
    headers: payload ? { "Content-Type": "application/json" } : undefined,
    body: payload ? JSON.stringify(payload) : undefined,
    cache: "no-store",
    signal,
  });
}
async function readFeed(signal?: AbortSignal): Promise<FeedState> {
  const res = await request("alerts", undefined, signal);
  if (res.status === 401) return "signed-out";
  if (!res.ok) return "unavailable";
  const feed = await res.json();
  return typeof feed.name === "string" && Array.isArray(feed.alerts) ? feed : "unavailable";
}

export function TeamAlerts() {
  const { collaborators, loading } = useAuth();
  const [feed, setFeed] = useState<FeedState>("loading");
  const [collaborator, setCollaborator] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [code, setCode] = useState("");
  const [first, setFirst] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [client, setClient] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void readFeed(controller.signal).then((value) => {
      if (!controller.signal.aborted) setFeed(value);
    }).catch(() => {
      if (!controller.signal.aborted) setFeed("unavailable");
    });
    return () => controller.abort();
  }, []);

  function chooseProfile(id: string) {
    setCollaborator(id);
    setPin(""); setConfirm(""); setCode(""); setFirst(false); setError("");
  }

  async function enter(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!/^[0-9]{6,8}$/.test(pin)) return setError("Use de 6 a 8 números.");
    if (first && pin !== confirm) return setError("Os dois PINs precisam ser iguais.");
    setBusy(true);
    try {
      const res = await request("enter", { collaborator, pin, ...(first ? { code: code.trim().toLowerCase() } : {}) });
      if (!res.ok) {
        setError(res.status >= 500 ? "A área está temporariamente indisponível." : "Não foi possível entrar. Confira seus dados ou tente mais tarde.");
        return;
      }
      setClient("");
      setFeed(await readFeed());
    } catch { setError("Não foi possível conectar ao Radar."); }
    finally { setBusy(false); setPin(""); setConfirm(""); setCode(""); }
  }

  async function exit() {
    setBusy(true); setError("");
    try {
      const res = await request("exit", {});
      if (!res.ok) setError("Não foi possível confirmar a saída no servidor.");
    } catch { setError("Não foi possível confirmar a saída no servidor."); }
    finally { setFeed("signed-out"); setCollaborator(""); setPin(""); setConfirm(""); setCode(""); setFirst(false); setBusy(false); }
  }

  if (typeof feed === "object") {
    const clients = Array.from(new Set(feed.alerts.map((item) => item.client_name))).sort((a,b) => a.localeCompare(b,"pt-BR"));
    const matches = feed.alerts.filter((a) => !client || a.client_name === client);
    return <section className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1 text-sm font-medium" htmlFor="team-alert-client">Cliente
          <select id="team-alert-client" className="min-w-52 rounded-md border bg-background p-2" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">Todos os clientes</option>
            {clients.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <Button variant="outline" type="button" disabled={busy} onClick={() => void exit()}>Sair do acesso da equipe</Button>
      </div>
      {matches.length === 0 && <p className="rounded-xl border p-4 text-sm text-muted-foreground">Nenhum alerta interno nesta visão.</p>}
      <ul className="grid gap-3">
        {matches.map((a) => <li key={a.external_key} className="rounded-xl border bg-card p-5 text-card-foreground">
          <p className="text-sm font-medium text-muted-foreground">{a.client_name} · {a.category}</p>
          <h3 className="my-1 break-words font-semibold">{a.title}</h3>
          <Badge variant="secondary">{a.state}</Badge>
          {a.date_on && <p className="mt-2 text-sm">{a.date_kind ? a.date_kind + ": " : "Data: "}<time dateTime={a.date_on}>{formatPublicNoticeDate(a.date_on)}</time></p>}
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">{a.summary}</p>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm"><strong>Próximo passo:</strong> {a.next_step}</p>
        </li>)}
      </ul>
    </section>;
  }
  if (feed === "loading") return <p role="status">Verificando acesso…</p>;
  if (feed === "unavailable") return <div className="space-y-3">
    <p role="status">A área da equipe está temporariamente indisponível.</p>
    <Button type="button" variant="outline" onClick={() => {
      setFeed("loading"); void readFeed().then(setFeed).catch(() => setFeed("unavailable"));
    }}>Tentar novamente</Button>
  </div>;

  return <section className="grid max-w-xl gap-4 rounded-xl border bg-card p-5 text-card-foreground">
    <h2 className="flex items-center gap-2 text-lg font-semibold"><Lock className="size-5" /> Alertas internos por cliente</h2>
    <p className="text-sm text-muted-foreground">Escolha seu perfil e digite o seu PIN do Radar. No primeiro acesso, use o código individual fornecido pela gestão.</p>
    <form className="grid gap-3" onSubmit={enter}>
      <label htmlFor="team-alert-person" className="text-sm font-medium">Quem está entrando?</label>
      <select id="team-alert-person" className="rounded-md border bg-background p-2 text-sm" value={collaborator} onChange={(e) => chooseProfile(e.target.value)} disabled={loading || busy} required>
        <option value="">{loading ? "Carregando perfis…" : "Escolha seu perfil"}</option>
        {collaborators.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select>
      {collaborator && <>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={first} disabled={busy} onChange={(e) => { setFirst(e.target.checked); setCode(""); setConfirm(""); setPin(""); setError(""); }} /> Primeiro acesso</label>
        {first && <label className="grid gap-1 text-sm">Código individual
          <Input type="password" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required maxLength={48} disabled={busy} /></label>}
        <label className="grid gap-1 text-sm">{first ? "Crie seu PIN" : "Digite seu PIN"}
          <Input type="password" inputMode="numeric" value={pin} autoComplete={first ? "new-password" : "current-password"} maxLength={8} minLength={6}
            onChange={(e) => setPin(e.target.value.replace(/\D/g,"").slice(0,8))} required disabled={busy} /></label>
        {first && <label className="grid gap-1 text-sm">Confirme seu PIN
          <Input type="password" inputMode="numeric" value={confirm} maxLength={8} minLength={6} autoComplete="new-password"
            onChange={(e) => setConfirm(e.target.value.replace(/\D/g,"").slice(0,8))} required disabled={busy} /></label>}
        <Button type="submit" disabled={busy}>{busy ? "Entrando…" : first ? "Criar PIN e entrar" : "Entrar"}</Button>
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  </section>;
}
