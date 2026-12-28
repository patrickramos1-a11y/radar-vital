import { describe, expect, it } from "vitest";
import { categoryLabel, groupAlerts, hasProgress, matchesAlert, type Alert } from "./mural";

const item = (id: string, patch: Partial<Alert> = {}): Alert => ({
  id, client_name: "Clínica Exemplo", unit: "Igarapé-Açu", alert_type: "notificacao", event_kind: "prazo_revisado",
  summary: "Resposta da unidade", original_date: "2026-12-08", status: "Em análise",
  proven_deadline: null, deadline_evidence: null, next_step: "Conferir processo",
  review_state: "published", review_reason: null, is_historical: false, notify: false,
  read_at: null, pinned_at: null, completed_at: null, ...patch,
});
const date = "2026-12-08T18:00:00Z";

describe("mural privado", () => {
  it("exibe cada alerta em um único grupo e não confunde ids distintos", () => {
    const repeated = item("a");
    const { pinned, unread, open, completed, historical } = groupAlerts([
      repeated, repeated, item("b", { read_at: date }),
      item("c", { pinned_at: date }),
      item("d", { completed_at: date, pinned_at: date }),
      item("e", { is_historical: true }),
      item("f"),
    ]);
    expect(pinned.map(({ id }) => id)).toEqual(["c"]);
    expect(unread.map(({ id }) => id)).toEqual(["a", "f"]);
    expect(open.map(({ id }) => id)).toEqual(["b"]);
    expect(completed.map(({ id }) => id)).toEqual(["d"]);
    expect(historical.map(({ id }) => id)).toEqual(["e"]);
  });

  it("não promove registros em revisão e preserva a moderação administrativa", () => {
    const pending = item("r", { review_state: "in_review", pinned_at: date });
    expect(groupAlerts([pending]).review).toEqual([]);
    expect(groupAlerts([pending], true).review).toEqual([pending]);
    expect(groupAlerts([pending], true).pinned).toEqual([]);
  });

  it("mantém a retrospectiva separada, mas permite priorizar uma pendência histórica", () => {
    const historical = item("h", { is_historical: true });
    const pinned = { ...historical, pinned_at: date };
    expect(groupAlerts([historical]).historical).toEqual([historical]);
    expect(groupAlerts([pinned]).pinned).toEqual([pinned]);
    const closed = { ...pinned, pinned_at: null, completed_at: date };
    expect(groupAlerts([closed]).completed).toEqual([closed]);
  });

  it("não inventa o estado de leitura quando o servidor não expõe o progresso", () => {
    const legacy = item("old", { read_at: undefined, pinned_at: undefined, completed_at: undefined, notify: true });
    expect(hasProgress(legacy)).toBe(false);
    expect(groupAlerts([legacy]).open).toEqual([legacy]);
    expect(hasProgress(item("new"))).toBe(true);
  });

  it("busca por cliente, unidade, categoria e assunto sem exigir acentos", () => {
    const alert = item("a");
    expect(matchesAlert(alert, "clinica igarape-açu notificacao")).toBe(true);
    expect(matchesAlert(alert, "prazo revisado")).toBe(true);
    expect(matchesAlert(alert, "vistoria")).toBe(false);
    expect(categoryLabel("auto_infracao")).toBe(categoryLabel("Auto de infração"));
    expect(categoryLabel("")).toBe("Outros");
  });
});
