import { auth, defineMcp } from "@lovable.dev/mcp-js";
import lookupAlertClients from "./tools/lookup-alert-clients";
import upsertClientAlert from "./tools/upsert-client-alert";
import createProcess from "./tools/create-process";
import commentProcess from "./tools/comment-process";
import lookupAssignees from "./tools/lookup-assignees";

const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "painel-de-clientes-sisramos",
  title: "PAINEL DE CLIENTES - SISRAMOS",
  version: "1.0.0",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
    requireOAuthClientClaim: true,
  }),
  instructions: "Ramon opera somente nos clientes, unidades e operações concedidos. Consulte cliente, unidade e responsável antes de registrar. Alertas entram apenas no mural interno; processos e comentários exigem ordem explícita de Patrick. Comentários do Ramon usam trilha interna privada. Preserve ID opaco da origem para reenvios; remarcação é outro evento. Não envie e-mails completos, anexos, dados pessoais ou links privados. Não invente prazos, não confunda protocolo com emissão e não use o PIN humano.",
  tools: [lookupAlertClients, lookupAssignees, upsertClientAlert, createProcess, commentProcess],
});
