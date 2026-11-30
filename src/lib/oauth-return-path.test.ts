import { describe, expect, it } from "vitest";
import { oauthReturnPath } from "./oauth-return-path";

describe("OAuth local return boundary", () => {
  it("preserves the consent authorization and fragment", () => {
    expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=demo-123#review")).toBe("/.lovable/oauth/consent?authorization_id=demo-123#review");
  });
  it.each(["//outside.invalid", "/\\outside.invalid", "https://outside.invalid", "/\nunsafe", "/\u0000unsafe", "/.//outside.invalid", null, undefined])("rejects unsafe redirects: %s", (input) => {
    expect(oauthReturnPath(input)).toBe("/");
  });
  it("canonicalizes local paths without decoding them again", () => {
    expect(oauthReturnPath("/folder/../integracoes/ramon?next=%2Fsafe")).toBe("/integracoes/ramon?next=%2Fsafe");
  });
});