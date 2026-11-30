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

  const load = useCallback(async () => {
    if (!sessionToken) return;
    const { data } = await supabase.rpc("radar_team_pin_status", { p_token: sessionToken });
    const result = data as { ok?: boolean; people?: Person[] } | null;
    setPeople(result?.ok ? result.people ?? [] : []);
  }, [sessionToken]);

  useEffect(() => { if (open) void load(); }, [open, load]);

  async function reset(person: Person) {
    if (!sessionToken || !window.confirm(`Apagar o PIN de ${person.name}? A pessoa criará um novo no próximo acesso.`)) return;
    setBusy(person.collaborator_id);
    const { data } = await supabase.rpc("radar_team_pin_reset", { p_token: sessionToken, p_collaborator: person.collaborator_id });
    setBusy(null);
    if ((data as { ok?: boolean } | null)?.ok) { toast.success(`PIN de ${person.name} redefinido.`); void load(); }
    else toast.error("Não foi possível redefinir o PIN.");
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>PINs da equipe</DialogTitle>
          <DialogDescription>Redefina o PIN de quem esqueceu. A pessoa marca “Primeiro acesso” e cria um novo.</DialogDescription>
        </DialogHeader>
        {people === null ? <p className="text-sm text-muted-foreground">Carregando…</p> : (
          <ul className="grid gap-2">
            {people.map((p) => (
              <li key={p.collaborator_id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
                <div>
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{p.blocked ? "Bloqueado por tentativas" : p.has_pin ? "PIN criado" : "Ainda sem PIN"}</p>
                </div>
                <Button size="sm" variant="outline" disabled={!p.has_pin || busy === p.collaborator_id}
                  onClick={() => void reset(p)}>{p.collaborator_id === currentUser?.id ? "Redefinir o meu" : "Redefinir PIN"}</Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
