import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "ramon_comment_process",
  title: "Comentar processo internamente",
  description: "Comenta internamente apenas processo criado pelo Ramon com unidade comprovada. Não envia comunicação externa nem escreve em client_comments.",
  inputSchema: {
    client_id: z.string().uuid(),
    client_name: z.string().trim().min(1).max(140),
    unit: z.string().trim().min(1).max(140),
    task_id: z.string().uuid().describe("ID da tarefa raiz do Processo V2."),
    comment: z.string().trim().min(1).max(2000),
    source_ref: z.string().trim().regex(/^[A-Za-z0-9:_-]{1,200}$/).describe("ID opaco e estável desta ordem explícita."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const { data, error } = await supabaseForUser(ctx).rpc("ramon_oauth_comment_process", { p: input });
    if (error) return { content: [{ type: "text", text: "Comentário recusado. Confira OAuth, concessão e vínculo do processo." }], isError: true };
    const ok = data && typeof data === "object" && !Array.isArray(data) && data.ok === true;
    return { content: [{ type: "text", text: JSON.stringify(data) }], isError: !ok };
  },
});
