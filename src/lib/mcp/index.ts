import { auth, defineMcp } from "@lovable.dev/mcp-js";
import lookupAlertClients from "./tools/lookup-alert-clients";
import upsertClientAlert from "./tools/upsert-client-alert";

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
  instructions: "Integração privada do Ramon para alertas internos. Consulte clientes AC ativos e unidades confirmadas antes de registrar. Não envie e-mails completos, anexos, dados pessoais ou links privados. Cliente ou unidade não confirmados são recusados. Preserve cliente, unidade, processo, tipo, evento e data original nos reenvios. Eventos diferentes devem permanecer separados. Dados antigos entram como histórico; não invente prazos e não confunda protocolo com emissão. A autorização é restrita e revogável; não oferece acesso ao restante do Radar.",
  tools: [lookupAlertClients, upsertClientAlert],
});
