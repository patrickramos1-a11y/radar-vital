import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

type Person = { collaborator_id: string; name: string; has_pin: boolean; blocked: boolean };

export function PinManagerDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { sessionToken, currentUser } = useAuth();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [enrollment, setEnrollment] = useState<{ name: string; code: string } | null>(null);

  const load = useCallback(async () => {
    if (!sessionToken) return;
    const { data } = await supabase.rpc("radar_team_pin_status", { p_token: sessionToken });
    const result = data as { ok?: boolean; people?: Person[] } | null;
    setPeople(result?.ok ? result.people ?? [] : []);
  }, [sessionToken]);

  useEffect(() => { if (open) void load(); }, [open, load]);

  async function reset(person: Person) {
    if (!sessionToken || !window.confirm(`Emitir um código de primeiro acesso para ${person.name}? O PIN atual será apagado e as sessões serão encerradas.`)) return;
    setBusy(person.collaborator_id);
    const { data } = await supabase.rpc("radar_team_pin_issue_enrollment", { p_token: sessionToken, p_collaborator: person.collaborator_id });
    setBusy(null);
    const result = data as { ok?: boolean; code?: string } | null;
    if (result?.ok && result.code) { setEnrollment({ name: person.name, code: result.code }); toast.success(`Código emitido para ${person.name}.`); void load(); }
    else toast.error("Não foi possível redefinir o PIN.");
  }

  return (
    <Dialog open={open} onOpenChange={value => { if (!value) setEnrollment(null); onOpenChange(value); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>PINs da equipe</DialogTitle>
          <DialogDescription>Emita um código e entregue-o à pessoa em canal privado. Ele vale por 48 horas e só pode ser usado uma vez.</DialogDescription>
        </DialogHeader>
        {enrollment && <div className="rounded-lg border bg-muted p-3 text-sm" role="status">
          <p>Código de {enrollment.name} (exibido apenas agora):</p>
          <code className="mt-1 block break-all select-all font-mono text-xs">{enrollment.code}</code>
        </div>}
        {people === null ? <p className="text-sm text-muted-foreground">Carregando…</p> : (
          <ul className="grid gap-2">
            {people.map((p) => (
              <li key={p.collaborator_id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.blocked ? "Bloqueado por tentativas" : p.has_pin ? "PIN criado" : "Ainda sem PIN"}</p>
                </div>
                <Button size="sm" variant="outline" disabled={Boolean(busy)}
                  onClick={() => void reset(p)}>{p.collaborator_id === currentUser?.id ? "Emitir o meu código" : "Emitir código"}</Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
