import { ScreenTitle } from '@/components/brand';
import { Screen } from '@/components/ui';
import { ProfileForm } from '@/features/profile/profile-form';

export default function ProfileSetup() {
  return (
    <Screen edgeTop>
      <ScreenTitle step="Step 3 of 3" title="Make it yours" subtitle="This is how your family will see you around OneHome." />
      {/* Setting onboarded_at flips the root guard into the main app. */}
      <ProfileForm submitLabel="Enter OneHome" completeOnboarding />
    </Screen>
  );
}
