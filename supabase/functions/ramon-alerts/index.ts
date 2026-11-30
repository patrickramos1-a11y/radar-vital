// Private integration for Ramon (ChatGPT). Bearer token = RAMON_API_TOKEN secret (revoke by changing it).
// Only two narrow database actions are reachable: active-client lookup and upsert of Ramon's own alerts.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const BASE = `https://${Deno.env.get("SUPABASE_URL")?.replace(/^https?:\/\//, "").replace(/\/$/, "")}/functions/v1/ramon-alerts`;

function sameToken(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Alert = z.object({
  client_id: z.string().uuid().nullable().optional(),
  client_name: z.string().trim().min(1).max(140),
  unit: z.string().trim().min(1).max(140),
  alert_type: z.enum(["notificacao", "vistoria", "protocolo", "emissao", "auto_infracao"]),
  event_kind: z.string().trim().min(1).max(60),
  process_ref: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(1200),
  original_date: date,
  status: z.string().trim().min(1).max(70),
  proven_deadline: date.nullable().optional(),
  deadline_evidence: z.string().trim().max(300).nullable().optional(),
  next_step: z.string().trim().min(1).max(500),
  source_ref: z.string().trim().max(200).nullable().optional(),
  historical: z.boolean().optional(),
}).strict();

const openapi = () => ({
  openapi: "3.1.0",
  info: { title: "Radar Vital - Alertas de clientes (Ramon)", version: "1.0.0" },
  servers: [{ url: BASE }],
  components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } }, schemas: {
    Alert: { type: "object", required: ["client_name","unit","alert_type","event_kind","process_ref","summary","original_date","status","next_step"],
      properties: {
        client_id: { type: "string", format: "uuid", description: "ID retornado por buscarClientes. Sem ele o alerta fica em revisão." },
        client_name: { type: "string", description: "Nome exato do cliente, igual ao retornado pela busca." },
        unit: { type: "string", description: "Unidade/município, igual a um item de units da busca." },
        alert_type: { type: "string", enum: ["notificacao","vistoria","protocolo","emissao","auto_infracao"] },
        event_kind: { type: "string", description: "Evento específico, ex.: vistoria_agendada, vistoria_remarcada, vistoria_realizada, protocolo_realizado, licenca_emitida." },
        process_ref: { type: "string", description: "Número/identificador do processo." },
        summary: { type: "string", description: "Resumo sem links, e-mails ou dados pessoais." },
        original_date: { type: "string", format: "date", description: "Data do evento no documento original." },
        status: { type: "string" },
        proven_deadline: { type: "string", format: "date", description: "Só quando o prazo estiver comprovado." },
        deadline_evidence: { type: "string", description: "Obrigatório junto com proven_deadline (ex.: 'Ofício nº 12, item 3')." },
        next_step: { type: "string" },
        source_ref: { type: "string", description: "Referência interna da origem para auditoria (não aparece no painel). Não use link do Gmail." },
        historical: { type: "boolean", description: "true para registros antigos: entram como histórico, sem notificação." },
      } } } },
  security: [{ bearer: [] }],
  paths: {
    "/clients": { get: { operationId: "buscarClientes", summary: "Procura clientes ativos pelo nome",
      parameters: [{ name: "q", in: "query", required: true, schema: { type: "string" } }],
      responses: { "200": { description: "Até 10 clientes ativos" } } } },
    "/alerts": { post: { operationId: "publicarAlerta", summary: "Cria ou atualiza um alerta interno (sem duplicar)",
      requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Alert" } } } },
      responses: { "200": { description: "Resultado" }, "422": { description: "Recusado" } } } },
  },
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const path = new URL(req.url).pathname.replace(/^.*\/ramon-alerts/, "") || "/";
  if (req.method === "GET" && path === "/openapi.json") return json(openapi());

  const expected = Deno.env.get("RAMON_API_TOKEN") ?? "";
  const given = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (expected.length < 32 || !given || !sameToken(given, expected)) return json({ error: "unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "configuration_missing" }, 503);
  const db = createClient(url, key, { auth: { persistSession: false } });
  try {
    if (req.method === "GET" && path === "/clients") {
      const q = new URL(req.url).searchParams.get("q") ?? "";
      if (q.trim().length < 2 || q.length > 140) return json({ error: "q precisa ter de 2 a 140 caracteres" }, 400);
      const { data, error } = await db.rpc("ramon_lookup_clients", { p_query: q });
      if (error) throw error;
      return json({ clients: data });
    }
    if (req.method === "POST" && path === "/alerts") {
      const parsed = Alert.safeParse(await req.json().catch(() => null));
      if (!parsed.success) return json({ error: "invalid_body", details: parsed.error.flatten().fieldErrors }, 400);
      const { data, error } = await db.rpc("ramon_upsert_alert", { p: parsed.data });
      if (error) throw error;
      return json(data, (data as { ok?: boolean })?.ok ? 200 : 422);
    }
    return json({ error: "not_found" }, 404);
  } catch (e) {
    console.error("ramon-alerts failed", e instanceof Error ? e.name : "RPC error");
    return json({ error: "internal_error" }, 500);
  }
});
