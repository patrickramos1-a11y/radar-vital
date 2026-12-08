import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { formatPublicNoticeDate } from "@/features/public-notices/notices";
import { supabase } from "@/integrations/supabase/client";
import {
  categoryLabel, groupAlerts, hasProgress, matchesAlert, uniqueAlerts,
  type Alert, type Progress, type ProgressAction,
} from "./mural";

type Feed = { isAdmin: boolean; alerts: Alert[] };
type ProgressRequest = { id: string; action: ProgressAction; token: string };

const alertQueryKey = (token: string | null) => ["team-client-alerts", token] as const;
const REASON_LABEL: Record<string, string> = { client_not_confirmed: "Cliente não confirmado", unit_not_confirmed: "Unidade não confirmada" };
const PROGRESS_SUCCESS: Record<ProgressAction, string> = {
  read: "Alerta marcado como lido para você.",
  unread: "Alerta marcado como não lido para você.",
  pin: "Alerta fixado no mural da equipe.",
  unpin: "Alerta desafixado.",
  complete: "Alerta concluído. Ele continua disponível em Concluídos.",
  reopen: "Alerta reaberto para a equipe.",
};

// Uses the same verified PIN session as the rest of Radar. Visibility and
// write permissions are enforced server-side, not by these controls.
export function TeamAlerts() {
  const { sessionToken } = useAuth();
  const qc = useQueryClient();
  const [client, setClient] = useState("");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: alertQueryKey(sessionToken),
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
    onSuccess: () => qc.invalidateQueries({ queryKey: alertQueryKey(sessionToken), exact: true }),
  });
  const progress = useMutation({
    mutationFn: async ({ id, action, token }: ProgressRequest): Promise<Progress> => {
      const { data, error } = await supabase.rpc("radar_team_client_alerts_progress", {
        p_token: token, p_alert_id: id, p_action: action,
      });
      if (error) throw error;
      const result = data as (Partial<Progress> & { ok?: boolean }) | null;
      if (!result?.ok || !hasProgress(result)) throw new Error("progress");
      return { read_at: result.read_at, pinned_at: result.pinned_at, completed_at: result.completed_at };
    },
    onSuccess: async (state, { id, token }) => {
      const key = alertQueryKey(token);
      await qc.cancelQueries({ queryKey: key, exact: true });
      qc.setQueryData<Feed>(key, (feed) => feed && ({
        ...feed,
        alerts: feed.alerts.map((a) => a.id === id ? { ...a, ...state } : a),
      }));
      await qc.invalidateQueries({ queryKey: key, exact: true });
    },
  });

  const feed = query.data;
  if (feed) {
    const all = uniqueAlerts(feed.alerts).filter((a) => a.review_state === "published" || feed.isAdmin);
    const clients = [...new Set(all.map((a) => a.client_name))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    const visibleClient = clients.includes(client) ? client : "";
    const matching = all.filter((a) => (!visibleClient || a.client_name === visibleClient) && matchesAlert(a, search));
    const counts = new Map<string, number>();
    for (const a of matching) {
      const label = categoryLabel(a.alert_type);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const categories = [...counts].sort(([a], [b]) => a.localeCompare(b, "pt-BR"));
    const visibleCategory = counts.has(category) ? category : "";
    const groups = groupAlerts(matching.filter((a) => !visibleCategory || categoryLabel(a.alert_type) === visibleCategory), feed.isAdmin);
    const hasMatches = Object.values(groups).some((alerts) => alerts.length > 0);
    const enabled = all.some((a) => a.review_state === "published" && hasProgress(a));
    const event = progress.variables?.token === sessionToken ? progress.variables : undefined;
    const isSaving = !!event && progress.isPending;
    const run = (id: string, action: ProgressAction) => {
      if (sessionToken && !isSaving) progress.mutate({ id, action, token: sessionToken });
    };

    const card = (a: Alert) => {
      const hasState = a.review_state === "published" && hasProgress(a);
      const canUpdate = !!sessionToken && hasState && a.can_update_progress !== false;
      return <li key={a.id} className={a.pinned_at && !a.completed_at
        ? "rounded-xl border border-primary/40 bg-card p-4 text-card-foreground sm:p-5"
        : "rounded-xl border bg-card p-4 text-card-foreground sm:p-5"}>
        <p className="break-words text-sm font-medium text-muted-foreground">
          {a.client_name} · {a.unit} · {categoryLabel(a.alert_type)}
        </p>
        <h3 className="my-1 break-words font-semibold">{a.event_kind.replace(/_/g, " ")}</h3>
        <div className="flex flex-wrap gap-2">
          <Badge variant="secondary">{a.status}</Badge>
          {!a.completed_at && a.notify && !a.is_historical && !a.read_at && <Badge>Novo</Badge>}
          {hasState && a.pinned_at && !a.completed_at && <Badge variant="outline">Fixado para a equipe</Badge>}
          {hasState && a.completed_at && <Badge variant="outline">Concluído</Badge>}
          {hasState && !a.completed_at && <Badge variant="outline">{a.read_at ? "Lido por você" : "Não lido"}</Badge>}
          {a.review_state === "in_review" && <Badge variant="outline">{REASON_LABEL[a.review_reason ?? ""] ?? "Em revisão"}</Badge>}
        </div>
        <p className="mt-2 text-sm">Data original: <time dateTime={a.original_date}>{formatPublicNoticeDate(a.original_date)}</time></p>
        {a.proven_deadline && <p className="text-sm">Prazo comprovado: <time dateTime={a.proven_deadline}>{formatPublicNoticeDate(a.proven_deadline)}</time>{a.deadline_evidence ? ` (${a.deadline_evidence})` : ""}</p>}
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">{a.summary}</p>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm"><strong>Próximo passo:</strong> {a.next_step}</p>
        {canUpdate && <div className="mt-3 flex flex-wrap gap-2">
          {!a.completed_at && <>
            <Button type="button" size="sm" variant="outline" disabled={isSaving} onClick={() => run(a.id, a.read_at ? "unread" : "read")}>
              {a.read_at ? "Marcar como não lido" : "Marcar como lido"}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={isSaving} onClick={() => run(a.id, a.pinned_at ? "unpin" : "pin")}>
              {a.pinned_at ? "Desafixar" : "Fixar"}
            </Button>
          </>}
          <Button type="button" size="sm" variant={a.completed_at ? "outline" : "secondary"} disabled={isSaving} onClick={() => run(a.id, a.completed_at ? "reopen" : "complete")}>
            {a.completed_at ? "Reabrir" : "Marcar como concluído"}
          </Button>
        </div>}
        {feed.isAdmin && a.review_state === "in_review" && <div className="mt-3 flex flex-wrap gap-2">
          {a.review_reason === "unit_not_confirmed" && <Button type="button" size="sm" disabled={review.isPending} onClick={() => {
            if (window.confirm(`Confirmar que “${a.unit}” é uma filial/instalação de ${a.client_name} e publicar este alerta?`)) review.mutate({ id: a.id, action: "confirm_unit" });
          }}>Confirmar unidade</Button>}
          <Button type="button" size="sm" variant="outline" disabled={review.isPending} onClick={() => review.mutate({ id: a.id, action: "discard" })}>Descartar</Button>
        </div>}
      </li>;
    };

    const group = (title: string, alerts: Alert[], collapsible = false) => {
      if (!alerts.length) return null;
      const label = `${title} (${alerts.length})`;
      const list = <ul className="grid gap-3">{alerts.map(card)}</ul>;
      if (collapsible) return <details className="rounded-xl border p-3">
        <summary className="cursor-pointer font-semibold">{label}</summary>
        <div className="mt-3">{list}</div>
      </details>;
      return <section className="grid gap-2">
        <h2 className="font-semibold">{label}</h2>
        {list}
      </section>;
    };

    return <section className="grid gap-4" aria-label="Mural interno de alertas de clientes">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 text-sm font-medium" htmlFor="team-alert-client">Cliente
          <select id="team-alert-client" className="min-w-0 rounded-md border bg-background p-2" value={visibleClient} onChange={(e) => setClient(e.target.value)}>
            <option value="">Todos os clientes</option>
            {clients.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-sm font-medium" htmlFor="team-alert-search">Buscar no mural
          <Input id="team-alert-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Empresa, unidade, assunto ou prazo" />
        </label>
      </div>
      {categories.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por categoria">
        <Button type="button" size="sm" variant={visibleCategory ? "outline" : "secondary"} aria-pressed={!visibleCategory} onClick={() => setCategory("")}>
          Todas ({matching.length})
        </Button>
        {categories.map(([label, count]) => <Button
          key={label} type="button" size="sm" variant={visibleCategory === label ? "secondary" : "outline"}
          aria-pressed={visibleCategory === label} onClick={() => setCategory(label)}
        >{label} ({count})</Button>)}
      </div>}
      {enabled && <p className="text-xs text-muted-foreground">A leitura é só sua. Fixar ou concluir altera o mural para a equipe.</p>}
      {review.isError && <p role="alert" className="text-sm">Não foi possível atualizar a revisão. Tente novamente.</p>}
      {event && progress.isError && <p role="alert" className="text-sm">Não foi possível alterar o alerta. Atualize o mural e tente novamente.</p>}
      <p className="sr-only" role="status">{isSaving ? "Salvando alteração…" : event && progress.isSuccess ? PROGRESS_SUCCESS[event.action] : ""}</p>
      {!hasMatches && <p className="rounded-xl border p-4 text-sm text-muted-foreground">Nenhum alerta interno nesta visão.</p>}
      {group("Fixados", groups.pinned)}
      {group("Em revisão", groups.review)}
      {group("Não lidos", groups.unread)}
      {group(enabled ? "Em andamento" : "Alertas em aberto", groups.open)}
      {group("Concluídos", groups.completed, !search.trim())}
      {group("Histórico de publicações", groups.historical, !search.trim())}
    </section>;
  }
  if (query.isLoading) return <p role="status">Carregando alertas…</p>;
  return <div className="space-y-3">
    <p role="status">Os alertas de clientes estão temporariamente indisponíveis.</p>
    <Button type="button" variant="outline" onClick={() => void query.refetch()}>Tentar novamente</Button>
  </div>;
}
