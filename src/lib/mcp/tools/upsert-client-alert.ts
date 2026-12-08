import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export default defineTool({
  name: "ramon_upsert_alert",
  title: "Registrar alerta interno do Ramon",
  description: "Cria ou atualiza apenas um evento do Ramon, sem duplicar; cliente ou unidade não confirmados ficam em revisão e eventos antigos ficam como histórico.",
  inputSchema: {
    client_id: z.string().uuid().nullable().optional().describe("UUID confirmado pela busca; omita se ainda não confirmado."),
    client_name: z.string().trim().min(1).max(140).describe("Nome exato do cliente."),
    unit: z.string().trim().min(1).max(140).describe("Filial ou instalação, nunca município; não confirmada fica em revisão."),
    alert_type: z.enum(["notificacao", "vistoria", "protocolo", "emissao", "auto_infracao"]).describe("Tipo comprovado do evento."),
    event_kind: z.string().trim().min(1).max(60).describe("Evento estável: vistoria_agendada, vistoria_remarcada, vistoria_realizada, protocolo_realizado ou licenca_emitida."),
    process_ref: z.string().trim().min(1).max(120).describe("Referência estável do processo, sem dados pessoais."),
    summary: z.string().trim().min(1).max(1200).describe("Resumo sanitizado, sem e-mail completo, anexos, dados pessoais ou links privados."),
    original_date: date.describe("Data original do evento, AAAA-MM-DD; preserve nos reenvios do mesmo evento."),
    status: z.string().trim().min(1).max(70).describe("Situação comprovada; protocolo não significa licença emitida."),
    proven_deadline: date.nullable().optional().describe("Prazo somente quando comprovado."),
    deadline_evidence: z.string().trim().max(300).nullable().optional().describe("Evidência do prazo; obrigatória quando proven_deadline for informado."),
    next_step: z.string().trim().min(1).max(500).describe("Próximo passo, sem inventar prazo ou responsável."),
    source_ref: z.string().trim().max(200).nullable().optional().describe("Referência interna opaca para auditoria, sem link privado do Gmail."),
    historical: z.boolean().optional().describe("true para histórico, sem nova notificação e sem sobrescrever eventos recentes."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const { data, error } = await supabaseForUser(ctx).rpc("ramon_oauth_upsert_alert", { p: input });
    if (error) return { content: [{ type: "text", text: "Publicação recusada. Confira a autorização da conta e os campos do alerta." }], isError: true };
    const ok = data && typeof data === "object" && !Array.isArray(data) && data.ok === true;
    return { content: [{ type: "text", text: JSON.stringify(data) }], isError: !ok };
  },
});