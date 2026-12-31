import { CONTACT } from './contact';
import type { LegalSection } from './legal-document';

/**
 * The privacy policy shown in the app. Keep in sync with docs/PRIVACY.md.
 * Written to describe what the code actually does; update both when data
 * handling changes.
 */
export const PRIVACY_UPDATED = '31 December 2026';

export const privacyPolicy: LegalSection[] = [
  {
    heading: 'Who we are',
    body: [
      'OneHome is a private organiser for families and shared homes. This policy explains what information the app stores, why, and the choices you have.',
    ],
  },
  {
    heading: 'What we collect',
    body: [
      'Account: your email address and a password. Passwords are never stored in readable form; they are hashed by our authentication provider.',
      'Profile: the display name and colour you choose, your time zone, and when you finished setting up.',
      'Household content you and your family add: households, member roles and titles, calendar events, tasks, shopping lists, reminders, announcements, chat messages (including photos, voice messages and documents you send), family memories (photos and notes you share) and library items.',
      'A push notification token for your phone, if you allow notifications.',
      'If you fill in a food profile (optional): cuisines you like, how you eat, allergies, health needs you choose to share such as low sugar or low salt, and, for adults only, your weight and goal. This is health information, so it gets extra protection (see below). We never collect weight from teens or children.',
      'If you turn on location sharing on the family map (optional): your current position, how accurate it is, and a short place name. Only the latest position is kept, never a history, and it is deleted the moment you turn sharing off.',
      'Sign-in with Google (optional): your name and email address from that account.',
      'Crash reports: if the app hits an error, it saves a short technical note: the error, where in the code and on which screen it happened, your type of phone, the app version, and which account it was. It never includes what your family wrote, and it is deleted after 30 days.',
      'We do not collect birthdates, phone numbers, home addresses, location history, contacts, your photo library, advertising identifiers or analytics about how you use the app. Only photos you choose to send are uploaded. Children’s accounts hold only a display name and the content they add.',
      'Our public website (not the app) counts visits with Vercel Web Analytics, so we can tell whether people find it. It records the page, the site that linked you there, a rough location, and the type of device and browser. It sets no cookies, keeps no name or IP address, and does not follow you to other sites.',
    ],
  },
  {
    heading: 'How we use it',
    body: [
      'Only to run the app for you and your household: showing shared plans, sending in-app notifications, and keeping everyone in sync.',
      'We do not sell your data, show ads, build profiles of you, or use your content to train AI models. No AI service receives your data.',
    ],
  },
  {
    heading: 'Who can see it',
    body: [
      'Only members of the household it belongs to, according to their role. Private chats are visible only to the two people in them. Library items marked adults only are hidden from teens, children and helpers. Family memories are visible to family members only, never to helpers.',
      'These rules are enforced by the database itself, not just the app. There are no public profiles and no directory of households.',
    ],
  },
  {
    heading: 'Food profiles and health information',
    body: [
      'Only you can open your food profile in OneHome. Your family and household admins can’t.',
      'The meal planner only shows your household its combined needs, for example “someone avoids nuts” or “someone needs low sugar”, without names. Your weight is never shared and is only used to ask for lighter meals if your goal is to lose weight.',
      'Meal plans are made on your phone from OneHome’s own recipe library. No AI service or third party receives this information.',
      'Meal suggestions are general guidance and not medical advice. You can edit or delete your food profile at any time; it is included in “Download my data” and removed when you delete your account.',
    ],
  },
  {
    heading: 'Family map, weather and news',
    body: [
      'Location sharing is off until you turn it on yourself, separately for each household. Nobody, including parents and household admins, can turn it on for you or see a location you haven’t shared. Helpers can share but can’t see the family map. Only the other members of your household can see your position. Choose “Approximate” and your phone rounds it to about 1 km before it is sent.',
      'Your location is updated only while OneHome is open on your phone. It is never tracked in the background, and locations older than 7 days are hidden and removed.',
      'For weather, the phone sends only a rough position (rounded to about 1 km) or your household’s city to Open-Meteo, a free weather service. No name, account or household information is sent.',
      'If you turn on your neighbourhood picture (optional, under Appearance), your phone asks OpenStreetMap’s free Overpass service for the streets in a rough area of about 500 m. No name, account or household information is sent. Your house is picked out on your phone, and the picture is kept only on that device. It stays there for your account after you sign out, so it is there when you sign back in, and other accounts are not shown it. Turning it off, or deleting your account on that device, removes it.',
      'News headlines are fetched by your phone directly from the public feeds of the outlets you choose. Your choices stay on your phone and OneHome does not record what you read. Articles open in the outlet’s own web page. Children’s accounts don’t see the news feed.',
    ],
  },
  {
    heading: 'How private your content is',
    body: [
      'What your family writes and adds is end-to-end encrypted: it is locked on your phone before it is sent, with a key that belongs to your family. This covers events, tasks, shopping lists, reminders, announcements, chat messages, photos, voice messages, documents, memories, library items, rewards, meal plans, food profiles and shared locations. The people who run OneHome and our hosting provider store it locked.',
      'Your family picks secret words. Typing them on a new phone, or as a new family member, opens your family’s data. Pick at least three words that others can’t guess: someone with a copy of our database could try guesses. If every family phone is lost and nobody remembers the words, what you added can’t be recovered, by us or anyone.',
      'A few things are not encrypted this way, so we can run the app, and we could read them: names of people and households, email addresses, who is in a household and their role, dates and times, who something is assigned to, whether it is done, choices from fixed lists, meal votes, file sizes and crash reports.',
      'Phones pass your family’s key to the members our database lists, and we publish the app and website code that does the locking. So the protection also depends on us running OneHome honestly.',
      'Notifications say what happened (for example “New task for you”) but never quote what was written.',
      'Things saved between 23 December and 31 December 2026 were not encrypted. Text is locked when a family member who has the key opens the updated app; some items, and the photos and documents uploaded then, stay as they were and we could read them. Delete and add them again to lock them.',
      'When someone leaves a household, they can no longer open anything in it.',
    ],
  },
  {
    heading: 'Where it is stored and how it is protected',
    body: [
      'Data is stored with Supabase (our database and sign-in provider). Connections are encrypted in transit with TLS, and the database is encrypted at rest by the hosting provider, so a stolen disk can’t be read.',
      'Photos, voice messages and documents are stored in a private storage area that only the people in that chat can open. Memory photos are stored in a private area only your family can open.',
      'On your phone, your sign-in session is kept in the device’s secure keystore (iOS Keychain or Android Keystore), not in plain storage. You can turn on app lock to require Face ID, Touch ID, a fingerprint or your device passcode, and the app hides its content in the app switcher.',
      'To work offline, the app keeps a copy of your household’s information on your phone, readable to the app. Use a phone passcode and, if you like, OneHome’s app lock.',
    ],
  },
  {
    heading: 'Reminders and notifications',
    body: [
      'Reminders are scheduled as notifications on your own device. Signing out removes them.',
      'Push notifications for new messages and household updates are delivered through Expo’s push service and Apple or Google. A push shows who sent a message but never the message itself. You can turn chat notifications off in Settings › Notification preferences. Signing out stops pushes to that phone.',
    ],
  },
  {
    heading: 'How long we keep it',
    body: [
      'Your data is kept while your account exists. When you delete your account, your profile, memberships, private chats, messages, photos, voice messages and documents you sent, family memories and photos you shared, devices, reminders and notifications are deleted straight away. Shared household items you created, such as tasks or events, stay with the household and are shown as from a former member. Households you own on your own are deleted with your account.',
      'Backup copies, kept by us or our hosting provider in case something goes wrong, may hold deleted data for a limited time before they are replaced.',
    ],
  },
  {
    heading: 'Your choices and rights',
    body: [
      'Download your data: Settings › Security & privacy › Download my data.',
      'Delete your account: Settings › Security & privacy › Delete account. If you own a household with other members, transfer ownership first.',
      'You can edit your profile at any time and leave any household.',
    ],
  },
  {
    heading: 'Children',
    body: [
      'Children join a household only through an invitation from an adult who manages it. That adult is responsible for consent. We collect the minimum needed and never show children’s information outside their household.',
    ],
  },
  {
    heading: 'Changes and contact',
    body: [
      `If this policy changes we will update the date above and show the new version in the app. For questions or requests about your information, ${CONTACT}.`,
    ],
  },
];
