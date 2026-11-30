import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { integrationClient as supabase } from "./client";

// This account authorizes only the connector; it never replaces the PIN session.
export function useIntegrationAccount() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    let revision = 0;
    const refresh = async () => {
      const current = ++revision;
      const { data, error: failure } = await supabase.auth.getUser();
      if (!active || current !== revision) return;
      setUser(data.user);
      setError(failure && failure.name !== "AuthSessionMissingError" ? "Não foi possível verificar a conta. Tente entrar novamente." : "");
      setLoading(false);
    };
    const { data: listener } = supabase.auth.onAuthStateChange(() => { queueMicrotask(() => void refresh()); });
    void refresh();
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  return { user, loading, error };
}