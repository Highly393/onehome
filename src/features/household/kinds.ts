import type { IconName } from '@/components/ui';
import type { HouseholdKind } from '@/lib/models';

export const householdKinds: { value: HouseholdKind; label: string; icon: IconName }[] = [
  { value: 'family', label: 'Family', icon: 'people-outline' },
  { value: 'couple', label: 'Couple', icon: 'heart-outline' },
  { value: 'single_parent', label: 'Single parent', icon: 'person-outline' },
  { value: 'multi_generational', label: 'Multi-generational', icon: 'git-network-outline' },
  { value: 'shared_home', label: 'Shared home', icon: 'business-outline' },
];
