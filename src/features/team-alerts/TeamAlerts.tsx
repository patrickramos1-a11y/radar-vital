import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { formatPublicNoticeDate } from "@/features/public-notices/notices";

type Alert = {
  id: string; client_name: string; unit: string; alert_type: string; event_kind: string; summary: string;
  original_date: string; status: string; proven_deadline: string | null; deadline_evidence: string | null;
  next_step: string; review_state: "published" | "in_review"; review_reason: string | null;
  is_historical: boolean; notify: boolean;
};
type Feed = { isAdmin: boolean; alerts: Alert[] };

const TYPE_LABEL: Record<string, string> = { notificacao: "Notificação", vistoria: "Vistoria", protocolo: "Protocolo", emissao: "Emissão", auto_infracao: "Auto de infração" };
const REASON_LABEL: Record<string, string> = { client_not_confirmed: "Cliente não confirmado", unit_not_confirmed: "Unidade não confirmada" };

// Uses the same PIN session as the rest of the Radar. Visibility is decided in the database.
export function TeamAlerts() {
  const { sessionToken } = useAuth();
  const qc = useQueryClient();
  const [client, setClient] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const query = useQuery({
    queryKey: ["team-client-alerts", sessionToken],
    enabled: !!sessionToken,
    queryFn: async (): Promise<Feed> => {
      if (!sessionToken) throw new Error("session");
      const { data, error } = await supabase.rpc("radar_team_client_alerts_read", { p_token: sessionToken });
      if (error) throw error;
      const feed = data as { ok?: boolean; is_admin?: boolean; alerts?: Alert[] } | null;
      if (!feed?.ok) throw new Error("session");
      return { isAdmin: !!feed.is_admin, alerts: feed.alerts ?? [] };
    },
  });
  const review = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "confirm_unit" | "discard" }) => {
      if (!sessionToken) throw new Error("session");
      const { data, error } = await supabase.rpc("radar_team_client_alert_review", { p_token: sessionToken, p_id: id, p_action: action });
      if (error) throw error;
      if (!(data as { ok?: boolean })?.ok) throw new Error("review");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["team-client-alerts"] }),
  });
  const feed = query.data;

  if (feed) {
    const clients = Array.from(new Set(feed.alerts.map((a) => a.client_name))).sort((a, b) => a.localeCompare(b, "pt-BR"));
    const byClient = feed.alerts.filter((a) => !client || a.client_name === client);
    const pending = byClient.filter((a) => a.review_state === "in_review");
    const current = byClient.filter((a) => a.review_state === "published" && !a.is_historical);
    const history = byClient.filter((a) => a.review_state === "published" && a.is_historical);
    const card = (a: Alert) => <li key={a.id} className="rounded-xl border bg-card p-5 text-card-foreground">
      <p className="text-sm font-medium text-muted-foreground">{a.client_name} · {a.unit} · {TYPE_LABEL[a.alert_type] ?? a.alert_type}</p>
      <h3 className="my-1 break-words font-semibold">{a.event_kind.replace(/_/g, " ")}</h3>
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">{a.status}</Badge>
        {a.notify && !a.is_historical && <Badge>Novo</Badge>}
        {a.review_state === "in_review" && <Badge variant="outline">{REASON_LABEL[a.review_reason ?? ""] ?? "Em revisão"}</Badge>}
      </div>
      <p className="mt-2 text-sm">Data original: <time dateTime={a.original_date}>{formatPublicNoticeDate(a.original_date)}</time></p>
      {a.proven_deadline && <p className="text-sm">Prazo comprovado: <time dateTime={a.proven_deadline}>{formatPublicNoticeDate(a.proven_deadline)}</time>{a.deadline_evidence ? ` (${a.deadline_evidence})` : ""}</p>}
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{a.summary}</p>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm"><strong>Próximo passo:</strong> {a.next_step}</p>
      {feed.isAdmin && a.review_state === "in_review" && <div className="mt-3 flex gap-2">
        {a.review_reason === "unit_not_confirmed" && <Button size="sm" disabled={review.isPending} onClick={() => {
          if (window.confirm(`Confirmar que “${a.unit}” é uma filial/instalação de ${a.client_name} e publicar este alerta?`)) review.mutate({ id: a.id, action: "confirm_unit" });
        }}>Confirmar unidade</Button>}
        <Button size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate({ id: a.id, action: "discard" })}>Descartar</Button>
      </div>}
    </li>;
    return <section className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1 text-sm font-medium" htmlFor="team-alert-client">Cliente
          <select id="team-alert-client" className="min-w-52 rounded-md border bg-background p-2" value={client} onChange={(e) => setClient(e.target.value)}>
            <option value="">Todos os clientes</option>
            {clients.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      {feed.isAdmin && pending.length > 0 && <div className="grid gap-2">
        <h2 className="font-semibold">Em revisão ({pending.length})</h2>
        <ul className="grid gap-3">{pending.map(card)}</ul>
      </div>}
      {review.isError && <p role="alert">Não foi possível atualizar o alerta. Tente novamente.</p>}
      {current.length === 0 && <p className="rounded-xl border p-4 text-sm text-muted-foreground">Nenhum alerta interno nesta visão.</p>}
      <ul className="grid gap-3">{current.map(card)}</ul>
      {history.length > 0 && <div className="grid gap-2">
        <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? "Ocultar histórico" : `Ver histórico (${history.length})`}
        </Button>
        {showHistory && <ul className="grid gap-3 opacity-80">{history.map(card)}</ul>}
      </div>}
    </section>;
  }
  if (query.isLoading) return <p role="status">Carregando alertas…</p>;
  return <div className="space-y-3">
    <p role="status">Os alertas de clientes estão temporariamente indisponíveis.</p>
    <Button type="button" variant="outline" onClick={() => void query.refetch()}>Tentar novamente</Button>
  </div>;
}
