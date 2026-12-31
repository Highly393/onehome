/** The fields of `next` that differ from what a form opened with. */
export function changedFields<T extends object>(next: T, before: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== before[k as keyof T])) as Partial<T>;
}
