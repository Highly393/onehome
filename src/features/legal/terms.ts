import { CONTACT } from './contact';
import type { LegalSection } from './legal-document';

/**
 * The terms of use shown in the app. docs/TERMS.md mirrors them and lists what
 * a lawyer still needs to settle. Update both together.
 */
export const TERMS_UPDATED = '23 December 2026';

export const terms: LegalSection[] = [
  {
    heading: 'About these terms',
    body: [
      'These terms are the agreement between you and the publisher of OneHome. By creating an account or using the app, you agree to them. If you don’t agree, please don’t use OneHome.',
      'The privacy policy explains what information the app stores and why.',
    ],
  },
  {
    heading: 'Your account',
    body: [
      'Give a real email address, keep your password to yourself, and tell us if you think someone else has got into your account.',
      'You must be an adult to create a household. Children and teens may join only when invited by an adult who manages the household. That adult is responsible for their use of the app and for giving consent for them.',
    ],
  },
  {
    heading: 'Your household and what you add',
    body: [
      'What you and your family add stays yours. You allow us to store it and pass it between your household’s phones, only so the app can work.',
      'The people who manage a household decide who joins, what role they have and who is removed. Only invite people you trust: they can see what is shared with the household.',
      'Content is end-to-end encrypted, so we can’t read it and we can’t recover it for you. If everyone in the family loses their phones and no safe phrase was set, it may be gone for good. Keep your own copy of anything you can’t afford to lose.',
    ],
  },
  {
    heading: 'Using OneHome fairly',
    body: [
      'Please don’t use OneHome to break the law, to harass, threaten or secretly track anyone, to share content that harms or exploits children, to upload viruses, or to get into accounts or data that aren’t yours. Don’t overload the service or try to get around its limits.',
      'Location sharing must be each person’s own choice.',
      'We may suspend or close an account that breaks these rules.',
    ],
  },
  {
    heading: 'What OneHome is not',
    body: [
      'OneHome is not an emergency service. Don’t rely on it to call for help or to know where someone is in an emergency.',
      'Reminders and notifications can be late or missed, for example when a phone is off or has no signal. Don’t rely on them alone for medicine or anything where a missed reminder could cause harm.',
      'Meal suggestions are general guidance, not medical advice. Always check the ingredients yourself if someone has an allergy.',
      'Weather and news come from other providers, and we don’t check them.',
    ],
  },
  {
    heading: 'Price and changes to the app',
    body: [
      'OneHome is free to use today. If we ever add paid features, we will tell you the price first and you will choose whether to pay.',
      'We may add, change or remove features. If we plan to close OneHome, we will give reasonable notice in the app so you can download your data.',
    ],
  },
  {
    heading: 'Our responsibility',
    body: [
      'We work to keep OneHome safe and running, but we provide it as it is and can’t promise it will always be available or free of mistakes.',
      'As far as the law allows, we aren’t responsible for losses we couldn’t reasonably have foreseen, or for losses caused by relying on the app in the ways described under “What OneHome is not”. Nothing here takes away rights that the law gives you and that can’t be limited.',
    ],
  },
  {
    heading: 'Leaving',
    body: [
      'You can stop at any time: Settings › Security & privacy › Delete account. The privacy policy says what is deleted and what stays with your household.',
    ],
  },
  {
    heading: 'Changes and contact',
    body: [
      'If these terms change, we will update the date above and show the new version in the app. If a change matters to your rights, we will tell you in the app before it applies.',
      `For questions, ${CONTACT}.`,
    ],
  },
];
