import type { ReactNode } from "react";

export function AccountFrame({ title, children }: { title: string; children: ReactNode }) {
  return <main className="grid min-h-screen place-items-center bg-background px-4 py-10 text-foreground">
    <section className="w-full max-w-md rounded-lg border bg-card p-6 shadow-lg sm:p-8">
      <img src="/ramos/marca/ramos-logo-horizontal.svg" alt="Ramos Engenharia" className="mx-auto mb-6 h-9 max-w-full" />
      <h1 className="mb-5 text-xl font-semibold">{title}</h1>
      {children}
    </section>
  </main>;
}