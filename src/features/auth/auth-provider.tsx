import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

import { unwrap } from '@/lib/errors';
import type { Profile } from '@/lib/models';
import { supabase } from '@/lib/supabase';

interface AuthState {
  session: Session | null;
  /** True until the persisted session has been restored from secure storage. */
  initializing: boolean;
  profile: Profile | null;
  profileLoading: boolean;
  refreshProfile: () => Promise<unknown>;
  /** Set when the app was opened from a password-recovery link. */
  recovering: boolean;
  setRecovering: (v: boolean) => void;
}

const RECOVERING_KEY = 'onehome.recovering';

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [recovering, setRecoveringState] = useState(false);
  // Remembered across a reload or a closed app, so a reset can't be skipped
  // half way and leave the old password in place.
  const setRecovering = useCallback((on: boolean) => {
    setRecoveringState(on);
    (on ? AsyncStorage.setItem(RECOVERING_KEY, '1') : AsyncStorage.removeItem(RECOVERING_KEY)).catch(() => undefined);
  }, []);
  const queryClient = useQueryClient();

  useEffect(() => {
    let mounted = true;
    Promise.all([supabase.auth.getSession(), AsyncStorage.getItem(RECOVERING_KEY).catch(() => null)])
      .then(([{ data }, pending]) => {
        if (!mounted) return;
        if (pending && data.session) setRecoveringState(true);
        setSession(data.session);
      })
      .finally(() => mounted && setInitializing(false));

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') {
        setRecovering(false);
        queryClient.clear();
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient, setRecovering]);

  const userId = session?.user.id;
  const profileQuery = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap(await supabase.from('profiles').select('*').eq('id', userId!).single()),
  });

  const value = useMemo<AuthState>(
    () => ({
      session,
      initializing,
      profile: profileQuery.data ?? null,
      profileLoading: !!userId && profileQuery.isPending,
      refreshProfile: () => profileQuery.refetch(),
      recovering,
      setRecovering,
    }),
    [session, initializing, profileQuery, userId, recovering, setRecovering],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useUserId(): string {
  const { session } = useAuth();
  if (!session) throw new Error('useUserId requires a signed-in user');
  return session.user.id;
}
