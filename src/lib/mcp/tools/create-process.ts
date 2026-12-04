import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "ramon_create_process",
  title: "Criar processo confirmado",
  description: "Cria um processo V2 sem recorrência para cliente e unidade concedidos, com responsável identificado e chave de idempotência.",
  inputSchema: {
    client_id: z.string().uuid(),
    client_name: z.string().trim().min(1).max(140),
    unit: z.string().trim().min(1).max(140),
    title: z.string().trim().min(1).max(180),
    description: z.string().trim().min(1).max(4000),
    assignee_id: z.string().uuid(),
    due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    deadline_evidence: z.string().trim().max(300).nullable().optional(),
    weight: z.number().int().min(1).max(5).describe("Peso 5 = Máxima."),
    source_ref: z.string().trim().regex(/^[A-Za-z0-9:_-]{1,200}$/).describe("ID opaco e estável desta ordem explícita."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const { data, error } = await supabaseForUser(ctx).rpc("ramon_oauth_create_process", { p: input });
    if (error) return { content: [{ type: "text", text: "Criação recusada. Confira OAuth, concessão e vínculo do processo." }], isError: true };
    const ok = data && typeof data === "object" && !Array.isArray(data) && data.ok === true;
    return { content: [{ type: "text", text: JSON.stringify(data) }], isError: !ok };
  },
});
