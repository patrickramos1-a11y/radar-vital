import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Session } from "@supabase/supabase-js";
import { beforeEach, expect, it, vi } from "vitest";
import Notices from "./Notices";

const mocks = vi.hoisted(() => ({
  session: null as Session | null,
  load: vi.fn(),
  mark: vi.fn(),
  publish: vi.fn(),
}));
vi.mock("@/components/layout/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/ui/button", () => ({
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => {
    const { variant: _variant, size: _size, ...rest } = props as typeof props & { variant?: string; size?: string };
    return <button {...rest}>{children}</button>;
  },
}));
vi.mock("@/components/ui/badge", () => ({
  Badge: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
vi.mock("@/components/icones", () => ({ CalendarDays: () => null, Check: () => null, Lock: () => null }));
vi.mock("@/features/notices/client", () => ({
  loadNotices: mocks.load,
  markNotice: mocks.mark,
  publishNoticeBatch: mocks.publish,
  noticesClient: { auth: {
    onAuthStateChange: (fn: (event: string, session: Session | null) => void) => {
      fn("INITIAL_SESSION", mocks.session);
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
  } },
}));

function open() {
  return render(<QueryClientProvider client={new QueryClient()}><Notices /></QueryClientProvider>);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session = null;
});

it("não solicita dados sem sessão", () => {
  open();
  expect(screen.getByRole("heading", { name: "Área restrita" })).toBeInTheDocument();
  expect(mocks.load).not.toHaveBeenCalled();
});

it("bloqueia sessão autenticada fora da lista", async () => {
  mocks.session = { user: { id: "tester" } } as Session;
  mocks.load.mockResolvedValue(null);
  open();
  expect(await screen.findByText(/não está autorizada/)).toBeInTheDocument();
});

it("lê cartões e filtra leitores sem permitir publicação", async () => {
  mocks.session = { user: { id: "tester" } } as Session;
  mocks.load.mockResolvedValue({
    notices: [{ id: "n1", kind: "aviso", category: "Operacional", priority: "normal", title: "Aviso fictício",
      summary: "Resumo fictício.", created_at: "2026-11-29T00:00:00Z", due_on: null, next_step: null }],
    readIds: new Set(),
    hasMore: false,
    canPublish: false,
  });
  mocks.mark.mockResolvedValue(undefined);
  open();
  expect(await screen.findByRole("heading", { name: "Aviso fictício" })).toBeInTheDocument();
  expect(screen.queryByText(/Importar avisos/)).not.toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Marcar como lido" })); });
  expect(mocks.mark).toHaveBeenCalledWith("n1", "tester", false);
  fireEvent.click(screen.getByRole("button", { name: "Lembretes" }));
  expect(screen.queryByText("Aviso fictício")).not.toBeInTheDocument();
});

it("exige revisão antes de publicar um lote", async () => {
  mocks.session = { user: { id: "publisher" } } as Session;
  mocks.load.mockResolvedValue({ notices: [], readIds: new Set(), hasMore: false, canPublish: true });
  mocks.publish.mockResolvedValue(undefined);
  open();
  fireEvent.click(await screen.findByText("Importar avisos e lembretes"));
  const raw = [{ external_key: "piloto-01", kind: "aviso", category: "Operacional", priority: "normal",
    title: "Aviso de teste", summary: "Conteúdo fictício." }];
  fireEvent.change(screen.getByRole("textbox", { name: "Lote de avisos em JSON" }), { target: { value: JSON.stringify(raw) } });
  fireEvent.click(screen.getByRole("button", { name: "Revisar lote" }));
  expect(screen.getByText("Aviso de teste")).toBeInTheDocument();
  expect(mocks.publish).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Publicar 1 no painel" })); });
  expect(mocks.publish.mock.calls[0]?.[0]).toEqual([{ ...raw[0], due_on: null, next_step: null }]);
});
