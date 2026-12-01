import { candidates, EMPTY_RULES, fits, planWeek, rulesSummary, shoppingFor, swapFor, type FoodRules } from '@/features/meals/planner';
import { RECIPES, RECIPES_BY_ID } from '@/features/meals/recipes';

const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
const rules = (r: Partial<FoodRules>): FoodRules => ({ ...EMPTY_RULES, ...r });

describe('recipe library', () => {
  it('has unique, well-formed ids and every dish has ingredients and steps', () => {
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(RECIPES.length);
    for (const r of RECIPES) {
      expect(r.id).toMatch(/^[a-z0-9_]{2,60}$/);
      expect(r.ingredients.length).toBeGreaterThan(0);
      expect(r.steps.length).toBeGreaterThan(0);
    }
  });

  it('marks Jain dishes only when they skip onion, garlic and root vegetables', () => {
    const banned = /onion|garlic|potato|carrot|beetroot|ginger-garlic|sweet potato/i;
    for (const r of RECIPES.filter((x) => x.jain)) {
      for (const ing of r.ingredients) expect(`${r.id}: ${ing.name}`).not.toMatch(banned);
    }
  });

  it('never tags a dairy, egg or meat dish as vegan', () => {
    const animal = /paneer|yoghurt|(?<!coconut )milk|butter|feta|parmesan|labneh|egg|chicken|lamb|fish|prawn|salmon|hammour|ghee/i;
    for (const r of RECIPES.filter((x) => x.diet === 'vegan')) {
      for (const ing of r.ingredients) expect(`${r.id}: ${ing.name}`).not.toMatch(animal);
    }
  });
});

describe('fits', () => {
  it('respects the strictest diet at the table', () => {
    const veg = rules({ diets: ['vegetarian'] });
    expect(fits(RECIPES_BY_ID.get('chicken_curry')!, veg)).toBe(false);
    expect(fits(RECIPES_BY_ID.get('palak_paneer')!, veg)).toBe(true);
    expect(fits(RECIPES_BY_ID.get('palak_paneer')!, rules({ diets: ['vegetarian', 'vegan'] }))).toBe(false);
    expect(fits(RECIPES_BY_ID.get('masala_omelette')!, rules({ diets: ['eggetarian'] }))).toBe(true);
  });

  it('keeps Jain meals free of onion and garlic', () => {
    expect(fits(RECIPES_BY_ID.get('dal_tadka')!, rules({ diets: ['jain'] }))).toBe(false);
    expect(fits(RECIPES_BY_ID.get('chole_jain')!, rules({ diets: ['jain'] }))).toBe(true);
  });

  it('removes allergens and enforces low sugar', () => {
    expect(fits(RECIPES_BY_ID.get('vegetable_poha')!, rules({ allergies: ['peanuts'] }))).toBe(false);
    expect(fits(RECIPES_BY_ID.get('aloo_paratha')!, rules({ health: ['low_sugar'] }))).toBe(false);
  });

  it('always leaves something to eat for a demanding household', () => {
    const tough = rules({ diets: ['vegetarian', 'jain'], allergies: ['nuts', 'gluten'], health: ['low_sugar'] });
    for (const slot of ['breakfast', 'lunch', 'dinner'] as const) expect(candidates(tough, slot).length).toBeGreaterThan(0);
  });
});

describe('planWeek', () => {
  const r = rules({ diets: ['vegetarian'], allergies: ['nuts'], health: ['high_protein'], cuisines: ['north_indian', 'south_indian'] });

  it('fills every meal of the week with dishes that fit', () => {
    const plan = planWeek(days, r, [], 'seed');
    expect(plan).toHaveLength(21);
    for (const e of plan) expect(fits(RECIPES_BY_ID.get(e.recipeId)!, r)).toBe(true);
  });

  it('does not repeat a dish within three days when it can avoid it', () => {
    const plan = planWeek(days, r, [], 'seed');
    for (let d = 0; d < days.length; d++) {
      const window = plan.filter((e) => days.indexOf(e.day) >= d && days.indexOf(e.day) < d + 3 && e.slot === 'dinner').map((e) => e.recipeId);
      expect(new Set(window).size).toBe(window.length);
    }
  });

  it('keeps locked meals and is repeatable for the same seed', () => {
    const locked = { day: days[2]!, slot: 'dinner' as const, recipeId: 'khichdi', locked: true };
    const plan = planWeek(days, r, [locked], 'seed');
    expect(plan.find((e) => e.day === days[2] && e.slot === 'dinner')?.recipeId).toBe('khichdi');
    expect(planWeek(days, r, [locked], 'seed')).toEqual(plan);
    expect(planWeek(days, r, [locked], 'other')).not.toEqual(plan);
  });

  it('leans towards liked cuisines', () => {
    const plan = planWeek(days, rules({ cuisines: ['arabic'] }), [], 'x');
    const arabic = plan.filter((e) => RECIPES_BY_ID.get(e.recipeId)!.cuisine === 'arabic').length;
    expect(arabic).toBeGreaterThanOrEqual(7);
  });
});

describe('swapFor and shoppingFor', () => {
  it('swaps to a different suitable dish', () => {
    const r = rules({ diets: ['vegan'] });
    const next = swapFor('dal_tadka', 'dinner', r, [], 's');
    expect(next).not.toBe('dal_tadka');
    expect(fits(RECIPES_BY_ID.get(next!)!, r)).toBe(true);
  });

  it('merges ingredients across meals', () => {
    const lines = shoppingFor([{ recipeId: 'dal_tadka' }, { recipeId: 'rajma_chawal' }, { recipeId: 'unknown' }]);
    const rice = lines.find((l) => l.name === 'Basmati rice')!;
    expect(rice.quantity).toBe('300 g + 300 g');
    expect(rice.note).toContain('Dal tadka');
    expect(lines.filter((l) => l.name === 'Onion')).toHaveLength(1);
  });

  it('summarises rules without naming anyone', () => {
    expect(rulesSummary(rules({ diets: ['vegetarian'], allergies: ['nuts'], health: ['low_sugar'], halal: true }))).toBe('Vegetarian · Halal · no nuts · low sugar');
  });
});
