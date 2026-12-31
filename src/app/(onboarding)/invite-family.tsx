import { Redirect, router } from 'expo-router';

import { ScreenTitle } from '@/components/brand';
import { Button, Screen } from '@/components/ui';
import { useHousehold } from '@/features/household/household-provider';
import { InvitePanel } from '@/features/household/invite-panel';
import { can } from '@/features/household/permissions';

export default function InviteFamily() {
  const { current } = useHousehold();
  const next = () => router.replace('/profile-setup');
  // Only owners and admins can invite; anyone who joined with a code moves on.
  if (current && !can.manageHousehold(current.role)) return <Redirect href="/profile-setup" />;
  return (
    <Screen edgeTop footer={<Button label="Continue" variant="secondary" onPress={next} testID="invite-continue" />}>
      <ScreenTitle step="Step 2 of 3" title="Invite your family" subtitle="Each person gets their own secure, single-use code. You can always do this later from Household settings." />
      {current ? (
        <InvitePanel householdId={current.id} householdName={current.name} myRole={current.role} />
      ) : null}
    </Screen>
  );
}
