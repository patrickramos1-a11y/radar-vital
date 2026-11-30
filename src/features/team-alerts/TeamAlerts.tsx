import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { formatPublicNoticeDate } from "@/features/public-notices/notices";

type Alert = {
  external_key: string; client_name: string; category: string; title: string; summary: string;
  next_step: string; state: string; date_on: string | null; date_kind: string | null;
};
type Feed = { name: string; alerts: Alert[] };

// Uses the same PIN session as the rest of the Radar.
export function TeamAlerts() {
  const { sessionToken } = useAuth();
  const [client, setClient] = useState("");
  const query = useQuery({
    queryKey: ["team-alerts", sessionToken],
    enabled: !!sessionToken,
    queryFn: async (): Promise<Feed> => {
      const { data, error } = await supabase.rpc("radar_team_alerts_read", { p_token: sessionToken! });
      if (error) throw error;
      const feed = data as { ok?: boolean; name?: string; alerts?: Alert[] } | null;
      if (!feed?.ok) throw new Error("session");
      return { name: feed.name ?? "", alerts: feed.alerts ?? [] };
    },
  });
  const feed = query.data;

  if (feed) {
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
  if (query.isLoading) return <p role="status">Carregando alertas…</p>;
  return <div className="space-y-3">
    <p role="status">Os alertas de clientes estão temporariamente indisponíveis.</p>
    <Button type="button" variant="outline" onClick={() => void query.refetch()}>Tentar novamente</Button>
  </div>;
}
