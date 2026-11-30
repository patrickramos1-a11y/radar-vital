import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { ClientProvider } from "@/contexts/ClientContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { PinGate } from "@/features/pin-access/PinGate";
const Index = lazy(() => import("./pages/Index"));
const Config = lazy(() => import("./pages/Config"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const JackboxPanel = lazy(() => import("./pages/JackboxPanel"));
const JackboxUnified = lazy(() => import("./pages/JackboxUnified"));
const CentralEntregas = lazy(() => import("./pages/CentralEntregas"));
const Processos = lazy(() => import("./pages/Processos"));

function LegacyPrioritiesRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/processos${search}`} replace />;
}
const UniversoRamos = lazy(() => import("./pages/UniversoRamos"));
const PlanoMestrePreview = lazy(() => import("./pages/PlanoMestrePreview"));
const Auditorias = lazy(() => import("./pages/Auditorias"));
const Tesouro = lazy(() => import("./pages/Tesouro"));
const PublicNotices = lazy(() => import("./pages/PublicNotices"));
const CommentsPanel = lazy(() => import("./pages/CommentsPanel"));
const RelatoriosPdf = lazy(() => import("./pages/RelatoriosPdf"));
const TVMode = lazy(() => import("./pages/TVMode"));
const NotFound = lazy(() => import("./pages/NotFound"));
const IntegrationLogin = lazy(() => import("./features/ramon-oauth/IntegrationLogin"));
const IntegrationResetPassword = lazy(() => import("./features/ramon-oauth/IntegrationResetPassword"));
const IntegrationConnection = lazy(() => import("./features/ramon-oauth/IntegrationConnection"));
const OAuthConsent = lazy(() => import("./features/ramon-oauth/OAuthConsent"));



const queryClient = new QueryClient();

const App = () => {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("atualizar")) {
      url.searchParams.delete("atualizar");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">Carregando…</div>}>
          <Routes>
            <Route path="/integracoes/login" element={<IntegrationLogin />} />
            <Route path="/integracoes/reset-password" element={<IntegrationResetPassword />} />
            <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
            <Route path="/integracoes/ramon" element={<PinGate><IntegrationConnection /></PinGate>} />
            <Route path="*" element={
          <PinGate>
          <ClientProvider>
              <Toaster />
              <Sonner />
              <Suspense
                fallback={
                  <div className="grid min-h-screen place-items-center bg-background text-sm text-muted-foreground">
                    Carregando painel...
                  </div>
                }
              >
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/avisos" element={<PublicNotices />} />
                  <Route path="/comentarios" element={<CommentsPanel />} />
                  <Route path="/relatorios-pdf" element={<RelatoriosPdf />} />
                  <Route path="/jackbox" element={<JackboxPanel />} />
                  <Route path="/jackbox-unificado" element={<JackboxUnified />} />
                  <Route path="/central-entregas" element={<CentralEntregas />} />
                  <Route path="/processos" element={<Processos />} />
                  <Route path="/minhas-prioridades" element={<LegacyPrioritiesRedirect />} />
                  <Route path="/universo-ramos" element={<UniversoRamos />} />
                  <Route path="/universo-ramos/plano-mestre" element={<PlanoMestrePreview />} />
                  <Route path="/auditorias" element={<Auditorias />} />
                  <Route path="/tesouro" element={<Tesouro />} />
                  <Route path="/config" element={<Config />} />
                  <Route path="/tv" element={<TVMode />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
          </ClientProvider>
          </PinGate>
            } />
          </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
