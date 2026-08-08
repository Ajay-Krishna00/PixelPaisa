import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/lib/supabase";
import { clearLocalData } from "@/data/db";
import { materialiseRecurring } from "@/data/recurring";
import { seedCategoriesIfNeeded } from "@/data/seed";
import { resetSyncState, runSync, startSyncEngine, stopSyncEngine } from "@/data/sync";

/**
 * Session + first-run boot.
 *
 * Signup deliberately calls `supabase.auth.signUp()` and nothing else — unlike
 * SafeBite's `lib/auth.ts`, which also inserts rows into public.Users and
 * public.Shopkeepers. Keeping PixelPaisa out of SafeBite's tables was an
 * explicit decision; the consequence is that an account created here has no
 * SafeBite profile row, so opening SafeBite with it lands on that app's
 * onboarding screen. Accounts created in SafeBite work here with no friction.
 */

interface AuthValue {
  session: Session | null;
  userId: string | null;
  /** True until the initial session lookup resolves — gates the whole router. */
  loading: boolean;
  booting: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string) => Promise<{ error: string | null; needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [booting, setBooting] = useState(false);
  const bootedFor = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      setSession(data.session);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setLoading(false);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  /**
   * First-run sequence for a signed-in user, in this order and no other:
   *   1. one full sync, so we know what the account already has;
   *   2. seed default categories only if the account has none anywhere
   *      (checking after the pull is what stops device #2 duplicating them);
   *   3. materialise any recurring transactions that came due while away;
   *   4. start the background sync engine.
   */
  useEffect(() => {
    if (!userId || bootedFor.current === userId) return;
    bootedFor.current = userId;

    let cancelled = false;
    setBooting(true);

    (async () => {
      try {
        if (navigator.onLine) await runSync();
        if (cancelled) return;

        await seedCategoriesIfNeeded(userId);
        if (cancelled) return;

        await materialiseRecurring(userId);
      } catch {
        // Offline or a transient failure. The app still works entirely from
        // Dexie; the sync engine will catch up on its own.
      } finally {
        if (!cancelled) {
          startSyncEngine();
          setBooting(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    return { error: error?.message ?? null };
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) return { error: error.message, needsConfirmation: false };
    // No session back means the project requires email confirmation.
    return { error: null, needsConfirmation: data.session === null };
  }, []);

  const signOut = useCallback(async () => {
    stopSyncEngine();
    await supabase.auth.signOut();
    // Wipe IndexedDB: RLS protects the server, but the local cache would
    // otherwise be readable by whoever signs in next on this device.
    await clearLocalData();
    resetSyncState();
    bootedFor.current = null;
  }, []);

  const value = useMemo<AuthValue>(
    () => ({ session, userId, loading, booting, signIn, signUp, signOut }),
    [session, userId, loading, booting, signIn, signUp, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

/** Convenience for the many screens that only need the id and know it exists. */
export function useUserId(): string {
  const { userId } = useAuth();
  if (!userId) throw new Error("useUserId called outside an authenticated route");
  return userId;
}
