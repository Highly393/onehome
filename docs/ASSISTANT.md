# OneHome AI

OneHome AI is the assistant in **the side menu → OneHome AI**. You type or say what you need. It shows a card with what it understood, and nothing is saved until you tap the button.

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
| “Remember the wifi password is …” | Note in Library |
| “What's the wifi password?” | Looks in notes, then the calendar, then tasks |
| “What's on this weekend?” / “What does Omar have tomorrow?” | Calendar answer, with links |
| “When am I free tomorrow?” | Free gaps between 8 am and 9 pm |
| “What's next?”, “What tasks are overdue?”, “Do we need milk?”, “What's for dinner?” | Answers from your data |
| “Plan our meals for next week” | Meal plan from the existing planner, to confirm |
| “Move the dentist to Thursday at 3pm” / “Cancel the dentist on Tuesday” | Finds the event and asks you to confirm |
| “Mark the bins as done” / “Bins done” / “I took the bins out” | Finds the task and asks you to confirm |
| “Holiday 20 to 27 December”, “Camping 28 Dec to 2 Jan”, “School trip Mon to Fri” | One event over several days |
| “Book a table for dinner Friday at 7:30”, “Wake me up at 6” | Words like dinner, party, breakfast or wake decide evening or morning (still shown on the card) |
| “Call the plumber”, “Pay the bill by Friday”, “Water the plants every Sunday”, “Omar to take the bins out” | A task (a job with a clock time, like “Call Mum at 6”, becomes a reminder) |
| “We're low on milk”, “Get bread on the way home”, “2 litres of milk and a loaf of bread” | Shopping items, with amounts |
| “I bought milk and bread”, “Cross eggs off the list” | Ticks those items off the list |
| “Push football back an hour”, “Bring dinner forward by half an hour” | Shifts the event, keeping its length |
| “Cancel my reminder about the oven” | Finds the reminder and asks you to confirm |
| “Set an alarm for 6:30” | A reminder (it notifies; it doesn't ring like an alarm clock) |
| “The door code is 4512”, “Layla is allergic to peanuts” | Note in Library |
| “Hi”, “Thanks”, “What time is it?”, “What's the date?” | Answered straight away |
| “Undo” | Reverses the last thing saved |

## Everyday wording and several requests

- **Several things in one message** get a card each: “Dentist Friday 4pm and add milk to the shopping list”, “gym every Monday and Wednesday”. A message is only split where the next part clearly starts a new request.
- **Casual wording** (“can u…”, “we ran out of milk”, “how busy is my week”) is read the same as the plain form.
- **What it can't do** (read the forecast or locations, wipe a whole day or list) it says plainly.
- **Apple Intelligence** (iPhones with iOS 26 and it turned on): when the rules can't read a message, Apple's on-device model rewords it and the rules read that. A rewording that adds a date, time or number is thrown away. Never Private Cloud Compute.

## Mistakes are easy to fix

- **Not right? Make it a…**: event, task, reminder, shopping and note cards have chips to read the same words as another kind of card.
- **Undo** sits under everything saved (adding, moving, cancelling, ticking off, marking done), or say “undo”.
- **One word, like “eggs” or “dentist”**, gets a few tappable guesses instead of a dead end.
- **After adding an event**, a chip offers a reminder an hour before (or the evening before, for all-day events).

## Privacy

- **Understanding runs on the phone** with fixed rules (`src/features/assistant/`), helped by Apple's on-device model on iPhones that have it. No AI provider is connected. What you type is not sent anywhere.
- **Voice is on-device only.** The mic uses Apple's and Android's speech recognisers with `requiresOnDeviceRecognition`, so audio never goes to Apple or Google servers. If a phone can't do that (some older Android phones, web), the mic stays off and says why. It never falls back to a cloud recogniser.
- **Answers** come from the same rows the other screens read, worked out on the phone. The conversation is kept in memory only and is gone when you leave the screen.
- **Saving** goes through the app's normal save paths and the database's row-level security, so the assistant can never do more than your role allows. Cards also check your role first (children can't add events; teens can only give tasks to themselves).

## No silent mistakes with dates

- Every rule is unit tested: `assistant-when`, `assistant-understand`, `assistant-phrasings`, `assistant-answer`, `assistant-save`, `assistant-combinations` (about 4,500 phrasings, every clock time, every day of the year) and `assistant-screen`.
- Anything with two meanings is shown on the card before saving: “next Friday” (read as next week's Friday), “at 7” (7 am), 5/6 (day/month order from the phone's region), a time that has already passed today (moved to tomorrow), a date without a year that has passed (next year).
- Impossible or contradictory dates block saving: “31 February”, “Friday 5 December” when the 5th is a Saturday, repeats OneHome can't store (“every other Tuesday”, “every weekday”).
- A reminder with no time asks for one; it never picks a time silently.

## Limits

- English only.
- Reminders go off once. “Every day at 8” sets the first one and suggests switching to a repeating task.
- Moving or cancelling is for one-off events. Repeating events are opened instead, so a whole series is never changed by accident.
- Voice needs a new development or store build (the speech module is native). In Expo Go the mic says so; typing works everywhere.
