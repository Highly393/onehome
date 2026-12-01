import type { IconName } from '@/components/ui';
import type { ListKind } from '@/lib/models';

export const listKindMeta: Record<ListKind, { label: string; icon: IconName; tile: string; filled: IconName }> = {
  grocery: { label: 'Groceries', icon: 'basket-outline', filled: 'basket', tile: '#34C759' },
  household: { label: 'Household', icon: 'home-outline', filled: 'home', tile: '#007AFF' },
  custom: { label: 'Custom', icon: 'list-outline', filled: 'list', tile: '#FF9500' },
};
