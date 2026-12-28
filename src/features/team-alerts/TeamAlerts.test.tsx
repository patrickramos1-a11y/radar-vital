import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TeamAlerts } from "./TeamAlerts";
import type { Alert } from "./mural";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ sessionToken: "fixture-session" }) }));

const date = "2026-12-08T15:00:00Z";
const fixture = (): Alert => ({
  id: "fixture-1", client_name: "Clínica Exemplo", unit: "Unidade Centro",
  alert_type: "vistoria", event_kind: "retorno_do_orgao", summary: "Documento para conferir.",
  original_date: "2026-12-08", status: "Pendente do órgão", proven_deadline: "2026-12-13",
  deadline_evidence: "protocolo fictício", next_step: "Conferir documento",
  review_state: "published", review_reason: null, is_historical: false, notify: true,
  read_at: null, pinned_at: null, completed_at: null,
});

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={client}><TeamAlerts /></QueryClientProvider>);
}

beforeEach(() => { rpc.mockReset(); });
afterEach(cleanup);

describe("mural de alertas internos", () => {
  it("fixa, marca como lido, conclui sem duplicar, encontra pelo histórico e reabre", async () => {
    let alert = fixture();
    rpc.mockImplementation(async (name, args) => {
      if (name === "radar_team_client_alerts_read") {
        return { data: { ok: true, is_admin: false, alerts: [alert, alert] }, error: null };
      }
      expect(name).toBe("radar_team_client_alerts_progress");
      expect(args.p_token).toBe("fixture-session");
      expect(args.p_alert_id).toBe("fixture-1");
      if (args.p_action === "pin") alert = { ...alert, pinned_at: date };
      if (args.p_action === "read") alert = { ...alert, read_at: date };
      if (args.p_action === "complete") alert = { ...alert, completed_at: date, pinned_at: null };
      if (args.p_action === "reopen") alert = { ...alert, completed_at: null };
      const { read_at, pinned_at, completed_at } = alert;
      return { data: { ok: true, read_at, pinned_at, completed_at }, error: null };
    });
    mount();
    const fixar = await screen.findByRole("button", { name: "Fixar" });
    expect(screen.getByRole("button", { name: "Vistoria (1)" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Não lidos (1)" })).toBeTruthy();

    fireEvent.click(fixar);
    await screen.findByRole("heading", { name: "Fixados (1)" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Marcar como lido" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Marcar como lido" }));
    await screen.findByText("Lido por você");
    expect(screen.getByRole("heading", { name: "Fixados (1)" })).toBeTruthy();

    await waitFor(() => expect(screen.getByRole("button", { name: "Marcar como concluído" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Marcar como concluído" }));
    await screen.findByText("Concluídos (1)");
    expect(screen.queryByRole("heading", { name: "Fixados (1)" })).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar no mural" }), { target: { value: "clinica centro" } });
    await screen.findByRole("heading", { name: "Concluídos (1)" });
    await waitFor(() => expect(screen.getByRole("button", { name: "Reabrir" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    await screen.findByRole("heading", { name: "Em andamento (1)" });
    expect(screen.queryByRole("heading", { name: "Concluídos (1)" })).toBeNull();
  });

  it("não oferece escrita quando o backend ainda retorna o formato anterior", async () => {
    const alert = fixture();
    delete alert.read_at;
    delete alert.pinned_at;
    delete alert.completed_at;
    rpc.mockResolvedValue({ data: { ok: true, alerts: [alert] }, error: null });
    mount();
    await screen.findByRole("heading", { name: "Alertas em aberto (1)" });
    expect(screen.queryByRole("button", { name: "Fixar" })).toBeNull();
    expect(screen.getByText("Pendente do órgão")).toBeTruthy();
  });

  it("não move o alerta quando a gravação é recusada", async () => {
    rpc.mockImplementation(async (name) => ({
      data: name === "radar_team_client_alerts_read" ? { ok: true, alerts: [fixture()] } : { ok: false },
      error: null,
    }));
    mount();
    fireEvent.click(await screen.findByRole("button", { name: "Marcar como concluído" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("heading", { name: "Não lidos (1)" })).toBeTruthy();
    expect(screen.queryByText("Concluídos (1)")).toBeNull();
  });
});
