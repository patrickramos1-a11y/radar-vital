import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import handler from "../../../api/radar-team";

const base = { host: "radar.example", origin: "https://radar.example", "content-type": "application/json" };
const token = "a".repeat(64);

function response() {
  const headers: Record<string,string> = {};
  const result = { headers, status: 0, body: undefined as unknown };
  const res = {
    setHeader(name: string, value: string) { headers[name] = value; },
    status(code: number) { result.status = code; return this; },
    json(value: unknown) { result.body = value; },
  };
  return { res, result };
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "TEST");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("fronteira HTTP do Radar", () => {
  it("não busca alertas sem sessão, sem autorizar cache", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { res, result } = response();
    await handler({ method:"GET", headers:base, query:{action:"alerts"} },res);
    expect(result.status).toBe(401);
    expect(result.headers["Cache-Control"]).toContain("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("recusa POST de outro site antes de chamar o banco", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch",fetchMock);
    const { res, result } = response();
    await handler({ method:"POST", headers:{...base,origin:"https://elsewhere.example"}, query:{action:"enter"} },res);
    expect(result.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("guarda a sessão em cookie protegido sem expor o token no JSON", async () => {
    vi.stubGlobal("fetch",vi.fn(async () => new Response(JSON.stringify({ok:true,token}))));
    const { res, result } = response();
    await handler({ method:"POST", headers:base, query:{action:"enter"}, body:{collaborator:"10000000-0000-4000-8000-000000000001",pin:"753692"} },res);
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ok:true});
    expect(result.headers["Set-Cookie"]).toContain("Path=/; HttpOnly; Secure; SameSite=Strict");
  });

  it("limpa a sessão se o banco não aceita mais o token", async () => {
    vi.stubGlobal("fetch",vi.fn(async () => new Response(JSON.stringify({ok:false}))));
    const { res, result } = response();
    await handler({ method:"GET", headers:{...base,cookie:`__Host-radar-team=${token}`}, query:{action:"alerts"} },res);
    expect(result.status).toBe(401);
    expect(result.headers["Set-Cookie"]).toContain("Max-Age=0");
  });
});
