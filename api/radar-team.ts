// Same-origin API for the Alertas de clientes tab; no credential gets shipped in the app bundle.
type Req = {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  query: { action?: string | string[] };
  body?: unknown;
};
type Res = {
  setHeader(name: string, value: string): void;
  status(code: number): Res;
  json(value: unknown): void;
};
const cookieName = "__Host-radar-team";
const tokenPattern = /^[0-9a-f]{64}$/;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const cookie = (token: string, maxAge: number) =>
  `${cookieName}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

async function rpc(name: "radar_team_pin_enter" | "radar_team_pin_exit" | "radar_team_alerts_read", payload: object) {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("missing configuration");
  const response = await fetch(new URL(`/rest/v1/rpc/${name}`, url), {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error("private alerts database unavailable");
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export default async function handler(req: Req, res: Res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const action = req.query?.action;
  const token = typeof req.headers.cookie === "string"
    ? req.headers.cookie.split(/;\s*/).find((value) => value.startsWith(cookieName + "="))?.slice(cookieName.length + 1) ?? ""
    : "";
  const validToken = tokenPattern.test(token);

  try {
    if (action === "alerts" && req.method === "GET") {
      if (!validToken) return res.status(401).json({ error: "Entre com seu PIN." });
      const data = await rpc("radar_team_alerts_read", { p_token: token });
      if (!data?.ok) {
        res.setHeader("Set-Cookie", cookie("", 0));
        return res.status(401).json({ error: "Sessão encerrada. Entre novamente." });
      }
      return res.status(200).json({ name: data.name, alerts: data.alerts });
    }

    if ((action !== "enter" && action !== "exit") || req.method !== "POST") {
      return res.status(405).json({ error: "Operação não permitida." });
    }
    const host = req.headers.host;
    const origin = req.headers.origin;
    if (typeof host !== "string" || origin !== `https://${host}` ||
      !(typeof req.headers["content-type"] === "string" && req.headers["content-type"].startsWith("application/json"))) {
      return res.status(403).json({ error: "Origem não permitida." });
    }

    if (action === "exit") {
      res.setHeader("Set-Cookie", cookie("", 0));
      if (validToken) await rpc("radar_team_pin_exit", { p_token: token });
      return res.status(200).json({ ok: true });
    }
    const payload = req.body as { collaborator?: unknown; pin?: unknown; code?: unknown } | undefined;
    const { collaborator, pin, code } = payload ?? {};
    if (typeof collaborator !== "string" || !uuidPattern.test(collaborator) ||
        typeof pin !== "string" || !/^[0-9]{4,8}$/.test(pin) ||
        (code !== undefined && (typeof code !== "string" || !/^[0-9a-f]{48}$/.test(code)))) {
      return res.status(400).json({ error: "Confira os dados para entrar." });
    }
    const data = await rpc("radar_team_pin_enter", { p_collaborator: collaborator, p_pin: pin, p_code: code ?? null });
    if (!data?.ok || typeof data.token !== "string" || !tokenPattern.test(data.token)) {
      return res.status(401).json({ error: "Não foi possível entrar. Confira o PIN ou tente novamente mais tarde." });
    }
    // Retire the previous browser session on a successful account switch.
    if (validToken) await rpc("radar_team_pin_exit", { p_token: token });
    res.setHeader("Set-Cookie", cookie(data.token, 8 * 60 * 60));
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ error: "Área de alertas temporariamente indisponível." });
  }
}
