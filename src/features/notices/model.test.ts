import { describe, expect, it } from "vitest";
import { belemDay, compareNotices, formatNoticeDate, parseNoticeBatch, type Notice } from "./model";

const sample = { external_key: "piloto-01", kind: "lembrete", category: "Ambiental", priority: "alta",
  title: "Conferir a evidência", summary: "Exemplo fictício.", due_on: "2026-12-10" };

describe("avisos e lembretes", () => {
  it("valida itens e normaliza os campos opcionais", () => {
    expect(parseNoticeBatch(JSON.stringify([sample]))).toEqual([{ ...sample, next_step: null }]);
    expect(formatNoticeDate(sample.due_on)).toBe("10/12/2026");
  });
  it.each([
    [sample, sample],
    [{ ...sample, due_on: null }],
    [{ ...sample, due_on: "2026-02-30" }],
    [{ ...sample, source_email: "not supported" }],
    [{ ...sample, external_key: "Chave Com Espaço" }],
  ].map((batch) => [batch]))("recusa lote malformado %j", (batch) => {
    expect(() => parseNoticeBatch(JSON.stringify(batch))).toThrow();
  });
  it("usa a data local em Belém e não a virada de dia UTC", () => {
    expect(belemDay(new Date("2026-12-01T02:59:59.000Z"))).toBe("2026-11-30");
    expect(belemDay(new Date("2026-12-01T03:00:00.000Z"))).toBe("2026-12-01");
  });
  it("ordena primeiro os não lidos, depois por prioridade e data", () => {
    const draft = parseNoticeBatch(JSON.stringify([sample]))[0];
    const a: Notice = { ...draft, id: "a", created_at: "2026-11-29T12:00:00Z" };
    const b: Notice = { ...a, id: "b", priority: "normal", due_on: "2026-12-09" };
    const c: Notice = { ...a, id: "c", due_on: "2026-12-09" };
    const d: Notice = { ...c, id: "d" };
    const read = new Set(["d"]);
    expect([a, b, c, d].sort((x, y) => compareNotices(x, y, read)).map(({ id }) => id)).toEqual(["c", "a", "b", "d"]);
  });
});
