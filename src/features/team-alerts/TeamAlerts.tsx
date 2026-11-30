import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { formatPublicNoticeDate } from "@/features/public-notices/notices";

type Alert = {
  id: string; client_name: string; unit: string; process_ref: string; alert_type: string;
  event_kind: string; summary: string; original_date: string; status: string;
  proven_deadline: string | null; deadline_evidence: string | null; next_step: string;
  review_state: "published" | "in_review"; review_reason: string | null;
  is_historical: boolean; read_at: string | null;
};
const TYPES = [
  ["vistoria", "Vistorias", "Vistoria"],
  ["notificacao", "Notificações", "Notificação"],
  ["auto_infracao", "Autos de infração", "Auto de infração"],
  ["protocolo", "Protocolos", "Protocolo"],
  ["emissao", "Emissões", "Emissão"],
] as const;
type Kind = typeof TYPES[number][0];
type Pane = "unread" | "history" | "review";
type Feed = { ok: boolean; is_admin: boolean; review_count: number; counts: Partial<Record<Kind, number>>; total: number; alerts: Alert[] };
const REASON: Record<string, string> = { client_not_confirmed: "Cliente não confirmado", unit_not_confirmed: "Unidade não confirmada" };
const EMPTY = { search: "", kind: "", from: "", to: "" };
const PAGE = 30;

// Narrow contract for the two new RPCs until the project types are regenerated.
type RpcResult = PromiseLike<{ data: unknown; error: unknown }>;
interface AlertRpc {
  rpc(name: "radar_team_alert_inbox", args: {
    p_token: string; p_view: Pane; p_kind: string | null; p_search: string | null;
    p_from: string | null; p_to: string | null; p_offset: number;
  }): RpcResult;
  rpc(name: "radar_team_alert_mark_read", args: { p_token: string; p_id: string; p_read: boolean }): RpcResult;
}
const alertRpc = supabase as unknown as AlertRpc;

export function TeamAlerts() {
  const { sessionToken } = useAuth();
  // Remount on session changes so an undo/filter from one profile cannot carry into another.
  return sessionToken ? <AlertInbox key={sessionToken} token={sessionToken} /> : null;
}

function AlertInbox({ token }: { token: string }) {
  const qc = useQueryClient();
  const [pane, setPane] = useState<Pane>("unread");
  const [kind, setKind] = useState<Kind | "">("");
  const [offset, setOffset] = useState(0);
  const [draft, setDraft] = useState(EMPTY);
  const [filters, setFilters] = useState(EMPTY);
  const [undo, setUndo] = useState<string | null>(null);
  const baseKey = ["team-alert-inbox", token];
  const filter = pane === "history" ? filters : EMPTY;
  const query = useQuery({
    queryKey: [...baseKey, pane, kind, filter, offset],
    queryFn: async (): Promise<Feed> => {
      const { data, error } = await alertRpc.rpc("radar_team_alert_inbox", {
        p_token: token, p_view: pane, p_kind: (pane === "unread" ? kind : filter.kind) || null,
        p_search: filter.search || null, p_from: filter.from || null, p_to: filter.to || null,
        p_offset: offset,
      });
      if (error || !(data as { ok?: boolean } | null)?.ok) throw error ?? new Error("inbox");
      return data as unknown as Feed;
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: baseKey });
  const receipt = useMutation({
    mutationFn: async ({ id, read }: { id: string; read: boolean }) => {
      const { data, error } = await alertRpc.rpc("radar_team_alert_mark_read", { p_token: token, p_id: id, p_read: read });
      if (error || !(data as { ok?: boolean } | null)?.ok) throw error ?? new Error("receipt");
    },
    onSuccess: async (_, { id, read }) => {
      setUndo(read ? id : null);
      await refresh();
    },
  });
  const review = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "confirm_unit" | "discard" }) => {
      const { data, error } = await supabase.rpc("radar_team_client_alert_review", { p_token: token, p_id: id, p_action: action });
      if (error || !(data as { ok?: boolean } | null)?.ok) throw error ?? new Error("review");
    },
    onSuccess: refresh,
  });
  const feed = query.data;
  useEffect(() => {
    if (pane === "unread" && kind && feed && !feed.counts[kind]) {
      setKind("");
      setOffset(0);
    } else if (feed && offset >= feed.total && offset > 0) {
      setOffset(Math.max(0, Math.ceil(feed.total / PAGE - 1) * PAGE));
    }
  }, [feed, kind, offset, pane]);
  const changePane = (p: Pane) => {
    setPane(p);
    setKind("");
    setOffset(0);
  };
  const dateError = !!draft.from && !!draft.to && draft.from > draft.to;
  const card = (a: Alert) => <li key={a.id} className="rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
    <p className="break-words text-sm font-medium text-muted-foreground">
      {a.client_name} · {a.unit} · {TYPES.find(([k]) => k === a.alert_type)?.[2] ?? a.alert_type}
    </p>
    <h3 className="my-1 break-words font-semibold">{a.event_kind.replace(/_/g, " ")}</h3>
    <div className="flex flex-wrap gap-2">
      <Badge variant="secondary">{a.status}</Badge>
      {pane === "unread" && <Badge>Novo</Badge>}
      {pane === "history" && a.read_at && <Badge variant="outline">Lido</Badge>}
      {pane === "review" && <Badge variant="outline">{REASON[a.review_reason ?? ""] ?? "Em revisão"}</Badge>}
    </div>
    <p className="mt-2 break-words text-sm">Processo: {a.process_ref}</p>
    <p className="text-sm">Data original: <time dateTime={a.original_date}>{formatPublicNoticeDate(a.original_date)}</time></p>
    {a.proven_deadline && <p className="text-sm">Prazo comprovado: <time dateTime={a.proven_deadline}>{formatPublicNoticeDate(a.proven_deadline)}</time>{a.deadline_evidence ? ` (${a.deadline_evidence})` : ""}</p>}
    <p className="mt-2 whitespace-pre-wrap break-words text-sm">{a.summary}</p>
    <p className="mt-2 whitespace-pre-wrap break-words text-sm"><strong>Próximo passo:</strong> {a.next_step}</p>
    {pane === "unread" && <Button className="mt-3" size="sm" disabled={receipt.isPending} onClick={() => receipt.mutate({id: a.id, read: true})}>OK, lido</Button>}
    {pane === "history" && a.read_at && !a.is_historical && <Button className="mt-3" variant="outline" size="sm" disabled={receipt.isPending} onClick={() => receipt.mutate({id: a.id, read: false})}>Marcar como não lido</Button>}
    {feed?.is_admin && pane === "review" && <div className="mt-3 flex flex-wrap gap-2">
      {a.review_reason === "unit_not_confirmed" && <Button size="sm" disabled={review.isPending} onClick={() => {
        if (window.confirm(`Confirmar que “${a.unit}” é uma filial/instalação de ${a.client_name} e publicar este alerta?`)) review.mutate({ id: a.id, action: "confirm_unit" });
      }}>Confirmar unidade</Button>}
      <Button size="sm" variant="outline" disabled={review.isPending} onClick={() => {
        if (window.confirm("Descartar este alerta em revisão?")) review.mutate({ id: a.id, action: "discard" });
      }}>Descartar</Button>
    </div>}
  </li>;
  return <section className="grid gap-4" aria-label="Alertas internos de clientes">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Visão dos alertas">
      <Button size="sm" variant={pane === "unread" ? "default" : "outline"} aria-pressed={pane === "unread"} onClick={() => changePane("unread")}>Novos</Button>
      <Button size="sm" variant={pane === "history" ? "default" : "outline"} aria-pressed={pane === "history"} onClick={() => changePane("history")}>Histórico</Button>
      {(feed?.is_admin || pane === "review") && <Button size="sm" variant={pane === "review" ? "default" : "outline"} aria-pressed={pane === "review"} onClick={() => changePane("review")}>
        Em revisão{feed ? ` (${feed.review_count})` : ""}
      </Button>}
    </div>
    {undo && <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
      Alerta movido para o seu histórico.
      <Button size="sm" variant="outline" disabled={receipt.isPending} onClick={() => receipt.mutate({id: undo, read: false})}>Desfazer</Button>
    </div>}
    {receipt.isError && <p role="alert">Não foi possível atualizar a leitura. Tente novamente.</p>}
    {review.isError && <p role="alert">Não foi possível atualizar o alerta em revisão.</p>}
    {pane === "unread" && feed && <div className="flex flex-wrap gap-2" role="group" aria-label="Categorias com novos alertas">
      {TYPES.filter(([k]) => (feed.counts[k] ?? 0) > 0).map(([k, plural]) =>
        <Button key={k} variant={kind === k ? "default" : "outline"} size="sm" aria-pressed={kind === k}
          onClick={() => { setKind(kind === k ? "" : k); setOffset(0); }}>{plural} <Badge className="ml-1" variant="secondary">{feed.counts[k]}</Badge></Button>)}
    </div>}
    {pane === "history" && <form className="grid gap-2 rounded-xl border p-3 sm:grid-cols-2" onSubmit={(e) => {
      e.preventDefault();
      if (!dateError) { setFilters(draft); setOffset(0); }
    }}>
      <label className="grid gap-1 text-sm">Cliente, unidade ou processo
        <Input type="search" maxLength={120} value={draft.search} onChange={(e) => setDraft({...draft, search: e.target.value})} />
      </label>
      <label className="grid gap-1 text-sm">Tipo
        <select className="min-h-10 rounded-md border bg-background px-2" value={draft.kind} onChange={(e) => setDraft({...draft, kind: e.target.value})}>
          <option value="">Todos os tipos</option>{TYPES.map(([k, plural]) => <option key={k} value={k}>{plural}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">De <Input type="date" value={draft.from} onChange={(e) => setDraft({...draft, from: e.target.value})} /></label>
      <label className="grid gap-1 text-sm">Até <Input type="date" value={draft.to} onChange={(e) => setDraft({...draft, to: e.target.value})} /></label>
      {dateError && <p role="alert" className="sm:col-span-2 text-sm">A data final precisa ser igual ou posterior à inicial.</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button size="sm" disabled={dateError}>Buscar</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => { setDraft(EMPTY); setFilters(EMPTY); setOffset(0); }}>Limpar</Button>
      </div>
    </form>}
    {query.isPending && <p role="status">Carregando alertas…</p>}
    {query.isError && <div className="space-y-2">
      <p role="alert">Os alertas de clientes estão temporariamente indisponíveis.</p>
      <Button type="button" variant="outline" onClick={() => void query.refetch()}>Tentar novamente</Button>
    </div>}
    {feed && feed.alerts.length === 0 && <p role="status" className="rounded-xl border p-4 text-sm text-muted-foreground">
      {pane === "unread" ? "Sem novos alertas nesta visão." : pane === "history" ? "Nenhum alerta encontrado no histórico." : "Nenhum alerta em revisão."}
    </p>}
    {feed && feed.alerts.length > 0 && <ul className="grid gap-3">{feed.alerts.map(card)}</ul>}
    {feed && feed.total > PAGE && <nav aria-label="Páginas de alertas" className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(offset - PAGE)}>Anterior</Button>
      <span className="text-sm">Página {offset / PAGE + 1} de {Math.ceil(feed.total / PAGE)}</span>
      <Button variant="outline" size="sm" disabled={offset + PAGE >= feed.total} onClick={() => setOffset(offset + PAGE)}>Próxima</Button>
    </nav>}
  </section>;
}
