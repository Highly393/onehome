import { useQuery } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/features/auth/auth-provider';
import { unwrap } from '@/lib/errors';
import type { Household, MemberWithProfile, Role } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import { useHouseholdRealtime } from './realtime';

const STORAGE_KEY = 'onehome.currentHousehold';

export interface HouseholdWithRole extends Household {
  role: Role;
}

interface HouseholdState {
  households: HouseholdWithRole[];
  loading: boolean;
  error: unknown;
  current: HouseholdWithRole | null;
  role: Role | null;
  members: MemberWithProfile[];
  membersById: Map<string, MemberWithProfile>;
  select: (id: string) => void;
  refetch: () => Promise<unknown>;
}

const HouseholdContext = createContext<HouseholdState | null>(null);

const storage = {
  // SecureStore does nothing in a browser.
  get: async () => (Platform.OS === 'web' ? (globalThis.localStorage?.getItem(STORAGE_KEY) ?? null) : SecureStore.getItemAsync(STORAGE_KEY)),
  set: async (v: string) => (Platform.OS === 'web' ? globalThis.localStorage?.setItem(STORAGE_KEY, v) : SecureStore.setItemAsync(STORAGE_KEY, v)),
};

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    storage.get().then((v) => v && setSelectedId(v)).catch(() => undefined);
  }, []);

  const householdsQuery = useQuery({
    queryKey: ['households', userId],
    enabled: !!userId,
    queryFn: async (): Promise<HouseholdWithRole[]> => {
      const rows = unwrap(
        await supabase
          .from('household_members')
          .select('role, household:households(*)')
          .eq('user_id', userId!)
          .order('joined_at'),
      );
      return rows.flatMap((r) => (r.household ? [{ ...r.household, role: r.role }] : []));
    },
  });

  const households = useMemo(() => householdsQuery.data ?? [], [householdsQuery.data]);
  const current = households.find((h) => h.id === selectedId) ?? households[0] ?? null;

  const membersQuery = useQuery({
    queryKey: ['members', current?.id],
    enabled: !!current,
    queryFn: async (): Promise<MemberWithProfile[]> =>
      unwrap(
        await supabase
          .from('household_members')
          .select('*, profile:profiles(id, display_name, avatar_color)')
          .eq('household_id', current!.id)
          .order('joined_at'),
      ) as MemberWithProfile[],
  });

  useHouseholdRealtime(current?.id ?? null, userId ?? null);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    storage.set(id).catch(() => undefined);
  }, []);

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const value = useMemo<HouseholdState>(
    () => ({
      households,
      loading: !!userId && householdsQuery.isPending,
      error: householdsQuery.error,
      current,
      role: current?.role ?? null,
      members,
      membersById: new Map(members.map((m) => [m.user_id, m])),
      select,
      refetch: () => Promise.all([householdsQuery.refetch(), membersQuery.refetch()]),
    }),
    [households, userId, householdsQuery, current, members, select, membersQuery],
  );

  return <HouseholdContext.Provider value={value}>{children}</HouseholdContext.Provider>;
}

export function useHousehold(): HouseholdState {
  const ctx = useContext(HouseholdContext);
  if (!ctx) throw new Error('useHousehold must be used inside HouseholdProvider');
  return ctx;
}

/** For screens that only render once a household is selected. */
export function useCurrentHousehold(): HouseholdWithRole & { members: MemberWithProfile[]; membersById: Map<string, MemberWithProfile> } {
  const { current, members, membersById } = useHousehold();
  if (!current) throw new Error('No household selected');
  return { ...current, members, membersById };
}
