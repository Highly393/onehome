import { LegalDocument } from '@/features/legal/legal-document';
import { TERMS_UPDATED, terms } from '@/features/legal/terms';

export default function Terms() {
  return <LegalDocument updated={TERMS_UPDATED} sections={terms} />;
}
