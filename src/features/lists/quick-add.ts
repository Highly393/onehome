/** "2 x Milk" / "Milk x2" / "Milk 2kg" → name + quantity. */
export function parseQuickAdd(raw: string): { name: string; quantity: string | null } {
  const text = raw.trim();
  const lead = /^(\d+(?:[.,]\d+)?\s*(?:x|kg|g|l|ml|pcs?|packs?)?)\s+(.+)$/i.exec(text);
  if (lead) return { name: lead[2]!.trim(), quantity: lead[1]!.replace(/\s*x$/i, '').trim() };
  const trail = /^(.+?)\s+(?:x\s*)?(\d+(?:[.,]\d+)?\s*(?:kg|g|l|ml|pcs?|packs?)?)$/i.exec(text);
  if (trail) return { name: trail[1]!.trim(), quantity: trail[2]!.trim() };
  return { name: text, quantity: null };
}
