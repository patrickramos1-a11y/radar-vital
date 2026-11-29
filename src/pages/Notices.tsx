import { useEffect, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { CalendarDays, Check, Lock } from "@/components/icones";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { loadNotices, markNotice, noticesClient, publishNoticeBatch } from "@/features/notices/client";
import { belemDay, compareNotices, formatNoticeDate, parseNoticeBatch, type NoticeDraft } from "@/features/notices/model";

function NoticeSignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function signIn(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(false);
    try {
      const result = await noticesClient.auth.signInWithPassword({ email: email.trim(), password });
      setError(Boolean(result.error));
    } catch {
      setError(true);
    } finally {
      setPassword("");
      setPending(false);
    }
  }
  return (
    <form onSubmit={signIn} className="grid max-w-lg gap-4 rounded-xl border bg-card p-5 text-card-foreground">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Lock className="size-4" /> Área restrita</h2>
      <p className="text-sm text-muted-foreground">Use uma conta autorizada. O perfil selecionado no painel não libera esta aba.</p>
      <label className="grid gap-1 text-sm">E-mail <Input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
      <label className="grid gap-1 text-sm">Senha <Input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
      {error && <p role="alert" className="text-sm text-destructive">Não foi possível entrar. Confira os dados ou fale com a administração.</p>}
      <Button type="submit" className="justify-self-start" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</Button>
    </form>
  );
}

function ImportNotices({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [json, setJson] = useState("");
  const [review, setReview] = useState<NoticeDraft[] | null>(null);
  const [invalid, setInvalid] = useState(false);
  const publish = useMutation({
    mutationFn: publishNoticeBatch,
    onSuccess: async () => {
      setJson("");
      setReview(null);
      await queryClient.invalidateQueries({ queryKey: ["radar-notices", userId] });
    },
  });
  return (
    <details className="rounded-xl border bg-card p-4 text-card-foreground">
      <summary className="cursor-pointer font-medium">Importar avisos e lembretes</summary>
      <div className="mt-3 grid gap-3">
        <p className="text-sm text-muted-foreground">Cole o lote em JSON e revise antes de publicar. Todos os usuários autorizados desta aba podem ver o lote publicado.</p>
        <Textarea aria-label="Lote de avisos em JSON" value={json} disabled={publish.isPending} maxLength={54000} rows={5}
          onChange={(event) => { setJson(event.target.value); setReview(null); setInvalid(false); publish.reset(); }} />
        <Button type="button" variant="outline" className="justify-self-start" disabled={!json.trim() || publish.isPending}
          onClick={() => { try { setReview(parseNoticeBatch(json)); setInvalid(false); }
            catch { setReview(null); setInvalid(true); } }}>Revisar lote</Button>
        {invalid && <p role="alert" className="text-sm text-destructive">Lote inválido. Confira o formato, as chaves únicas e as datas dos lembretes.</p>}
        {review && <>
          <ol className="grid max-h-80 gap-3 overflow-auto rounded-lg border p-3 text-sm">
            {review.map((item) => <li className="break-words" key={item.external_key}>
              <strong>{item.title}</strong> · {item.category} · {item.kind} · {item.priority}
              {item.due_on ? " · " + formatNoticeDate(item.due_on) : ""}
              <p className="whitespace-pre-wrap">{item.summary}</p>
              {item.next_step && <p><strong>Próximo passo:</strong> {item.next_step}</p>}
            </li>)}
          </ol>
          <Button type="button" className="justify-self-start" disabled={publish.isPending} onClick={() => publish.mutate(review)}>
            {publish.isPending ? "Publicando…" : `Publicar ${review.length} no painel`}
          </Button>
        </>}
        {publish.isError && <p role="alert" className="text-sm text-destructive">Não foi possível publicar o lote. Tente novamente.</p>}
        {publish.isSuccess && <p role="status" className="text-sm">Lote publicado.</p>}
      </div>
    </details>
  );
}

const filters = [
  ["todos", "Todos"], ["novos", "Não lidos"], ["aviso", "Avisos"], ["lembrete", "Lembretes"],
] as const;
type Filter = typeof filters[number][0];

function NoticeFeed({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("todos");
  const key = ["radar-notices", userId] as const;
  const feed = useQuery({ queryKey: key, queryFn: () => loadNotices(userId), retry: false, gcTime: 0 });
  const mark = useMutation({
    mutationFn: (item: { id: string; alreadyRead: boolean }) => markNotice(item.id, userId, item.alreadyRead),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  if (feed.isPending) return <p role="status">Carregando avisos…</p>;
  if (feed.isError) return <div role="alert" className="grid gap-3 justify-items-start">
    <p>A área de avisos está indisponível no momento.</p><Button variant="outline" onClick={() => void feed.refetch()}>Tentar novamente</Button>
  </div>;
  if (!feed.data) return <p role="status">Sua conta não está autorizada a acessar esta aba.</p>;

  const { readIds, notices, canPublish, hasMore } = feed.data;
  const today = belemDay();
  const ordered = notices.filter((item) => filter === "todos" || (filter === "novos" ? !readIds.has(item.id) : item.kind === filter))
    .sort((a, b) => compareNotices(a, b, readIds));
  return <div className="grid gap-5">
    {canPublish && <ImportNotices userId={userId} />}
    <div className="flex flex-wrap gap-2" aria-label="Filtrar avisos">
      {filters.map(([value, label]) => <Button key={value} type="button" size="sm"
        aria-pressed={filter === value} variant={filter === value ? "default" : "outline"}
        onClick={() => setFilter(value)}>{label}</Button>)}
    </div>
    {mark.isError && <p role="alert" className="text-sm text-destructive">Não foi possível atualizar a leitura.</p>}
    {hasMore && <p className="text-xs text-muted-foreground">Mostrando os 100 registros mais recentes.</p>}
    {ordered.length === 0 ? <p className="rounded-xl border p-5 text-muted-foreground">Nenhum aviso ou lembrete nesta visão.</p> :
      <ul className="grid gap-3">
        {ordered.map((item) => {
          const read = readIds.has(item.id);
          return <li key={item.id} className="min-w-0 rounded-xl border bg-card p-4 text-card-foreground sm:p-5">
            <div className="mb-2 flex flex-wrap gap-2">
              <Badge variant="outline">{item.kind === "lembrete" ? "Lembrete" : "Aviso"}</Badge>
              <Badge variant="secondary">{item.category}</Badge>
              {item.priority === "alta" && <Badge variant="destructive">Prioridade alta</Badge>}
              {!read && <Badge>Novo</Badge>}
            </div>
            <h2 className="break-words text-lg font-semibold">{item.title}</h2>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{item.summary}</p>
            {item.next_step && <p className="mt-2 whitespace-pre-wrap break-words text-sm"><strong>Próximo passo:</strong> {item.next_step}</p>}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              {item.due_on && <p className="text-sm font-medium">
                {item.due_on === today ? "Hoje" : item.due_on < today ? "Data já passou" : "Data prevista"}: <time dateTime={item.due_on}>{formatNoticeDate(item.due_on)}</time>
              </p>}
              <Button type="button" size="sm" variant="outline" disabled={mark.isPending}
                onClick={() => mark.mutate({ id: item.id, alreadyRead: read })}>
                {!read && <Check className="size-4" />} {read ? "Marcar como não lido" : "Marcar como lido"}
              </Button>
            </div>
          </li>;
        })}
      </ul>}
  </div>;
}

export default function Notices() {
  const [session, setSession] = useState<Session | null>();
  const [signOutError, setSignOutError] = useState(false);
  const queryClient = useQueryClient();
  useEffect(() => {
    const result = noticesClient.auth.onAuthStateChange((_event, data) => setSession(data));
    return () => result.data.subscription.unsubscribe();
  }, []);
  async function signOut(userId: string) {
    setSignOutError(false);
    try {
      const result = await noticesClient.auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
      queryClient.removeQueries({ queryKey: ["radar-notices", userId] });
      setSession(null);
    } catch {
      setSignOutError(true);
    }
  }
  return (
    <AppLayout>
      <section className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-6 sm:px-8 sm:py-8">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight"><CalendarDays className="size-6" /> Avisos e Lembretes</h1>
            <p className="mt-1 text-sm text-muted-foreground">Alertas de trabalho, datas de acompanhamento e próximos passos.</p>
          </div>
          {session && <Button type="button" variant="outline" onClick={() => void signOut(session.user.id)}>Sair desta área</Button>}
        </header>
        {signOutError && <p role="alert" className="text-sm text-destructive">Não foi possível sair. Tente novamente.</p>}
        {session === undefined ? <p role="status">Verificando a sessão…</p> : session
          ? <NoticeFeed key={session.user.id} userId={session.user.id} /> : <NoticeSignIn />}
      </section>
    </AppLayout>
  );
}
