import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { integrationClient as supabase } from "./client";
import { AccountFrame } from "./AccountFrame";

const arrivedFromRecovery = window.location.hash.includes("type=recovery");

export default function IntegrationResetPassword() {
  const [valid, setValid] = useState(arrivedFromRecovery || sessionStorage.getItem("ramon_password_recovery") === "true");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (arrivedFromRecovery) sessionStorage.setItem("ramon_password_recovery", "true");
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") { setValid(true); sessionStorage.setItem("ramon_password_recovery", "true"); }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setError("");
    if (password !== confirm) return setError("As senhas precisam ser iguais.");
    setBusy(true);
    const verified = await supabase.auth.getUser();
    if (verified.error || !verified.data.user) { setError("O link expirou. Solicite uma nova recuperação."); setBusy(false); return; }
    const result = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (result.error) return setError("Não foi possível redefinir a senha. Solicite um novo link ou escolha outra senha.");
    sessionStorage.removeItem("ramon_password_recovery"); setDone(true);
  }
  return <AccountFrame title="Redefinir senha da conexão">
    {done ? <p role="status" className="text-sm">Senha redefinida.</p> : valid ? <form onSubmit={submit} className="grid gap-4">
      <label className="grid gap-1 text-sm font-medium">Nova senha<Input type="password" minLength={8} required autoComplete="new-password" value={password} disabled={busy} onChange={(event) => setPassword(event.target.value)} /></label>
      <label className="grid gap-1 text-sm font-medium">Confirmar senha<Input type="password" minLength={8} required autoComplete="new-password" value={confirm} disabled={busy} onChange={(event) => setConfirm(event.target.value)} /></label>
      <Button disabled={busy}>{busy ? "Salvando…" : "Salvar nova senha"}</Button>
    </form> : <p role="alert" className="text-sm text-destructive">Abra o link recebido por e-mail para redefinir sua senha.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    <Button asChild variant="link" className="mt-3"><Link to="/integracoes/login">Voltar à entrada</Link></Button>
  </AccountFrame>;
}