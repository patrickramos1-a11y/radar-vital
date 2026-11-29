import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { ArrowUpRight, CalendarDays } from "@/components/icones";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatPublicNoticeDate, publicNotices } from "@/features/public-notices/notices";

const filters = [
  { key: "todos", label: "Todos" },
  { key: "aviso", label: "Avisos" },
  { key: "lembrete", label: "Lembretes" },
] as const;

export default function PublicNotices() {
  const [filter, setFilter] = useState<typeof filters[number]["key"]>("todos");
  const visible = publicNotices.filter((notice) => filter === "todos" || notice.kind === filter)
    .sort((a, b) => b.publishedOn.localeCompare(a.publishedOn));

  return (
    <AppLayout>
      <section className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-8 sm:py-8">
        <header>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <CalendarDays className="size-6 shrink-0" aria-hidden="true" /> Avisos e Lembretes
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Atualizações de interesse da equipe, com orientações e fontes públicas.</p>
        </header>
        <div role="group" aria-label="Filtrar avisos e lembretes" className="flex flex-wrap gap-2">
          {filters.map(({ key, label }) => (
            <Button key={key} type="button" size="sm" aria-pressed={filter === key}
              variant={filter === key ? "default" : "outline"} onClick={() => setFilter(key)}>{label}</Button>
          ))}
        </div>
        {visible.length === 0 ? <p role="status" className="rounded-xl border p-5 text-muted-foreground">Nenhum item nesta visão.</p> : (
          <ul className="grid gap-3">
            {visible.map((notice) => (
              <li key={notice.id} className="min-w-0 rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{notice.kind === "aviso" ? "Aviso" : "Lembrete"}</Badge>
                  <Badge variant="secondary">{notice.category}</Badge>
                  <time className="text-xs text-muted-foreground" dateTime={notice.publishedOn}>{formatPublicNoticeDate(notice.publishedOn)}</time>
                </div>
                <h2 className="break-words text-lg font-semibold">{notice.title}</h2>
                <p className="mt-2 max-w-prose text-sm">{notice.summary}</p>
                <p className="mt-2 max-w-prose text-sm"><strong>Próximo passo:</strong> {notice.nextStep}</p>
                <a className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-4"
                  href={notice.source.url} target="_blank" rel="noopener noreferrer">
                  Fonte: {notice.source.label}<ArrowUpRight aria-hidden="true" className="size-4" />
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppLayout>
  );
}
