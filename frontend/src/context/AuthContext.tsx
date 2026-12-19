import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { apiFetch, ApiError } from "../lib/api";
import { isSupabaseConfigured, supabase } from "../lib/supabase";
import { ROLE_LABELS, type Profile, type Role } from "../lib/types";

export interface SignUpInput {
  email: string;
  password: string;
  fullName: string;
  role: Role;
  schoolCode: string;
  className?: string;
}

export interface SignUpResult {
  needsConfirmation: boolean;
  profile: Profile | null;
}

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string, role: Role) => Promise<Profile>;
  signUp: (input: SignUpInput) => Promise<SignUpResult>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchMe(): Promise<Profile> {
  const result = await apiFetch<{ profile: Profile }>("/me");
  return result.profile;
}

async function completeProfile(body: Record<string, unknown>): Promise<Profile> {
  const result = await apiFetch<{ profile: Profile }>("/profile", { method: "POST", body });
  return result.profile;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    try {
      const me = await fetchMe();
      setProfile(me);
      return me;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setProfile(null);
        return null;
      }
      throw error;
    }
  }, []);

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const existing = data.session;
        if (!active) return;
        setSession(existing);
        if (!existing) return;

        try {
          const me = await fetchMe();
          if (active) setProfile(me);
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) {
            // Account exists but the profile row was not created yet. Finish it
            // from the sign-up metadata stored on the auth user.
            const meta = (existing.user.user_metadata ?? {}) as Record<string, unknown>;
            try {
              const created = await completeProfile({
                full_name: typeof meta.full_name === "string" ? meta.full_name : "",
                role: typeof meta.role === "string" ? meta.role : "",
                school_code: typeof meta.school_code === "string" ? meta.school_code : "",
                class_name: typeof meta.class_name === "string" ? meta.class_name : "",
              });
              if (active) setProfile(created);
            } catch {
              if (active) setProfile(null);
            }
          } else if (active) {
            setProfile(null);
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void bootstrap();

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === "SIGNED_OUT" || !nextSession) {
        setSession(null);
        setProfile(null);
      } else {
        setSession(nextSession);
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string, role: Role): Promise<Profile> => {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.");
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message);
    if (!data.session || !data.user) throw new Error("Sign in failed. Check your email and password.");

    let me: Profile;
    try {
      me = await fetchMe();
    } catch (fetchError) {
      if (fetchError instanceof ApiError && fetchError.status === 404) {
        const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>;
        try {
          me = await completeProfile({
            full_name: typeof meta.full_name === "string" ? meta.full_name : "",
            role: typeof meta.role === "string" ? meta.role : role,
            school_code: typeof meta.school_code === "string" ? meta.school_code : "",
            class_name: typeof meta.class_name === "string" ? meta.class_name : "",
          });
        } catch (completeError) {
          await supabase.auth.signOut();
          setSession(null);
          setProfile(null);
          throw completeError;
        }
      } else {
        await supabase.auth.signOut();
        setSession(null);
        setProfile(null);
        throw fetchError;
      }
    }

    if (me.role !== role) {
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      throw new Error(
        `This account is registered as ${ROLE_LABELS[me.role]}. Choose ${ROLE_LABELS[me.role]} to sign in.`,
      );
    }

    setSession(data.session);
    setProfile(me);
    return me;
  }, []);

  const signUp = useCallback(async (input: SignUpInput): Promise<SignUpResult> => {
    if (!isSupabaseConfigured) {
      throw new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to frontend/.env.");
    }
    const schoolCode = input.schoolCode.trim().toUpperCase();
    const className = input.className?.trim() ?? "";
    const { data, error } = await supabase.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        data: {
          full_name: input.fullName.trim(),
          role: input.role,
          school_code: schoolCode,
          class_name: className,
        },
      },
    });
    if (error) throw new Error(error.message);
    if (!data.session) {
      return { needsConfirmation: true, profile: null };
    }

    try {
      const created = await completeProfile({
        full_name: input.fullName.trim(),
        role: input.role,
        school_code: schoolCode,
        class_name: className,
      });
      setSession(data.session);
      setProfile(created);
      return { needsConfirmation: false, profile: created };
    } catch (completeError) {
      await supabase.auth.signOut();
      setSession(null);
      setProfile(null);
      throw completeError;
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      loading,
      configured: isSupabaseConfigured,
      signIn,
      signUp,
      signOut,
      refreshProfile,
    }),
    [session, profile, loading, signIn, signUp, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
