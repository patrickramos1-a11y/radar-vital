import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Lock } from "@/components/icones";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { isValidPinFormat, isWeakPin } from "./pinRules";

const messages = {
  wrong: "PIN incorreto. Depois de 5 tentativas erradas o perfil fica bloqueado por 15 minutos.",
  weak: "Escolha um PIN menos óbvio (sem números repetidos ou em sequência).",
  blocked: "Perfil bloqueado por excesso de tentativas. Tente de novo em 15 minutos.",
  error: "Não foi possível conectar ao Radar. Tente novamente.",
};

function PinLogin() {
  const { loginProfiles, signIn } = useAuth();
  const [person, setPerson] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [first, setFirst] = useState(false);
  const [canCreate, setCanCreate] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setCanCreate(false);
    setFirst(false);
    setCode("");
    if (!person) return;
    let active = true;
    void supabase.rpc("radar_team_pin_enrollment_state", { p_collaborator: person }).then(({ data, error }) => {
      if (active && !error) setCanCreate(Boolean((data as { can_create?: boolean } | null)?.can_create));
    });
    return () => { active = false; };
  }, [person]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!isValidPinFormat(pin)) return setError("O PIN deve ter de 4 a 8 números.");
    if (first && pin.length < 6) return setError("O novo PIN deve ter de 6 a 8 números.");
    if (first && pin !== confirm) return setError("Os dois PINs precisam ser iguais.");
    if (first && isWeakPin(pin)) return setError(messages.weak);
    if (first && !/^[0-9a-f]{48}$/.test(code)) return setError("Informe o código de primeiro acesso recebido do administrador.");
    setBusy(true);
    const result = await signIn(person, pin, first ? code : undefined);
    setBusy(false);
    if (result !== "ok") {
      setError(first && result === "wrong" ? "Código inválido ou expirado. Peça um novo ao administrador." : messages[result]);
      setPin(""); setConfirm("");
    }
  }

  const digits = (value: string) => value.replace(/\D/g, "").slice(0, 8);

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <section className="w-full max-w-sm rounded-2xl border bg-card p-6 text-card-foreground shadow-lg sm:p-8">
        <img src="/ramos/marca/ramos-logo-horizontal.svg" alt="Ramos Engenharia" className="mx-auto mb-6 h-9" />
        <h1 className="flex items-center justify-center gap-2 text-xl font-semibold"><Lock className="size-5" /> Entrar no Radar</h1>
        <p className="mt-1 text-center text-sm text-muted-foreground">Escolha seu perfil e digite seu PIN.</p>
        <form className="mt-6 grid gap-4" onSubmit={submit}>
          <div className="grid gap-2">
            <span className="text-sm font-medium">Quem está entrando?</span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Perfil">
              {loginProfiles.map((p) => (
                <button key={p.id} type="button" role="radio" aria-label={p.name} aria-checked={person === p.id} disabled={busy}
                  onClick={() => { setPerson(p.id); setCanCreate(false); setFirst(false); setCode(""); setPin(""); setConfirm(""); setError(""); }}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-medium transition ${person === p.id ? "border-primary bg-primary/10 ring-2 ring-primary/40" : "hover:bg-secondary/60"}`}>
                  <span className="grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: p.color }}>{p.initials}</span>
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
          {person && <>
            {canCreate && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={first} disabled={busy} onChange={(e) => { setFirst(e.target.checked); setPin(""); setConfirm(""); setError(""); }} />
              Primeiro acesso (criar meu PIN)
            </label>}
            <label className="grid gap-1 text-sm font-medium">{first ? "Crie seu PIN (6 a 8 números)" : "PIN"}
              <Input type="password" inputMode="numeric" autoFocus value={pin} maxLength={8} disabled={busy}
                autoComplete={first ? "new-password" : "current-password"} onChange={(e) => setPin(digits(e.target.value))}
                className="text-center text-2xl tracking-[0.4em]" />
            </label>
            {first && <label className="grid gap-1 text-sm font-medium">Confirme o PIN
              <Input type="password" inputMode="numeric" value={confirm} maxLength={8} disabled={busy} autoComplete="new-password"
                onChange={(e) => setConfirm(digits(e.target.value))} className="text-center text-2xl tracking-[0.4em]" />
            </label>}
            {first && <label className="grid gap-1 text-sm font-medium">Código de primeiro acesso
              <Input value={code} onChange={(e) => setCode(e.target.value.trim().toLowerCase())} autoComplete="off" maxLength={48} disabled={busy} />
            </label>}
            <Button type="submit" size="lg" disabled={busy || pin.length < 4}>{busy ? "Entrando…" : first ? "Criar PIN e entrar" : "Entrar"}</Button>
            {!first && <p className="text-center text-xs text-muted-foreground">Esqueceu o PIN? Peça ao administrador para redefinir.</p>}
          </>}
          {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
        </form>
      </section>
    </main>
  );
}

export function PinGate({ children }: { children: ReactNode }) {
  const { currentUser, loading } = useAuth();
  if (loading) return <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">Verificando acesso…</div>;
  if (!currentUser) return <PinLogin />;
  return <>{children}</>;
}
