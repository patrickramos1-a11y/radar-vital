import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { activeModule, activeView } from "@/components/layout/navigationModel";
import { publicNotices } from "@/features/public-notices/notices";
import PublicNotices from "./PublicNotices";

vi.mock("@/components/layout/AppLayout", () => ({
  AppLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

describe("Avisos e Lembretes públicos", () => {
  it("abre no Painel AC e indica a aba no endereço direto", () => {
    const module = activeModule("/avisos");
    expect(module.key).toBe("painel");
    expect(activeView(module, "/avisos", "")).toBe("avisos");
  });

  it("mostra alertas por empresa e lembretes primeiro, mantendo comunicados separados", () => {
    render(<PublicNotices />);
    expect(screen.getByRole("heading", { name: "Avisos e Lembretes" })).toBeInTheDocument();
    const alert = publicNotices.find((item) => item.kind === "alerta")!;
    const reminder = publicNotices.find((item) => item.kind === "lembrete")!;
    const announcement = publicNotices.find((item) => item.kind === "comunicado")!;
    expect(screen.getByText(alert.company!)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: alert.title })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: reminder.title })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: announcement.title })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Comunicados" }));
    expect(screen.queryByRole("heading", { name: alert.title })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fonte/ })).toHaveAttribute("href", announcement.source.url);
    expect(screen.queryByRole("button", { name: /login|entrar/i })).not.toBeInTheDocument();
  });

  it("mantém as referências em endereços oficiais HTTPS, sem URLs de arquivos privados", () => {
    expect(new Set(publicNotices.map((item) => item.id)).size).toBe(publicNotices.length);
    for (const notice of publicNotices) {
      const url = new URL(notice.source.url);
      expect(url.protocol).toBe("https:");
      expect(url.hostname).toMatch(/^(agenciapara\.com\.br|[a-z0-9.-]+\.pa\.gov\.br|www\.ioepa\.com\.br)$/);
      expect(url.username).toBe("");
      expect(url.password).toBe("");
    }
  });
});
