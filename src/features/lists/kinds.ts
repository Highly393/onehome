import type { IconName } from '@/components/ui';
import type { ListKind } from '@/lib/models';

export const listKindMeta: Record<ListKind, { label: string; icon: IconName }> = {
  grocery: { label: 'Groceries', icon: 'basket-outline' },
  household: { label: 'Household', icon: 'home-outline' },
  custom: { label: 'Custom', icon: 'list-outline' },
};
