import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Collaborator } from "@/types/collaborator";

const STORAGE_KEY = "painel_ac_user";
const TOKEN_KEY = "radar_pin_session";

export type PinResult = "ok" | "wrong" | "weak" | "blocked" | "error";

interface AuthContextType {
  currentUser: Collaborator | null;
  collaborators: Collaborator[];
  loading: boolean;
  isAdmin: boolean;
  /** Active profiles that can sign in, Central-only ones included. */
  loginProfiles: Collaborator[];
  sessionToken: string | null;
  signIn: (collaboratorId: string, pin: string, code?: string) => Promise<PinResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function isPatrickProfile(name: string): boolean {
  return name.trim().toLocaleLowerCase("pt-BR").startsWith("patrick");
}

function mapCollaborator(row: Record<string, unknown>): Collaborator {
  const name = row.name as string;
  return {
    id: row.id as string,
    name,
    email: (row.email as string | null) ?? null,
    color: row.color as string,
    initials: row.initials as string,
    userId: (row.user_id as string | null) ?? null,
    isActive: Boolean(row.is_active),
    role: (row.role as string) === "admin" || isPatrickProfile(name) ? "admin" : "colaborador",
    isCentralOnly: Boolean(row.is_central_only),
    photoUrl: (row.photo_url as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<Collaborator | null>(null);
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  const [loginProfiles, setLoginProfiles] = useState<Collaborator[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [sessionId, setSessionId] = useState<string | null>(null);

  const fetchCollaborators = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("collaborators")
        .select("*")
        .eq("is_active", true)
        .order("name");

      if (error) throw error;

      const mapped = (data ?? []).filter((row) => (row as Record<string, unknown>).is_service_account !== true && (row as Record<string, unknown>).is_service_account !== 1).map((row) =>
        mapCollaborator(row as Record<string, unknown>),
      );
      const visibleCollaborators = mapped.filter(
        (collaborator) => !collaborator.isCentralOnly,
      );
      setCollaborators(visibleCollaborators);
      setLoginProfiles(mapped);
    } catch (error) {
      console.error("Error fetching collaborators:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchCollaborators();

    const channel = supabase
      .channel("collaborators-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "collaborators" },
        () => void fetchCollaborators(),
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [fetchCollaborators]);

  // The server session, not the browser, decides who is signed in.
  useEffect(() => {
    if (!sessionToken) { setSessionId(null); return; }
    let cancelled = false;
    void supabase.rpc("radar_team_session", { p_token: sessionToken }).then(({ data, error }) => {
      if (cancelled || error) return;
      const result = data as { ok?: boolean; collaborator_id?: string } | null;
      if (result?.ok && result.collaborator_id) setSessionId(result.collaborator_id);
      else { localStorage.removeItem(TOKEN_KEY); setSessionToken(null); setSessionId(null); }
    });
    return () => { cancelled = true; };
  }, [sessionToken]);

  const sessionChecked = !sessionToken || sessionId !== null;

  useEffect(() => {
    const user = sessionId ? loginProfiles.find((c) => c.id === sessionId) ?? null : null;
    setCurrentUser(user);
    if (user) localStorage.setItem(STORAGE_KEY, user.name);
    else if (!sessionToken) localStorage.removeItem(STORAGE_KEY);
  }, [loginProfiles, sessionId, sessionToken]);

  const signIn = useCallback(async (collaboratorId: string, pin: string, code?: string): Promise<PinResult> => {
    const { data, error } = await supabase.rpc("radar_team_pin_enter", { p_collaborator: collaboratorId, p_pin: pin, p_code: code || null });
    if (error) return "error";
    const result = data as { ok?: boolean; token?: string; weak?: boolean; blocked?: boolean } | null;
    if (!result?.ok || !result.token) return result?.weak ? "weak" : result?.blocked ? "blocked" : "wrong";
    localStorage.setItem(TOKEN_KEY, result.token);
    setSessionId(collaboratorId);
    setSessionToken(result.token);
    return "ok";
  }, []);

  const signOut = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(STORAGE_KEY);
    setSessionToken(null);
    setSessionId(null);
    if (token) await supabase.rpc("radar_team_pin_exit", { p_token: token });
  }, []);

  const value = useMemo<AuthContextType>(() => {
    return {
      currentUser,
      collaborators,
      loading: loading || !sessionChecked,
      isAdmin: currentUser?.role === "admin",
      loginProfiles,
      sessionToken,
      signIn,
      signOut,
    };
  }, [collaborators, currentUser, loading, loginProfiles, sessionChecked, sessionToken, signIn, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}

export function getCurrentUserName() {
  return localStorage.getItem(STORAGE_KEY) || "Sistema";
}
