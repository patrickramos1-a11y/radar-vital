import { z } from "zod";

export const noticesEnabled = import.meta.env.VITE_RADAR_NOTICES_ENABLED === "true";

export const noticeKinds = ["aviso", "lembrete"] as const;
export const noticePriorities = ["alta", "normal"] as const;
export const teamCategories = ["Ambiental", "SST", "Operacional"] as const;

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});

export const noticeDraft = z.object({
  external_key: z.string().regex(/^[a-z0-9][a-z0-9_-]{2,79}$/),
  kind: z.enum(noticeKinds),
  category: z.enum(teamCategories),
  priority: z.enum(noticePriorities),
  title: z.string().trim().min(1).max(140),
  summary: z.string().trim().min(1).max(1000),
  next_step: z.string().trim().min(1).max(400).nullable().default(null),
  due_on: calendarDate.nullable().default(null),
}).strict().refine((item) => item.kind !== "lembrete" || Boolean(item.due_on), {
  message: "Lembretes precisam de uma data.",
  path: ["due_on"],
});

const batchSchema = z.array(noticeDraft).min(1).max(30).refine(
  (items) => new Set(items.map((item) => item.external_key)).size === items.length,
  "Há chaves repetidas no lote.",
);

export type NoticeDraft = z.infer<typeof noticeDraft>;
export type Notice = NoticeDraft & { id: string; created_at: string };

export function parseNoticeBatch(raw: string): NoticeDraft[] {
  if (raw.length > 54000) throw new Error("O lote é muito grande.");
  return batchSchema.parse(JSON.parse(raw));
}

const belem = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Belem", year: "numeric", month: "2-digit", day: "2-digit",
});

export function belemDay(now = new Date()): string {
  const parts = Object.fromEntries(belem.formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatNoticeDate(date: string): string {
  return date.split("-").reverse().join("/");
}

export function compareNotices(a: Notice, b: Notice, read: ReadonlySet<string>): number {
  return Number(read.has(a.id)) - Number(read.has(b.id))
    || Number(b.priority === "alta") - Number(a.priority === "alta")
    || (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999")
    || b.created_at.localeCompare(a.created_at)
    || a.id.localeCompare(b.id);
}
