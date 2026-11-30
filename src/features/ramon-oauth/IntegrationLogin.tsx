import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase as operationalClient } from "@/integrations/supabase/client";
import { integrationClient as supabase } from "./client";
import { lovable } from "@/integrations/lovable";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { AccountFrame } from "./AccountFrame";
import { useIntegrationAccount } from "./useIntegrationAccount";

export default function IntegrationLogin() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading, error: accountError } = useIntegrationAccount();
  const next = oauthReturnPath(params.get("next") ?? sessionStorage.getItem("ramon_oauth_next") ?? "/integracoes/ramon");
  const [mode, setMode] = useState<"login" | "signup" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (loading || !user) return;
    sessionStorage.removeItem("ramon_oauth_next");
    navigate(next, { replace: true });
  }, [user, loading, navigate, next]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(""); setMessage("");
    if (mode === "signup" && password !== confirmation) return setError("As senhas precisam ser iguais.");
    setBusy(true);
    try {
      if (mode === "forgot") {
        const result = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/integracoes/reset-password` });
        if (result.error) throw result.error;
        setMessage("Se essa conta existir, você receberá um e-mail para redefinir a senha.");
      } else if (mode === "signup") {
        const result = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: new URL(next, window.location.origin).href } });
        if (result.error) throw result.error;
        if (!result.data.session) setMessage("Confirme seu e-mail para continuar a autorização. Depois volte à conexão do Ramon.");
      } else {
        const result = await supabase.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
        const verified = await supabase.auth.getUser();
        if (verified.error || !verified.data.user) throw new Error("verification_failed");
        navigate(next, { replace: true });
      }
    } catch {
      setError(mode === "login" ? "Não foi possível entrar. Confira o e-mail, a senha e a confirmação do e-mail." : "Não foi possível concluir. Confira os dados e tente novamente.");
    } finally { setBusy(false); }
  }

  async function social(provider: "google" | "lovable") {
    if (busy) return;
    setBusy(true); setError("");
    sessionStorage.setItem("ramon_oauth_next", next);
    const callback = new URL("/integracoes/login", window.location.origin);
    callback.searchParams.set("next", next);
    try {
      const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: callback.href });
      if (result.error) { setError("Não foi possível entrar com esse serviço. Tente novamente."); setBusy(false); }
      else if (!result.redirected) {
        const { data } = await operationalClient.auth.getSession();
        if (!data.session) throw new Error("missing_provider_session");
        const transferred = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
        if (transferred.error) throw transferred.error;
        // Reload clears the non-persisted operational client's transient account.
        window.location.assign(callback.href);
      }
    } catch { setError("Não foi possível entrar com esse serviço. Tente novamente."); setBusy(false); }
  }

  return <AccountFrame title={mode === "signup" ? "Criar conta de autorização" : mode === "forgot" ? "Recuperar senha" : "Entrar para conectar o Ramon"}>
    <form onSubmit={submit} className="grid gap-4">
      <label className="grid gap-1 text-sm font-medium">E-mail<Input type="email" required autoComplete="email" value={email} disabled={busy} onChange={(event) => setEmail(event.target.value)} /></label>
      {mode !== "forgot" && <label className="grid gap-1 text-sm font-medium">Senha<Input type="password" required minLength={mode === "signup" ? 8 : undefined} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} /></label>}
      {mode === "signup" && <label className="grid gap-1 text-sm font-medium">Confirmar senha<Input type="password" required minLength={8} autoComplete="new-password" value={confirmation} disabled={busy} onChange={(event) => setConfirmation(event.target.value)} /></label>}
      <Button type="submit" disabled={busy || loading}>{busy ? "Aguarde…" : mode === "signup" ? "Criar conta" : mode === "forgot" ? "Enviar recuperação" : "Entrar"}</Button>
    </form>
    {mode !== "forgot" && <div className="mt-4 grid gap-2">
      <Button variant="outline" disabled={busy || loading} onClick={() => void social("google")}>Entrar com Google</Button>
      <Button variant="outline" disabled={busy || loading} onClick={() => void social("lovable")}>Entrar com Lovable</Button>
    </div>}
    <div className="mt-3 flex flex-wrap gap-1">
      <Button variant="link" disabled={busy} onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); setMessage(""); }}>{mode === "signup" ? "Já tenho conta" : "Criar conta"}</Button>
      <Button variant="link" disabled={busy} onClick={() => { setMode(mode === "forgot" ? "login" : "forgot"); setError(""); setMessage(""); }}>{mode === "forgot" ? "Voltar à entrada" : "Esqueci a senha"}</Button>
    </div>
    {(error || accountError) && <p role="alert" className="mt-3 text-sm text-destructive">{error || accountError}</p>}
    {message && <p role="status" className="mt-3 text-sm text-muted-foreground">{message}</p>}
  </AccountFrame>;
}