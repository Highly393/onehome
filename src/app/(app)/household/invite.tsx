import { EmptyState, Screen } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { InvitePanel } from '@/features/household/invite-panel';
import { can } from '@/features/household/permissions';

export default function Invite() {
  const household = useCurrentHousehold();
  if (!can.manageHousehold(household.role)) {
    return <Screen><EmptyState icon="lock-closed-outline" title="Admins only" message="Ask a parent or the household owner to send invitations." /></Screen>;
  }
  return (
    <Screen>
      <InvitePanel householdId={household.id} householdName={household.name} myRole={household.role} />
    </Screen>
  );
}
