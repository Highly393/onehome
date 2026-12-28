/**
 * Everyday wording, turned into the plain form the rules in understand.ts read.
 * Rewrites only reorder or rename words; they never add a date, time or number.
 * Tested in src/__tests__/assistant-casual.test.ts.
 */

const WHEN_WORD = /\b(today|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|\d)/i;

export function casual(input: string): string {
  let t = input
    .replace(/^(can|could|will|would)\s+u\b/i, '$1 you')
    .replace(/^(?:yo|so|um+|uh+)[,\s]+(?=\S)/i, '')
    // "tell everyone dinner is at 8" is about dinner, not about telling.
    .replace(/^tell\s+(?:everyone|everybody|the\s+family)\s+(?:that\s+)?(?!to\b|about\b)/i, '')
    .replace(/^(?:we|i)(?:'ve|\s+have)?\s+(?:just\s+)?(?:ran|run)\s+out\s+of\b/i, "we're out of")
    .replace(/^(?:set\s+)?(?:a\s+)?timer\s+(?:for\s+)?(?=\d|an?\s)/i, 'remind me to check the timer in ');

  // "in 2 hours remind me to leave" → "remind me to leave in 2 hours".
  const timeFirst = /^(in\s+(?:\d+|an?)\s+(?:minutes?|mins?|hours?|hrs?|days?)|tomorrow|tonight|on\s+\w+day|at\s+\d{1,2}(?::\d\d)?\s*(?:[ap]\.?m\.?)?)[,\s]+(remind\s+(?:me|us|everyone)\b.+)$/i.exec(t);
  if (timeFirst) t = `${timeFirst[2]} ${timeFirst[1]}`;

  // "dentist moved to Monday" → "move dentist to Monday".
  const moved = /^(?!(?:i|we)\b)(.+?)\s+(?:(?:has|is|got)\s+)?(?:been\s+)?(?:moved|changed|rescheduled|pushed)\s+to\s+(.+)$/i.exec(t);
  if (moved && WHEN_WORD.test(moved[2]!)) t = `move ${moved[1]} to ${moved[2]}`;

  const span = /^(?:(?:what(?:'s|s|\s+is|\s+does)\s+)?(?:my|our)\s+(day|week)\s+(?:look(?:ing)?(?:\s+like)?)|what(?:'s|s|\s+does)\s+(?:my|our)\s+(day|week)\s+look\s+like|how(?:'s|\s+is)\s+(?:my|our)\s+(day|week)(?:\s+looking)?|how\s+busy\s+is\s+(?:my|our)\s+(day|week)|(?:summari[sz]e|plan|show\s+me)\s+(?:my|our)\s+(day|week))\??$/i.exec(t);
  if (span) t = `what's on ${span.slice(1).find(Boolean)!.toLowerCase() === 'day' ? 'today' : 'this week'}`;

  return t;
}

export interface Aside {
  reply: string;
  suggestions: string[];
}

/** Things OneHome AI can't do from here, answered honestly instead of guessed at. */
export function aside(lower: string, memberNames: string[]): Aside | null {
  const l = lower.replace(/[!.?,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const say = (reply: string, suggestions: string[] = []) => ({ reply, suggestions });
  if (/^good ?night$/.test(l)) return say('Good night!', ["What's on tomorrow?"]);
  if (/^how are (?:you|u)(?: doing)?$/.test(l)) return say('All good, thanks. What can I sort out for you?', ["What's on today?"]);
  if (/^(?:what(?:'s|s| is) the weather|how(?:'s| is) the weather|will it rain|is it going to rain|how hot)\b/.test(l)) {
    return say('I can’t read the forecast here. It’s on the Weather screen, in the side menu.');
  }
  const where = /^where(?:'s| is| are) (\w+)(?: now| right now)?$/.exec(l);
  if (where && memberNames.some((n) => n.toLowerCase().split(/\s+/)[0] === where[1])) {
    return say('I can’t see locations. Open the side menu, then Family map: it shows people who have turned sharing on.');
  }
  // Wiping a whole day or list in one go is left to the person.
  if (/^(?:clear|clean|empty|wipe|cancel|delete|remove)\b (?:(?:my|the|our) )?(?:whole )?(?:schedule|calendar|everything|all (?:my |the |our )?(?:events|plans))\b/.test(l) || /^clear (?:today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day)$/.test(l)) {
    return say('I only cancel one thing at a time, so nothing is lost by accident. Name the event, like “cancel the dentist”.', ["What's on tomorrow?"]);
  }
  if (/^(?:clear|empty|wipe|delete)(?: (?:the|my|our))? (?:\w+ )?list$/.test(l)) {
    return say('I don’t empty a whole list. Say what you bought, like “I bought milk and eggs”, or open Lists.', ["What's on the shopping list?"]);
  }
  return null;
}
