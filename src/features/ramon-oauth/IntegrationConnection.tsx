import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { integrationClient as supabase } from "./client";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { AccountFrame } from "./AccountFrame";
import { useIntegrationAccount } from "./useIntegrationAccount";

type ScopeOperation = "alert" | "process_create" | "process_comment";
type ScopeClient = { id: string; name: string; units: string[] };
type ScopeRow = { operation: ScopeOperation; client_id: string; unit: string; enabled: boolean };
type ScopeOptions = { ok: boolean; clients: ScopeClient[]; scopes: ScopeRow[] };
const OPERATIONS: { id: ScopeOperation; label: string }[] = [
  { id: "alert", label: "Alertas internos" },
  { id: "process_create", label: "Criar processos" },
  { id: "process_comment", label: "Comentar internamente" },
];
type ScopeRpc = {
  rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
};

export default function IntegrationConnection() {
  const { sessionToken } = useAuth();
  const { user, loading, error: accountError } = useIntegrationAccount();
  const [params] = useSearchParams();
  const next = oauthReturnPath(params.get("next") ?? "/integracoes/ramon");
  const self = `/integracoes/ramon${params.size ? `?${params.toString()}` : ""}`;
  const [enabled, setEnabled] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [scopeOptions, setScopeOptions] = useState<ScopeOptions | null>(null);
  const [selectedClient, setSelectedClient] = useState("");
  const [selectedUnit, setSelectedUnit] = useState("");
  useEffect(() => {
    if (!user) { setChecking(false); return; }
    let active = true;
    setChecking(true);
    void supabase.rpc("ramon_oauth_status").then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Não foi possível conferir a autorização.");
      else setEnabled(Boolean(data && typeof data === "object" && !Array.isArray(data) && data.enabled));
      setChecking(false);
    });
    return () => { active = false; };
  }, [user]);
  useEffect(() => {
    if (!enabled || !sessionToken) { setScopeOptions(null); return; }
    let active = true;
    void (supabase as unknown as ScopeRpc).rpc("ramon_oauth_scope_options", { p_token: sessionToken })
      .then(({ data, error }) => {
        if (!active || error || !data || typeof data !== "object" || Array.isArray(data) || !("ok" in data) || data.ok !== true) return;
        const options = data as ScopeOptions;
        setScopeOptions(options);
        setSelectedClient(value => value || options.clients[0]?.id || "");
        setSelectedUnit(value => value || options.clients[0]?.units[0] || "");
      });
    return () => { active = false; };
  }, [enabled, sessionToken]);
  const selected = scopeOptions?.clients.find(client => client.id === selectedClient);
  async function setScope(operation: ScopeOperation, value: boolean) {
    if (!sessionToken || !selectedClient || !selectedUnit || busy) return;
    setBusy(true); setError("");
    const { data, error: rpcError } = await (supabase as unknown as ScopeRpc).rpc("ramon_oauth_set_scope", {
      p_token: sessionToken, p_operation: operation, p_client: selectedClient,
      p_unit: selectedUnit, p_enabled: value,
    });
    setBusy(false);
    if (rpcError || !data || typeof data !== "object" || Array.isArray(data) || !("ok" in data) || data.ok !== true) {
      setError("Não foi possível alterar esta concessão. Confirme o PIN, cliente e unidade.");
      return;
    }
    setScopeOptions(options => options && {
      ...options,
      scopes: [...options.scopes.filter(scope => !(scope.operation === operation
        && scope.client_id === selectedClient && scope.unit === selectedUnit)),
      { operation, client_id: selectedClient, unit: selectedUnit, enabled: value }],
    });
  }
  async function change(revoke: boolean) {
    if (!user || busy || (!revoke && !sessionToken)) return;
    setBusy(true); setError("");
    const result = revoke ? await supabase.rpc("ramon_oauth_revoke") : await supabase.rpc("ramon_oauth_bind", { p_token: sessionToken ?? "" });
    setBusy(false);
    const data = result.data;
    if (result.error || !data || typeof data !== "object" || Array.isArray(data) || !data.ok) {
      setError(revoke ? "Não foi possível revogar a conexão."
        : data && typeof data === "object" && "error" in data && data.error === "dedicated_account_required"
          ? "Use uma conta OAuth própria do Ramon, separada da conta do administrador."
          : "Somente um administrador verificado dos alertas pode autorizar esta conta.");
      return;
    }
    setEnabled(!revoke); setConfirmRevoke(false);
  }
  return <AccountFrame title="Conexão privada do Ramon">
    {loading || checking ? <p role="status">Conferindo autorização…</p> : !user ? <Button asChild className="w-full"><Link to={`/integracoes/login?next=${encodeURIComponent(self)}`}>Entrar na conta de autorização</Link></Button> : <div className="grid gap-4">
      <p className="break-words text-sm text-muted-foreground">{user.email}</p>
      <p role="status" className="font-medium">{enabled ? "Conta autorizada" : "Conta não autorizada"}</p>
      <p className="text-sm text-muted-foreground">A conta só pode consultar e operar nos clientes, unidades e operações concedidos abaixo. O PIN continua exclusivo do administrador.</p>
      {!enabled && <Button disabled={busy} onClick={() => void change(false)}>{busy ? "Autorizando…" : "Autorizar esta conta"}</Button>}
      {enabled && scopeOptions && <section className="grid gap-3 rounded-md border p-3" aria-label="Concessões do Ramon">
        <h2 className="font-medium">Concessões por cliente e unidade</h2>
        <label className="grid gap-1 text-sm">Cliente
          <select className="rounded-md border bg-background p-2" value={selectedClient} onChange={event => {
            const client = scopeOptions.clients.find(item => item.id === event.target.value);
            setSelectedClient(event.target.value); setSelectedUnit(client?.units[0] || "");
          }}>{scopeOptions.clients.map(client => <option key={client.id} value={client.id}>{client.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Unidade confirmada
          <select className="rounded-md border bg-background p-2" value={selectedUnit} onChange={event => setSelectedUnit(event.target.value)}>
            {(selected?.units ?? []).map(unit => <option key={unit} value={unit}>{unit}</option>)}
          </select>
        </label>
        {selected && selectedUnit && OPERATIONS.map(operation => {
          const granted = scopeOptions.scopes.some(scope => scope.operation === operation.id
            && scope.client_id === selectedClient && scope.unit === selectedUnit && scope.enabled);
          return <div key={operation.id} className="flex items-center justify-between gap-2 text-sm">
            <span>{operation.label}: {granted ? "concedido" : "bloqueado"}</span>
            <Button size="sm" variant={granted ? "outline" : "default"} disabled={busy}
              onClick={() => void setScope(operation.id, !granted)}>{granted ? "Revogar" : "Conceder"}</Button>
          </div>;
        })}
      </section>}
      {enabled && next !== "/integracoes/ramon" && <Button asChild><Link to={next}>Continuar conexão</Link></Button>}
      {enabled && !confirmRevoke && <Button variant="outline" disabled={busy} onClick={() => setConfirmRevoke(true)}>Revogar autorização</Button>}
      {confirmRevoke && <div className="grid gap-2">
        <p className="text-sm">Bloquear imediatamente as consultas e publicações desta conta?</p>
        <Button variant="destructive" disabled={busy} onClick={() => void change(true)}>Confirmar revogação</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setConfirmRevoke(false)}>Cancelar</Button>
      </div>}
      <Button variant="ghost" disabled={busy} onClick={() => void supabase.auth.signOut()}>Sair da conta de autorização</Button>
    </div>}
    {(error || accountError) && <p role="alert" className="mt-4 text-sm text-destructive">{error || accountError}</p>}
    <Button asChild variant="link" className="mt-3"><Link to="/avisos">Voltar ao Radar</Link></Button>
  </AccountFrame>;
}
