export type Progress = {
  read_at: string | null;
  pinned_at: string | null;
  completed_at: string | null;
};

export type ProgressAction = "read" | "unread" | "pin" | "unpin" | "complete" | "reopen";

export type Alert = Partial<Progress> & {
  id: string; client_name: string; unit: string; alert_type: string; event_kind: string; summary: string;
  original_date: string; status: string; proven_deadline: string | null; deadline_evidence: string | null;
  next_step: string; review_state: "published" | "in_review"; review_reason: string | null;
  is_historical: boolean; notify: boolean; can_update_progress?: boolean;
};

const TYPE_LABEL: Record<string, string> = {
  notificacao: "Notificação",
  vistoria: "Vistoria",
  protocolo: "Protocolo",
  emissao: "Emissão",
  auto_de_infracao: "Auto de infração",
  auto_infracao: "Auto de infração",
  lembrete: "Lembrete",
};

const normalize = (value: string) => value
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function categoryLabel(type: string): string {
  const key = normalize(type.trim()).replace(/[\s-]+/g, "_");
  return (Object.prototype.hasOwnProperty.call(TYPE_LABEL, key) ? TYPE_LABEL[key] : null) ?? (type.trim().replace(/_/g, " ") || "Outros");
}

export function hasProgress(alert: Partial<Progress>): alert is Progress {
  return [alert.read_at, alert.pinned_at, alert.completed_at].every(
    (value) => value === null || typeof value === "string",
  );
}

export function uniqueAlerts(alerts: Alert[]): Alert[] {
  // A repeated row must not inflate counts or repeat in the mural. Different
  // ids can be distinct events for the same client, even with identical titles.
  return [...new Map(alerts.map((alert) => [alert.id, alert])).values()];
}

export function matchesAlert(alert: Alert, search: string): boolean {
  const terms = normalize(search.trim()).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const content = normalize([
    alert.client_name, alert.unit, categoryLabel(alert.alert_type), alert.event_kind.replace(/_/g, " "),
    alert.summary, alert.next_step, alert.status, alert.original_date, alert.proven_deadline ?? "",
  ].join(" "));
  return terms.every((term) => content.includes(term));
}

export function groupAlerts(alerts: Alert[], admin = false) {
  const groups = { pinned: [], unread: [], open: [], completed: [], historical: [], review: [] } as Record<
    "pinned" | "unread" | "open" | "completed" | "historical" | "review", Alert[]
  >;

  for (const alert of uniqueAlerts(alerts)) {
    if (alert.review_state === "in_review") {
      if (admin) groups.review.push(alert);
    } else if (alert.review_state === "published") {
      if (alert.completed_at) groups.completed.push(alert);
      else if (alert.pinned_at) groups.pinned.push(alert);
      else if (alert.is_historical) groups.historical.push(alert);
      else if (hasProgress(alert) && !alert.read_at) groups.unread.push(alert);
      else groups.open.push(alert);
    }
  }

  groups.pinned.sort((a, b) => (b.pinned_at ?? "").localeCompare(a.pinned_at ?? ""));
  groups.completed.sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? ""));
  return groups;
}
