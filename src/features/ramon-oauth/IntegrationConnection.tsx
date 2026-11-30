import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { integrationClient as supabase } from "./client";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { AccountFrame } from "./AccountFrame";
import { useIntegrationAccount } from "./useIntegrationAccount";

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
  async function change(revoke: boolean) {
    if (!user || busy || (!revoke && !sessionToken)) return;
    setBusy(true); setError("");
    const result = revoke ? await supabase.rpc("ramon_oauth_revoke") : await supabase.rpc("ramon_oauth_bind", { p_token: sessionToken ?? "" });
    setBusy(false);
    const data = result.data;
    if (result.error || !data || typeof data !== "object" || Array.isArray(data) || !data.ok) {
      setError(revoke ? "Não foi possível revogar a conexão." : "Somente um administrador verificado dos alertas pode autorizar esta conta.");
      return;
    }
    setEnabled(!revoke); setConfirmRevoke(false);
  }
  return <AccountFrame title="Conexão privada do Ramon">
    {loading || checking ? <p role="status">Conferindo autorização…</p> : !user ? <Button asChild className="w-full"><Link to={`/integracoes/login?next=${encodeURIComponent(self)}`}>Entrar na conta de autorização</Link></Button> : <div className="grid gap-4">
      <p className="break-words text-sm text-muted-foreground">{user.email}</p>
      <p role="status" className="font-medium">{enabled ? "Conta autorizada" : "Conta não autorizada"}</p>
      <p className="text-sm text-muted-foreground">Permissões: conferir clientes AC ativos e unidades confirmadas; registrar apenas alertas internos do Ramon.</p>
      {!enabled && <Button disabled={busy} onClick={() => void change(false)}>{busy ? "Autorizando…" : "Autorizar esta conta"}</Button>}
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