import { understand, type Context, type Intent } from './understand';
import { parseWhen } from './when';

/**
 * One message can hold several requests: "dentist Friday at 4 and add milk to
 * the list". Each gets its own card. A message is only cut where the next part
 * plainly starts a new request, so "add milk and eggs" stays one.
 */

export interface Part {
  text: string;
  intent: Intent;
}

/** Words that can only start a new request. */
const STRONG = String.raw`(?:remind\s+(?:me|us|everyone|\w+\s+to)\b|add\s|we\s+need\s|we(?:'re|\s+are)\s+out\s+of\s|(?:we|i)\s+ran\s+out\s+of\s|(?:tell|ask)\s+\w+\s+to\s|schedule\s|cancel\s|move\s|reschedule\s|note\s+that\s|remember\s+that\s|what(?:'s|s)?\s|when(?:'s|\s+is)\s)`;
/** Also start a request, but can continue a to-do: "remind me to pack and book a taxi". */
const WEAK = String.raw`(?:book\s|put\s|set\s|buy\s|delete\s|i\s+need\s+to\s|remember\s+to\s|don't\s+forget\s+to\s)`;
const TODO = /^(?:remind|remember\s+to|don't\s+forget|dont\s+forget|i\s+need\s+to|add\s+(?:a\s+)?task|tell|ask)\b/i;

const JOIN = String.raw`(?:\s*[;\n]\s*|[.!?]\s+|,?\s+(?:and\s+then|then|and\s+also|also|and|plus)\s+|,\s+)`;
const THEN = /,?\s+(?:and\s+then|then)\s+|\s*[;\n]\s*/i;

const DAY_SAID = /\b(today|tonight|tomorrow|tmrw|(mon|tues|wednes|thurs|fri|satur|sun)day|next\s+week|jan|feb|mar(ch)?|apr(il)?|may|june?|july?|aug|sept?|oct|nov|dec|january|february|august|september|october|november|december|\d+(st|nd|rd|th))\b|\d+\/\d+/i;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function cut(text: string, ctx: Context): string[] {
  const re = new RegExp(`${JOIN}(?=(${STRONG}|${WEAK}))`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const left = text.slice(0, m.index).trim();
    const right = text.slice(m.index + m[0].length).trim();
    const weak = new RegExp(`^${WEAK}`, 'i').test(right);
    if (!left || (weak && TODO.test(left)) || understand(left, ctx).type === 'unclear') continue;
    return [left, ...cut(right, ctx)];
  }
  // "meeting tomorrow at 9 and then lunch at 1": two timed things; the second is the same day.
  const then = THEN.exec(text);
  if (then) {
    const left = text.slice(0, then.index).trim();
    let right = text.slice(then.index + then[0].length).trim();
    const a = parseWhen(left, ctx.now, { dayFirst: ctx.dayFirst });
    const b = parseWhen(right, ctx.now, { dayFirst: ctx.dayFirst });
    if (a.hasTime && b.hasTime && a.start) {
      // parseWhen gives a bare time today's date, so look for a day actually said.
      if (!DAY_SAID.test(right)) right = `${right} on ${a.start.getDate()} ${MONTHS[a.start.getMonth()]}`;
      return [left, ...cut(right, ctx)];
    }
  }
  return [text];
}

/** "gym every Monday and Wednesday" is two weekly events. */
function perDay(text: string): string[] {
  const day = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
  const m = new RegExp(`\\bevery\\s+(${day}(?:\\s*(?:,|and|&)\\s*(?:every\\s+)?${day})+)\\b`, 'i').exec(text);
  if (!m) return [text];
  return m[1]!
    .match(new RegExp(day, 'gi'))!
    .map((d) => text.slice(0, m.index) + `every ${d}` + text.slice(m.index + m[0].length));
}

export function understandAll(input: string, ctx: Context): Part[] {
  const whole = input.trim();
  const texts = cut(whole, ctx).flatMap(perDay).slice(0, 6);
  return texts.map((text) => ({ text, intent: understand(text, ctx) }));
}
