import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { TeamAlerts } from "./TeamAlerts";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({sessionToken:"teste-ficticio"}) }));
vi.mock("@/integrations/supabase/client", () => ({supabase:{rpc}}));

test("navega por categorias não vazias, confirma leitura e acha o registro no histórico", async () => {
  let read = false;
  const row = {id:"vistoria-ficticia",client_name:"Cliente Fictício",unit:"Instalação Norte",process_ref:"PROC-TESTE",
    alert_type:"vistoria",event_kind:"vistoria_agendada",summary:"Resumo simulado",original_date:"2026-11-30",
    status:"Agendada",next_step:"Conferir",review_state:"published",is_historical:false};
  rpc.mockImplementation(async (fn, args) => {
    if (fn === "radar_team_alert_mark_read") read = args.p_read;
    const visible = args.p_view === (read ? "history" : "unread");
    return {data:{ok:true,is_admin:false,counts:read?{}:{vistoria:1},total:visible?1:0,
      alerts:visible?[{...row,read_at:read?"2026-11-30T12:00:00Z":null}]:[]}};
  });
  render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><TeamAlerts /></QueryClientProvider>);
  expect(await screen.findByRole("button",{name:"Vistorias 1"})).toBeTruthy();
  expect(screen.queryByRole("button",{name:/notificações/i})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"OK, lido"}));
  await waitFor(() => expect(screen.queryByRole("button",{name:"Vistorias 1"})).toBeNull());
  fireEvent.click(screen.getByRole("button",{name:"Histórico"}));
  expect(await screen.findByText("Resumo simulado")).toBeTruthy();
  fireEvent.change(screen.getByRole("searchbox"),{target:{value:"PROC-TESTE"}});
  fireEvent.click(screen.getByRole("button",{name:"Buscar"}));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("radar_team_alert_inbox",expect.objectContaining({p_search:"PROC-TESTE"})));
  fireEvent.click(await screen.findByRole("button",{name:"Marcar como não lido"}));
  await waitFor(() => expect(screen.queryByText("Resumo simulado")).toBeNull());
  fireEvent.click(screen.getByRole("button",{name:"Novos"}));
  expect(await screen.findByRole("button",{name:"Vistorias 1"})).toBeTruthy();
});
