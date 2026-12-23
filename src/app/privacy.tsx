import { LegalDocument } from '@/features/legal/legal-document';
import { PRIVACY_UPDATED, privacyPolicy } from '@/features/legal/privacy-policy';

export default function PrivacyPolicy() {
  return <LegalDocument updated={PRIVACY_UPDATED} sections={privacyPolicy} />;
}
