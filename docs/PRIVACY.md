# OneHome privacy policy

The text shown in the app lives in `src/features/legal/privacy-policy.ts`. This file mirrors it for app store listings. Keep both in sync.

Before publishing, add the publisher's legal name, and replace the Instagram contact (`src/features/legal/contact.ts`) with a support email address once there is one. App stores need a public URL for this policy, which you can host on any free static page.

Last updated 23 December 2026

## Who we are

OneHome is a private organiser for families and shared homes. This policy explains what information the app stores, why, and the choices you have.

## What we collect

Account: your email address and a password. Passwords are never stored in readable form; they are hashed by our authentication provider.

Profile: the display name and colour you choose, your time zone, and when you finished setting up.

Household content you and your family add: households, member roles and titles, calendar events, tasks, shopping lists, reminders, announcements, chat messages (including photos, voice messages and documents you send), family memories (photos and notes you share) and library items.

A push notification token for your phone, if you allow notifications.

If you fill in a food profile (optional): cuisines you like, how you eat, allergies, health needs you choose to share such as low sugar or low salt, and, for adults only, your weight and goal. This is health information, so it gets extra protection (see below). We never collect weight from teens or children.

If you turn on location sharing on the family map (optional): your current position, how accurate it is, and a short place name. Only the latest position is kept, never a history, and it is deleted the moment you turn sharing off.

Sign-in with Google or Apple (optional): your name and email address from that account.

Crash reports: if the app hits an error, it saves a short technical note: the error, where in the code and on which screen it happened, your type of phone, the app version, and which account it was. It never includes what your family wrote, and it is deleted after 30 days.

We do not collect birthdates, phone numbers, home addresses, location history, contacts, your photo library, advertising identifiers or analytics. Only photos you choose to send are uploaded. Children’s accounts hold only a display name and the content they add.

## How we use it

Only to run the app for you and your household: showing shared plans, sending in-app notifications, and keeping everyone in sync.

We do not sell your data, show ads, build profiles of you, or use your content to train AI models. No AI service receives your data.

## Who can see it

Only members of the household it belongs to, according to their role. Private chats are visible only to the two people in them. Library items marked adults only are hidden from teens, children and helpers. Family memories are visible to family members only, never to helpers.

These rules are enforced by the database itself, not just the app. There are no public profiles and no directory of households.

## Food profiles and health information

Your food profile is encrypted on your phone with your own personal key, so only you can read it. Not your family, not household admins, not us.

The meal planner only receives your household’s combined needs, for example “someone avoids nuts” or “someone needs low sugar”, without names, so nobody can tell who has which condition. These are encrypted with your family’s key, so only family phones can read them. Your weight is never shared and is only used to ask for lighter meals if your goal is to lose weight.

Meal plans are made on your phone from OneHome’s own recipe library. No AI service or third party receives this information.

Meal suggestions are general guidance and not medical advice. You can edit or delete your food profile at any time; it is included in “Download my data” and removed when you delete your account.

## Family map, weather and news

Location sharing is off until you turn it on yourself, separately for each household. Nobody, including parents and household admins, can turn it on for you or see a location you haven’t shared. Helpers can share but can’t see the family map. Your position is end-to-end encrypted on your phone, so only your family’s phones can see it. Choose “Approximate” and your phone rounds it to about 1 km before it is encrypted.

Your location is updated only while OneHome is open on your phone. It is never tracked in the background, and locations older than 7 days are hidden and removed.

For weather, the phone sends only a rough position (rounded to about 1 km) or your household’s city to Open-Meteo, a free weather service. No name, account or household information is sent.

News headlines are fetched by your phone directly from the public feeds of the outlets you choose. Your choices stay on your phone and OneHome does not record what you read. Articles open in the outlet’s own web page. Children’s accounts don’t see the news feed.

## End-to-end encryption

What your family writes in OneHome is end-to-end encrypted: event, task, list and reminder details, announcements, chat messages, photos, voice messages and documents, library notes and links, family memory photos, names, places and stories, meal plans, food rules and shared locations. It is encrypted on your phone before it is sent, and only your family’s phones hold the key to read it. We, our hosting provider and anyone with access to the database see only scrambled text.

To keep the app working, a few things are not encrypted: people’s names and household names, who belongs to which household and their role, dates and times, who a task is assigned to, done or not-done ticks, fixed categories (for example “birthday” or “urgent”), whether a message has a photo, voice note or document (and a document’s size), and technical ids. Notifications say what happened (for example “New task for you”) but never quote what was written.

You don’t need a password or phrase to open your data. When you sign in on a new phone, a family member’s phone shares the family’s data with it the next time they open OneHome. Anything only you could read (your food profile) starts over on the new phone. If your family wants that kept too, a grown-up can set an optional safe phrase under Security: it is stored encrypted with your family’s key, so we can’t see it or reset it for you, and typing it on a new phone brings everything back.

When someone leaves a household, the family’s key is replaced so they can’t read anything written after they left.

## Where it is stored and how it is protected

Data is stored with Supabase (our database and sign-in provider). Connections are encrypted in transit with TLS, and the database is encrypted at rest by the hosting provider, on top of the end-to-end encryption above.

Photos, voice messages and documents are encrypted on your phone and stored in a private storage area that only the people in that chat can open. Memory photos are encrypted the same way and stored in a private area only your family can open.

On your phone, your sign-in session is kept in the device’s secure keystore (iOS Keychain or Android Keystore), not in plain storage. You can turn on app lock to require Face ID, Touch ID, a fingerprint or your device passcode, and the app hides its content in the app switcher.

To work offline, the app keeps a copy of your household’s information on your phone, readable to the app. Use a phone passcode and, if you like, OneHome’s app lock.

## Reminders and notifications

Reminders are scheduled as notifications on your own device. Signing out removes them.

Push notifications for new messages and household updates are delivered through Expo’s push service and Apple or Google. Because messages are end-to-end encrypted, a push shows who sent it but never the message itself; you can turn chat notifications off in Settings › Notification preferences. Signing out stops pushes to that phone.

## How long we keep it

Your data is kept while your account exists. When you delete your account, your profile, memberships, private chats, messages, photos, voice messages and documents you sent, family memories and photos you shared, devices, reminders and notifications are deleted straight away. Shared household items you created, such as tasks or events, stay with the household and are shown as from a former member. Households you own on your own are deleted with your account.

Backup copies, kept by us or our hosting provider in case something goes wrong, may hold deleted data for a limited time before they are replaced.

## Your choices and rights

Download your data: Settings › Security & privacy › Download my data.

Delete your account: Settings › Security & privacy › Delete account. If you own a household with other members, transfer ownership first.

You can edit your profile at any time and leave any household.

## Children

Children join a household only through an invitation from an adult who manages it. That adult is responsible for consent. We collect the minimum needed and never show children’s information outside their household.

## Changes and contact

If this policy changes we will update the date above and show the new version in the app. For questions or requests about your information, message @onehome491 on Instagram (instagram.com/onehome491).
