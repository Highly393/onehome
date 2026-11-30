import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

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

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [recovering, setRecovering] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) setSession(data.session);
      })
      .finally(() => mounted && setInitializing(false));

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') queryClient.clear();
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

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
    [session, initializing, profileQuery, userId, recovering],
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
