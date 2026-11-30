import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "ramon_lookup_clients",
  title: "Conferir cliente e unidade",
  description: "Busca até dez clientes AC ativos e suas unidades explicitamente confirmadas, com autorização privada do Ramon.",
  inputSchema: { query: z.string().trim().min(2).max(140).describe("Parte do nome do cliente; apenas unidades já confirmadas são retornadas.") },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query }, ctx) => {
    const { data, error } = await supabaseForUser(ctx).rpc("ramon_oauth_lookup_clients", { p_query: query });
    if (error) return { content: [{ type: "text", text: "Consulta recusada. A conta precisa de autorização ativa do administrador." }], isError: true };
    return { content: [{ type: "text", text: JSON.stringify({ clients: data ?? [] }) }] };
  },
});