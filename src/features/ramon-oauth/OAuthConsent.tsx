import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { integrationClient as supabase } from "./client";
import { AccountFrame } from "./AccountFrame";
import { useIntegrationAccount } from "./useIntegrationAccount";

type Details = { client?: { name?: string; client_name?: string }; redirect_uri?: string; scope?: string; scopes?: string[]; redirect_url?: string; redirect_to?: string };
type Decision = { redirect_url?: string; redirect_to?: string };
// Local typing for the provider's beta API; no custom authorization endpoints.
const oauth = supabase.auth.oauth as unknown as {
  getAuthorizationDetails(id: string): Promise<{ data: Details | null; error: { message: string } | null }>;
  approveAuthorization(id: string): Promise<{ data: Decision | null; error: { message: string } | null }>;
  denyAuthorization(id: string): Promise<{ data: Decision | null; error: { message: string } | null }>;
};

export default function OAuthConsent() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const id = params.get("authorization_id") ?? "";
  const { user, loading, error: accountError } = useIntegrationAccount();
  const [details, setDetails] = useState<Details | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const next = window.location.pathname + window.location.search;
  useEffect(() => {
    if (!id) { setError("Esta autorização é inválida. Inicie a conexão novamente no ChatGPT."); return; }
    if (loading) return;
    if (!user) { navigate(`/integracoes/login?next=${encodeURIComponent(next)}`, { replace: true }); return; }
    let active = true;
    setDetails(null); setError("");
    void (async () => {
      const result = await oauth.getAuthorizationDetails(id);
      if (!active) return;
      if (result.error || !result.data) { setError("Esta autorização expirou ou não está disponível. Inicie a conexão novamente."); return; }
      const direct = result.data.redirect_url ?? result.data.redirect_to;
      if (direct && !result.data.client) { window.location.assign(direct); return; }
      const status = await supabase.rpc("ramon_oauth_status");
      if (!active) return;
      if (status.error) { setError("Não foi possível conferir as permissões desta conta."); return; }
      setEnabled(Boolean(status.data && typeof status.data === "object" && !Array.isArray(status.data) && status.data.enabled));
      setDetails(result.data);
    })().catch(() => { if (active) setError("Não foi possível abrir a autorização. Tente novamente."); });
    return () => { active = false; };
  }, [id, user, loading, navigate, next]);
  async function decide(approve: boolean) {
    if (busy || (approve && !enabled)) return;
    setBusy(true); setError("");
    try {
      const result = approve ? await oauth.approveAuthorization(id) : await oauth.denyAuthorization(id);
      if (result.error) { setError(approve ? "Não foi possível aprovar. Tente novamente." : "Não foi possível cancelar. Tente novamente."); setBusy(false); return; }
      const redirect = result.data?.redirect_url ?? result.data?.redirect_to;
      if (!redirect) { setError("A conexão não informou um endereço de retorno. Inicie novamente no ChatGPT."); setBusy(false); return; }
      window.location.assign(redirect);
    } catch { setError("Não foi possível concluir a autorização. Tente novamente."); setBusy(false); }
  }
  const scopes = details?.scopes ?? details?.scope?.split(" ").filter(Boolean) ?? [];
  const labels: Record<string, string> = { openid: "Identificação da conta", email: "E-mail da conta", profile: "Perfil básico da conta" };
  return <AccountFrame title={details ? `Conectar ${details.client?.name ?? details.client?.client_name ?? "aplicativo"} ao Radar Vital` : "Autorizar conexão privada"}>
    {!details && !error && <p role="status" className="text-sm">Carregando autorização…</p>}
    {details && <div className="grid gap-4">
      <p className="break-words text-sm text-muted-foreground">{user?.email}</p>
      {details.redirect_uri && <p className="break-all text-xs text-muted-foreground">Retorno: {details.redirect_uri}</p>}
      <p className="text-sm">Este aplicativo poderá conferir clientes AC ativos e unidades confirmadas e registrar os alertas internos do Ramon.</p>
      {scopes.length > 0 && <ul className="list-inside list-disc text-sm">{scopes.map((scope) => <li key={scope}>{labels[scope] ?? `Permissão adicional: ${scope}`}</li>)}</ul>}
      <p className="text-sm text-muted-foreground">Não concede acesso administrativo, às tarefas ou ao mural público. As permissões do Radar continuam valendo.</p>
      {!enabled && <><p className="text-sm text-destructive">Esta conta ainda precisa da autorização do administrador.</p><Button asChild variant="outline"><Link to={`/integracoes/ramon?next=${encodeURIComponent(next)}`}>Vincular conta ao Ramon</Link></Button></>}
      <Button disabled={busy || !enabled} onClick={() => void decide(true)}>{busy ? "Aguarde…" : "Aprovar conexão"}</Button>
      <Button variant="outline" disabled={busy} onClick={() => void decide(false)}>Cancelar conexão</Button>
      <Button variant="ghost" disabled={busy} onClick={() => void supabase.auth.signOut()}>Trocar conta</Button>
    </div>}
    {(error || accountError) && <p role="alert" className="mt-3 text-sm text-destructive">{error || accountError}</p>}
    {error && !details && <Button asChild variant="link" className="mt-3"><Link to="/integracoes/ramon">Abrir conexão do Ramon</Link></Button>}
  </AccountFrame>;
}