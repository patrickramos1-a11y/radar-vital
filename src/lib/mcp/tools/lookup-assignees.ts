import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "ramon_lookup_assignees",
  title: "Conferir responsáveis do cliente",
  description: "Lista responsáveis ativos vinculados ao cliente e unidade concedidos para criação de processo.",
  inputSchema: {
    client_id: z.string().uuid(),
    unit: z.string().trim().min(1).max(140),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ client_id, unit }, ctx) => {
    const { data, error } = await supabaseForUser(ctx).rpc("ramon_oauth_lookup_assignees", {
      p_client: client_id, p_unit: unit,
    });
    if (error) return { content: [{ type: "text", text: "Consulta recusada. Confira OAuth e concessão do cliente." }], isError: true };
    return { content: [{ type: "text", text: JSON.stringify({ assignees: data ?? [] }) }] };
  },
});
