import { describe, expect, it } from "vitest";
import { isValidPinFormat, isWeakPin } from "./pinRules";

describe("regras do PIN", () => {
  it("aceita de 4 a 8 números", () => {
    expect(isValidPinFormat("2580")).toBe(true);
    expect(isValidPinFormat("25803691")).toBe(true);
  });
  it("recusa menos de 4, mais de 8 ou letras", () => {
    expect(isValidPinFormat("258")).toBe(false);
    expect(isValidPinFormat("258036914")).toBe(false);
    expect(isValidPinFormat("25a0")).toBe(false);
  });
  it("recusa PIN novo óbvio", () => {
    expect(isWeakPin("1111")).toBe(true);
    expect(isWeakPin("1234")).toBe(true);
    expect(isWeakPin("4321")).toBe(true);
    expect(isWeakPin("2580")).toBe(false);
  });
});
