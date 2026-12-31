import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { supabase } from '@/lib/supabase';

const TABLE_KEYS: Record<string, string[]> = {
  // Someone joined, left or changed role: every member list, picker and count follows.
  household_members: ['members', 'households', 'rewards'],
  tasks: ['tasks', 'dashboard', 'activity'],
  events: ['events', 'dashboard', 'activity'],
  shopping_items: ['items', 'lists', 'dashboard'],
  announcements: ['announcements', 'dashboard', 'activity'],
  meal_plans: ['meal-plan', 'meal-today', 'meal-votes'],
  meal_options: ['meal-votes'],
  meal_votes: ['meal-votes'],
  memories: ['memories'],
  memory_photos: ['memories'],
  point_entries: ['rewards'],
  reward_claims: ['rewards'],
  rewards: ['rewards'],
  shopping_lists: ['lists', 'dashboard'],
  reminders: ['reminders', 'dashboard'],
  library_items: ['library'],
};

/**
 * Subscribes to household changes and invalidates the matching queries so
 * every member sees updates without refreshing. RLS applies to realtime, so
 * only rows the user may read are delivered.
 */
export function useHouseholdRealtime(householdId: string | null, userId: string | null) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!householdId || !userId) return;
    const invalidate = (keys: string[]) => {
      for (const k of keys) queryClient.invalidateQueries({ queryKey: [k] });
    };

    const channel = supabase.channel(`household:${householdId}`);
    for (const [table, keys] of Object.entries(TABLE_KEYS)) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` },
        () => invalidate(keys),
      );
      // A deleted row only says which id went, so the filter above never
      // matches it; without this, deletes stayed on everyone else's screen.
      channel.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, () => invalidate(keys));
    }
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      () => invalidate(['notifications', 'dashboard']),
    );
    channel.subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, userId, queryClient]);
}
