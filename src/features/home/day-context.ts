/** Small, pure helpers that give the Home screen its sense of time and place. */

export type SkyPhase = 'dawn' | 'day' | 'dusk' | 'night';

export function skyPhase(now: Date): SkyPhase {
  const h = now.getHours();
  if (h >= 5 && h < 10) return 'dawn';
  if (h >= 10 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'dusk';
  return 'night';
}

/** Gradients drawn from the real sky at each time of day. */
export const skyGradients: Record<SkyPhase, { gradient: string; base: string; icon: 'sunny' | 'partly-sunny' | 'moon' }> = {
  dawn: { gradient: 'linear-gradient(150deg, #FFC56E 0%, #FF8A5B 55%, #E8613C 100%)', base: '#FF8A5B', icon: 'partly-sunny' },
  day: { gradient: 'linear-gradient(160deg, #64C8FF 0%, #2E8BFF 60%, #1E6FE8 100%)', base: '#2E8BFF', icon: 'sunny' },
  dusk: { gradient: 'linear-gradient(150deg, #FF9A62 0%, #D9486F 55%, #5B2A86 100%)', base: '#D9486F', icon: 'partly-sunny' },
  night: { gradient: 'linear-gradient(165deg, #26305F 0%, #121735 60%, #0A0D24 100%)', base: '#121735', icon: 'moon' },
};

export function greetingFor(now: Date): string {
  const h = now.getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Good night';
}

/** A short line that changes with the week, so Home never reads exactly the same. */
export function dayNote(now: Date): string | null {
  const d = now.getDay();
  const h = now.getHours();
  if (d === 1 && h < 12) return 'A fresh week starts here.';
  if (d === 5) return 'Almost the weekend.';
  if (d === 0 || d === 6) return 'Enjoy the weekend together.';
  return null;
}

/** "in 25 min", "in 2 h", "now", or null when it's further than a day away. */
export function countdown(start: Date, end: Date, now: Date): string | null {
  if (start <= now && end > now) return 'now';
  const mins = Math.round((start.getTime() - now.getTime()) / 60_000);
  if (mins < 0) return null;
  if (mins < 1) return 'starting';
  if (mins < 60) return `in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours} h`;
  return null;
}

/** "Today", "Tomorrow", "in 4 days" for the birthday reminder. */
export function daysUntil(target: Date, now: Date): string {
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const days = Math.round((b - a) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return `in ${days} days`;
}
