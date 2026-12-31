import { RECIPES, RECIPES_BY_ID, type Allergen, type Cuisine, type DietBase, type HealthTag, type Ingredient, type Recipe, type Slot } from './recipes';

export type Diet = 'vegetarian' | 'eggetarian' | 'vegan' | 'jain' | 'pescatarian';

/** The anonymised, combined needs of everyone in the household. */
export interface FoodRules {
  members: number;
  profiles: number;
  diets: Diet[];
  halal: boolean;
  allergies: Allergen[];
  health: HealthTag[];
  cuisines: Cuisine[];
  /** People whose needs this phone can't open yet. Nothing is planned until it can. */
  unreadable?: number;
}

export const EMPTY_RULES: FoodRules = { members: 0, profiles: 0, diets: [], halal: false, allergies: [], health: [], cuisines: [] };

export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner'];

const ALLOWED: Record<Diet, DietBase[]> = {
  vegan: ['vegan'],
  vegetarian: ['vegan', 'veg'],
  jain: ['vegan', 'veg'],
  eggetarian: ['vegan', 'veg', 'egg'],
  pescatarian: ['vegan', 'veg', 'egg', 'fish'],
};

/**
 * Hard rules: every diet at the table, every allergy, and low sugar (diabetes)
 * must all be respected. Everything else only nudges the choice.
 */
export function fits(recipe: Recipe, rules: FoodRules): boolean {
  if (!rules.diets.every((d) => ALLOWED[d].includes(recipe.diet))) return false;
  if (rules.diets.includes('jain') && !recipe.jain) return false;
  if (recipe.allergens.some((a) => rules.allergies.includes(a))) return false;
  if (rules.health.includes('low_sugar') && !recipe.health.includes('low_sugar')) return false;
  return true;
}

/** Why a dish must not be served to this family, or null when it is fine. */
export function unfitReason(recipe: Recipe, rules: FoodRules): string | null {
  if (fits(recipe, rules)) return null;
  const bad = recipe.allergens.filter((a) => rules.allergies.includes(a));
  if (bad.length) return `Contains ${bad.join(', ')}`;
  if (rules.health.includes('low_sugar') && !recipe.health.includes('low_sugar')) return 'Not low in sugar';
  return 'Not right for everyone’s diet';
}

/** Why a dish suits this family, in plain words, for the recipe screen. */
export function reasons(recipe: Recipe, rules: FoodRules): string[] {
  const unfit = unfitReason(recipe, rules);
  if (unfit) return [unfit];
  if (rules.unreadable) return [];
  const out: string[] = [];
  const labels: Partial<Record<HealthTag, string>> = {
    low_sugar: 'Low in sugar',
    low_salt: 'Light on salt',
    heart_healthy: 'Heart-friendly',
    high_protein: 'High in protein',
    low_carb: 'Lower in carbs',
    pcos: 'PCOS-friendly (low GI)',
    light_meals: 'A lighter meal',
  };
  for (const h of recipe.health) if (rules.health.includes(h) && labels[h]) out.push(labels[h]!);
  if (rules.diets.length) out.push(recipe.diet === 'vegan' ? 'Vegan' : recipe.diet === 'veg' ? 'Vegetarian' : 'Fits everyone’s diet');
  if (rules.allergies.length) out.push('Free from your family’s allergens');
  return out;
}

function score(recipe: Recipe, rules: FoodRules): number {
  let s = 0;
  for (const h of rules.health) if (recipe.health.includes(h)) s += 3;
  if (rules.cuisines.length && rules.cuisines.includes(recipe.cuisine)) s += 4;
  return s;
}

/** Small deterministic RNG so the same seed gives the same week. */
export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let k = 0; k < seed.length; k++) {
    h = Math.imul(h ^ seed.charCodeAt(k), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

export function candidates(rules: FoodRules, slot: Slot): Recipe[] {
  // Suggesting anything without knowing every allergy would not be safe.
  if (rules.unreadable) return [];
  return RECIPES.filter((r) => r.slots.includes(slot) && fits(r, rules));
}

export interface PlanEntry {
  day: string; // YYYY-MM-DD
  slot: Slot;
  recipeId: string;
  locked?: boolean;
}

const key = (day: string, slot: Slot) => `${day}|${slot}`;

/**
 * Plans breakfast, lunch and dinner for each day. Locked meals stay put; the
 * rest are picked from dishes that suit everyone, favouring health needs and
 * liked cuisines, and avoiding repeats within three days.
 */
export function planWeek(days: string[], rules: FoodRules, existing: PlanEntry[], seed: string): PlanEntry[] {
  const rand = rng(seed);
  const keep = new Map(existing.filter((e) => e.locked).map((e) => [key(e.day, e.slot), e]));
  const out: PlanEntry[] = [];
  const recent: string[][] = [];

  for (const day of days) {
    const today: string[] = [];
    const avoid = new Set(recent.slice(-2).flat());
    for (const slot of SLOTS) {
      const locked = keep.get(key(day, slot));
      if (locked) {
        out.push(locked);
        today.push(locked.recipeId);
        continue;
      }
      const pool = candidates(rules, slot);
      const fresh = pool.filter((r) => !avoid.has(r.id) && !today.includes(r.id));
      const choices = (fresh.length ? fresh : pool.filter((r) => !today.includes(r.id))).map((r) => ({ r, s: score(r, rules) + rand() * 3 }));
      choices.sort((a, b) => b.s - a.s);
      const pick = choices[0]?.r;
      if (pick) {
        out.push({ day, slot, recipeId: pick.id, locked: false });
        today.push(pick.id);
      }
    }
    recent.push(today);
  }
  return out;
}

/** The next suitable dish for one slot, different from what's there now. */
export function swapFor(current: string, slot: Slot, rules: FoodRules, avoid: string[], seed: string): string | null {
  const rand = rng(seed);
  const pool = candidates(rules, slot).filter((r) => r.id !== current);
  const fresh = pool.filter((r) => !avoid.includes(r.id));
  const list = (fresh.length ? fresh : pool).map((r) => ({ r, s: score(r, rules) + rand() * 6 }));
  list.sort((a, b) => b.s - a.s);
  return list[0]?.r.id ?? null;
}

export interface ShoppingLine {
  name: string;
  quantity: string;
  category: Ingredient['category'];
  note: string;
}

/** Everything the planned meals need, merged by ingredient, ready for a list. */
export function shoppingFor(entries: Pick<PlanEntry, 'recipeId'>[]): ShoppingLine[] {
  const map = new Map<string, { ing: Ingredient; qtys: string[]; dishes: Set<string> }>();
  for (const e of entries) {
    const recipe = RECIPES_BY_ID.get(e.recipeId);
    if (!recipe) continue;
    for (const ing of recipe.ingredients) {
      const k = ing.name.toLowerCase();
      const row = map.get(k) ?? { ing, qtys: [], dishes: new Set<string>() };
      row.qtys.push(ing.qty);
      row.dishes.add(recipe.name);
      map.set(k, row);
    }
  }
  return [...map.values()]
    .map(({ ing, qtys, dishes }) => ({
      name: ing.name,
      quantity: qtys.length === 1 ? qtys[0]! : qtys.join(' + ').length <= 30 ? qtys.join(' + ') : `for ${qtys.length} dishes`,
      category: ing.category,
      note: `For ${[...dishes].slice(0, 3).join(', ')}${dishes.size > 3 ? ` and ${dishes.size - 3} more` : ''}`,
    }))
    .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** A one-line summary of the household's rules, e.g. "Vegetarian · no nuts · low sugar". */
export function rulesSummary(rules: FoodRules): string {
  const parts: string[] = [];
  const dietNames: Record<Diet, string> = { vegan: 'Vegan', vegetarian: 'Vegetarian', jain: 'Jain', eggetarian: 'Eggetarian', pescatarian: 'Pescatarian' };
  for (const d of rules.diets) parts.push(dietNames[d]);
  if (rules.halal) parts.push('Halal');
  for (const a of rules.allergies) parts.push(`no ${a}`);
  const healthNames: Partial<Record<HealthTag, string>> = { low_sugar: 'low sugar', low_salt: 'low salt', heart_healthy: 'heart-friendly', high_protein: 'high protein', low_carb: 'low carb', pcos: 'PCOS-friendly', light_meals: 'lighter meals' };
  for (const h of rules.health) if (healthNames[h]) parts.push(healthNames[h]!);
  return parts.join(' · ');
}

/** The fields of a personal food profile the rules come from. */
export interface ProfileForRules {
  diet: string;
  halal: boolean;
  allergies: string[];
  health: string[];
  cuisines: string[];
  goal: string | null;
}

/** The part of a profile the family planner needs: no weight, no name. */
export function rulesFromProfile(p: ProfileForRules): Omit<FoodRules, 'members' | 'profiles'> {
  return {
    diets: p.diet === 'any' ? [] : [p.diet as FoodRules['diets'][number]],
    halal: p.halal,
    allergies: p.allergies as FoodRules['allergies'],
    health: [...new Set([...(p.health as FoodRules['health']), ...(p.goal === 'lose' ? (['light_meals'] as const) : [])])],
    cuisines: p.cuisines as FoodRules['cuisines'],
  };
}

/** Combine everyone's anonymous rules. */
export function combineRules(shares: Omit<FoodRules, 'members' | 'profiles'>[], members: number): FoodRules {
  const u = <T,>(xs: T[][]) => [...new Set(xs.flat())];
  return {
    members,
    profiles: shares.length,
    diets: u(shares.map((s) => s.diets ?? [])),
    halal: shares.some((s) => s.halal),
    allergies: u(shares.map((s) => s.allergies ?? [])),
    health: u(shares.map((s) => s.health ?? [])),
    cuisines: u(shares.map((s) => s.cuisines ?? [])),
  };
}

/**
 * A few different dishes that suit everyone for one meal, to open a family
 * vote with. Favours health needs and liked cuisines, skips `avoid`.
 */
export function ideasFor(slot: Slot, rules: FoodRules, avoid: string[], seed: string, count = 3): string[] {
  const rand = rng(seed);
  const pool = candidates(rules, slot);
  const fresh = pool.filter((r) => !avoid.includes(r.id));
  return (fresh.length >= count ? fresh : pool)
    .map((r) => ({ r, s: score(r, rules) + rand() * 6 }))
    .sort((a, b) => b.s - a.s)
    .slice(0, count)
    .map(({ r }) => r.id);
}
