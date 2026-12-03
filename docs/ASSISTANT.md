# OneHome AI

OneHome AI is the assistant in **More → OneHome AI**. You type or say what you need. It shows a card with what it understood, and nothing is saved until you tap the button.

## What it does

| Say or type | What happens |
| --- | --- |
| “Dentist next Tuesday at 4pm” | Event card (title, start, end, all day, repeat, category, place, who's going) |
| “Football every Saturday 10 to 11am until March” | Repeating event |
| “Layla's birthday is 5 March” | Yearly, all-day birthday |
| “Omar needs to take the bins out tomorrow” | Task for Omar, due by the end of tomorrow |
| “Remind me to call Mum at 6pm” / “Remind everyone about…” | Personal or household reminder |
| “Remind Omar to…” | A task for Omar (reminders only alert the person who sets them) |
| “Add milk, 2 kg rice and eggs to the shopping list” | List items; you can remove any, add more or pick another list |
| “Remember the wifi password is …” | Encrypted note in Library |
| “What's the wifi password?” | Looks in notes, then the calendar, then tasks |
| “What's on this weekend?” / “What does Omar have tomorrow?” | Calendar answer, with links |
| “When am I free tomorrow?” | Free gaps between 8 am and 9 pm |
| “What's next?”, “What tasks are overdue?”, “Do we need milk?”, “What's for dinner?” | Answers from your data |
| “Plan our meals for next week” | Meal plan from the existing planner, to confirm |
| “Move the dentist to Thursday at 3pm” / “Cancel the dentist on Tuesday” | Finds the event and asks you to confirm |
| “Mark the bins as done” | Finds the task and asks you to confirm |

## Privacy

- **Understanding runs on the phone** with fixed rules (`src/features/assistant/`). No AI provider is connected. What you type is not sent anywhere.
- **Voice is on-device only.** The mic uses Apple's and Android's speech recognisers with `requiresOnDeviceRecognition`, so audio never goes to Apple or Google servers. If a phone can't do that (some older Android phones, web), the mic stays off and says why. It never falls back to a cloud recogniser.
- **Answers** come from the same encrypted rows the other screens read, decrypted on the phone. The conversation is kept in memory only and is gone when you leave the screen.
- **Saving** goes through the app's normal encrypted paths (`sealFields`) and the database's row-level security, so the assistant can never do more than your role allows. Cards also check your role first (children can't add events; teens can only give tasks to themselves).

## No silent mistakes with dates

- Every rule is unit tested: `assistant-when`, `assistant-understand`, `assistant-answer`, `assistant-save`, `assistant-combinations` (about 4,500 phrasings, every clock time, every day of the year) and `assistant-screen`.
- Anything with two meanings is shown on the card before saving: “next Friday” (read as next week's Friday), “at 7” (7 am), 5/6 (day/month order from the phone's region), a time that has already passed today (moved to tomorrow), a date without a year that has passed (next year).
- Impossible or contradictory dates block saving: “31 February”, “Friday 5 December” when the 5th is a Saturday, repeats OneHome can't store (“every other Tuesday”, “every weekday”).
- A reminder with no time asks for one; it never picks a time silently.

## Limits

- English only.
- Moving or cancelling is for one-off events. Repeating events are opened instead, so a whole series is never changed by accident.
- Voice needs a new development or store build (the speech module is native). In Expo Go the mic says so; typing works everywhere.

## Possible next step

Apple Intelligence (on-device, iOS 26) could rephrase free-form requests into the same structure, as Snap a document does. The tested date rules would stay in charge of dates.
