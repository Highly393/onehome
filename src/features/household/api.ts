import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { unwrap } from '@/lib/errors';
import type { HouseholdKind, Role } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import { removeLeftoverFiles } from './leftover-files';

export function useHouseholdMutations() {
  const qc = useQueryClient();
  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ['households'] });
    qc.invalidateQueries({ queryKey: ['members'] });
    qc.invalidateQueries({ queryKey: ['invitations'] });
    qc.invalidateQueries({ queryKey: ['activity'] });
  };

  return {
    create: useMutation({
      mutationFn: async (v: { name: string; kind: HouseholdKind; timezone: string; title?: string }) =>
        unwrap(
          await supabase.rpc('create_household', {
            p_name: v.name,
            p_kind: v.kind,
            p_timezone: v.timezone,
            p_title: v.title || undefined,
          }),
        ),
      onSuccess: refreshAll,
    }),
    update: useMutation({
      mutationFn: async (v: { id: string; name: string; kind: HouseholdKind }) =>
        unwrap(await supabase.from('households').update({ name: v.name, kind: v.kind }).eq('id', v.id)),
      onSuccess: refreshAll,
    }),
    remove: useMutation({
      mutationFn: async (id: string) => {
        unwrap(await supabase.from('households').delete().eq('id', id));
        // The household is gone either way; files that couldn't be removed stay
        // on the list for next time.
        await removeLeftoverFiles().catch(() => {});
      },
      onSuccess: refreshAll,
    }),
    accept: useMutation({
      mutationFn: async (v: { code: string; title?: string }) =>
        unwrap(await supabase.rpc('accept_invitation', { p_code: v.code, p_title: v.title || undefined })),
      onSuccess: refreshAll,
    }),
    invite: useMutation({
      mutationFn: async (v: { householdId: string; role: Role; email?: string }) => {
        const rows = unwrap(
          await supabase.rpc('create_invitation', {
            p_household: v.householdId,
            p_role: v.role,
            p_email: v.email || undefined,
          }),
        );
        const row = rows[0];
        if (!row) throw new Error('Could not create the invitation');
        return row;
      },
      onSuccess: refreshAll,
    }),
    revokeInvite: useMutation({
      mutationFn: async (id: string) =>
        unwrap(await supabase.from('household_invitations').update({ revoked_at: new Date().toISOString() }).eq('id', id)),
      onSuccess: refreshAll,
    }),
    updateMember: useMutation({
      mutationFn: async (v: { householdId: string; userId: string; role?: Role; title?: string }) =>
        unwrap(
          await supabase.rpc('update_member', {
            p_household: v.householdId,
            p_user: v.userId,
            p_role: v.role,
            p_title: v.title,
          }),
        ),
      onSuccess: refreshAll,
    }),
    removeMember: useMutation({
      mutationFn: async (v: { householdId: string; userId: string }) =>
        unwrap(await supabase.rpc('remove_member', { p_household: v.householdId, p_user: v.userId })),
      onSuccess: refreshAll,
    }),
    transferOwnership: useMutation({
      mutationFn: async (v: { householdId: string; userId: string }) =>
        unwrap(await supabase.rpc('transfer_ownership', { p_household: v.householdId, p_new_owner: v.userId })),
      onSuccess: refreshAll,
    }),
  };
}

export async function previewInvitation(code: string) {
  const rows = unwrap(await supabase.rpc('preview_invitation', { p_code: code }));
  return rows[0] ?? null;
}

export function useInvitations(householdId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['invitations', householdId],
    enabled,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('household_invitations')
          .select('id, household_id, role, email, created_by, expires_at, accepted_by, accepted_at, revoked_at, created_at')
          .eq('household_id', householdId)
          .is('accepted_at', null)
          .is('revoked_at', null)
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false }),
      ),
  });
}

export function useProfileMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; display_name?: string; avatar_color?: string; timezone?: string; onboarded_at?: string }) => {
      const { id, ...patch } = v;
      return unwrap(await supabase.from('profiles').update(patch).eq('id', id));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['profile'] });
      qc.invalidateQueries({ queryKey: ['members'] });
    },
  });
}
