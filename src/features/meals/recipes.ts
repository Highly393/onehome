/**
 * OneHome's built-in recipe library. Every dish is tagged by hand so the
 * planner can respect diets, allergies and health needs without any AI.
 * Meat dishes assume halal meat; there is no pork or alcohol anywhere.
 * Calories are rough per-serving guides, not medical figures.
 */

export type Cuisine = 'north_indian' | 'south_indian' | 'gujarati' | 'bengali' | 'arabic' | 'mediterranean' | 'asian' | 'continental';
export type Slot = 'breakfast' | 'lunch' | 'dinner';
/** The most a dish contains: vegan < veg (dairy) < egg < fish < meat. */
export type DietBase = 'vegan' | 'veg' | 'egg' | 'fish' | 'meat';
export type Allergen = 'nuts' | 'peanuts' | 'dairy' | 'gluten' | 'eggs' | 'shellfish' | 'fish' | 'soy' | 'sesame';
export type HealthTag = 'low_sugar' | 'low_salt' | 'heart_healthy' | 'high_protein' | 'low_carb' | 'pcos' | 'light_meals';
export type ShopCategory = 'Produce' | 'Dairy' | 'Bakery' | 'Meat & fish' | 'Pantry' | 'Frozen';

export interface Ingredient {
  name: string;
  /** Quantity for 4 servings. */
  qty: string;
  category: ShopCategory;
}

export interface Recipe {
  id: string;
  name: string;
  cuisine: Cuisine;
  slots: Slot[];
  diet: DietBase;
  /** No onion, garlic or root vegetables. */
  jain: boolean;
  allergens: Allergen[];
  health: HealthTag[];
  kcal: number;
  minutes: number;
  ingredients: Ingredient[];
  steps: string[];
}

const i = (name: string, qty: string, category: ShopCategory): Ingredient => ({ name, qty, category });

export const RECIPES: Recipe[] = [
  // ---------------------------------------------------------------- breakfast
  {
    id: 'vegetable_poha', name: 'Vegetable poha', cuisine: 'north_indian', slots: ['breakfast'], diet: 'vegan', jain: false,
    allergens: ['peanuts'], health: ['light_meals', 'low_salt'], kcal: 280, minutes: 20,
    ingredients: [i('Thick poha', '300 g', 'Pantry'), i('Onion', '1', 'Produce'), i('Green peas', '1 cup', 'Frozen'), i('Peanuts', '1/4 cup', 'Pantry'), i('Lemon', '1', 'Produce'), i('Coriander', '1 bunch', 'Produce')],
    steps: ['Rinse poha and let it soften.', 'Fry mustard seeds, curry leaves, onion and peanuts.', 'Add peas, turmeric and poha; toss well.', 'Finish with lemon and coriander.'],
  },
  {
    id: 'moong_chilla', name: 'Moong dal chilla', cuisine: 'north_indian', slots: ['breakfast'], diet: 'vegan', jain: true,
    allergens: [], health: ['high_protein', 'low_sugar', 'pcos', 'heart_healthy', 'light_meals', 'low_carb'], kcal: 240, minutes: 25,
    ingredients: [i('Yellow moong dal', '250 g', 'Pantry'), i('Green chilli', '2', 'Produce'), i('Coriander', '1 bunch', 'Produce'), i('Tomato', '1', 'Produce')],
    steps: ['Soak dal for 3 hours, then blend with the chilli.', 'Spread thin on a hot pan with a little oil.', 'Top with tomato and coriander; cook both sides.'],
  },
  {
    id: 'idli_sambar', name: 'Idli with sambar', cuisine: 'south_indian', slots: ['breakfast'], diet: 'vegan', jain: false,
    allergens: [], health: ['heart_healthy', 'light_meals', 'low_salt'], kcal: 320, minutes: 30,
    ingredients: [i('Idli batter', '1 kg', 'Dairy'), i('Toor dal', '150 g', 'Pantry'), i('Sambar powder', '1 pack', 'Pantry'), i('Drumsticks', '2', 'Produce'), i('Tomato', '2', 'Produce'), i('Tamarind', '1 small block', 'Pantry')],
    steps: ['Steam idlis for 10 to 12 minutes.', 'Cook dal; add vegetables, tamarind and sambar powder.', 'Temper with mustard seeds and curry leaves.'],
  },
  {
    id: 'ragi_dosa', name: 'Ragi dosa with coconut chutney', cuisine: 'south_indian', slots: ['breakfast'], diet: 'vegan', jain: true,
    allergens: [], health: ['low_sugar', 'pcos', 'heart_healthy', 'light_meals'], kcal: 260, minutes: 20,
    ingredients: [i('Ragi flour', '250 g', 'Pantry'), i('Rice flour', '100 g', 'Pantry'), i('Fresh coconut', '1', 'Produce'), i('Green chilli', '2', 'Produce')],
    steps: ['Whisk the flours with water into a thin batter.', 'Pour onto a hot pan in a lacy circle.', 'Grind coconut and chilli for the chutney.'],
  },
  {
    id: 'upma', name: 'Vegetable upma', cuisine: 'south_indian', slots: ['breakfast'], diet: 'vegan', jain: false,
    allergens: ['gluten'], health: ['light_meals', 'low_salt'], kcal: 300, minutes: 20,
    ingredients: [i('Semolina (rava)', '250 g', 'Pantry'), i('Carrot', '1', 'Produce'), i('Green beans', '100 g', 'Produce'), i('Onion', '1', 'Produce')],
    steps: ['Dry-roast the rava.', 'Temper mustard seeds and curry leaves; soften vegetables.', 'Add hot water, then rava, stirring until fluffy.'],
  },
  {
    id: 'methi_thepla', name: 'Methi thepla with curd', cuisine: 'gujarati', slots: ['breakfast', 'lunch'], diet: 'veg', jain: true,
    allergens: ['gluten', 'dairy'], health: ['heart_healthy', 'pcos'], kcal: 340, minutes: 30,
    ingredients: [i('Whole wheat flour', '300 g', 'Pantry'), i('Fresh methi', '2 bunches', 'Produce'), i('Plain yoghurt', '500 g', 'Dairy')],
    steps: ['Knead flour with methi, spices and a little yoghurt.', 'Roll thin and cook on a hot tawa.', 'Serve with yoghurt.'],
  },
  {
    id: 'masala_omelette', name: 'Masala omelette with toast', cuisine: 'north_indian', slots: ['breakfast'], diet: 'egg', jain: false,
    allergens: ['eggs', 'gluten'], health: ['high_protein', 'low_sugar'], kcal: 330, minutes: 10,
    ingredients: [i('Eggs', '8', 'Dairy'), i('Onion', '1', 'Produce'), i('Tomato', '1', 'Produce'), i('Green chilli', '2', 'Produce'), i('Wholemeal bread', '1 loaf', 'Bakery')],
    steps: ['Whisk eggs with chopped onion, tomato, chilli and coriander.', 'Cook in a hot pan, fold, and serve with toast.'],
  },
  {
    id: 'shakshuka', name: 'Shakshuka', cuisine: 'arabic', slots: ['breakfast', 'dinner'], diet: 'egg', jain: false,
    allergens: ['eggs'], health: ['high_protein', 'low_carb', 'low_sugar', 'pcos'], kcal: 290, minutes: 25,
    ingredients: [i('Eggs', '8', 'Dairy'), i('Chopped tomatoes', '2 tins', 'Pantry'), i('Red pepper', '2', 'Produce'), i('Onion', '1', 'Produce'), i('Parsley', '1 bunch', 'Produce')],
    steps: ['Soften onion and pepper with cumin and paprika.', 'Add tomatoes and simmer until thick.', 'Make wells, crack in eggs, cover until just set.'],
  },
  {
    id: 'foul_medames', name: 'Foul medames with flatbread', cuisine: 'arabic', slots: ['breakfast'], diet: 'vegan', jain: false,
    allergens: ['gluten'], health: ['high_protein', 'heart_healthy', 'low_sugar'], kcal: 360, minutes: 15,
    ingredients: [i('Fava beans', '2 tins', 'Pantry'), i('Lemon', '1', 'Produce'), i('Garlic', '3 cloves', 'Produce'), i('Arabic bread', '4', 'Bakery'), i('Tomato', '2', 'Produce')],
    steps: ['Warm the beans and mash lightly.', 'Stir in garlic, lemon, cumin and olive oil.', 'Top with tomato; serve with bread.'],
  },
  {
    id: 'labneh_plate', name: 'Labneh, cucumber and za’atar plate', cuisine: 'arabic', slots: ['breakfast'], diet: 'veg', jain: true,
    allergens: ['dairy', 'gluten', 'sesame'], health: ['light_meals', 'low_sugar'], kcal: 310, minutes: 5,
    ingredients: [i('Labneh', '400 g', 'Dairy'), i('Cucumber', '2', 'Produce'), i('Olives', '1 jar', 'Pantry'), i('Za’atar', '1 pack', 'Pantry'), i('Arabic bread', '4', 'Bakery')],
    steps: ['Spread labneh on a plate; drizzle with olive oil.', 'Sprinkle za’atar; serve with cucumber, olives and bread.'],
  },
  {
    id: 'overnight_oats', name: 'Overnight oats with berries', cuisine: 'continental', slots: ['breakfast'], diet: 'veg', jain: true,
    allergens: ['dairy', 'nuts', 'gluten'], health: ['heart_healthy', 'high_protein'], kcal: 350, minutes: 5,
    ingredients: [i('Rolled oats', '300 g', 'Pantry'), i('Greek yoghurt', '500 g', 'Dairy'), i('Milk', '500 ml', 'Dairy'), i('Mixed berries', '300 g', 'Frozen'), i('Almonds', '50 g', 'Pantry')],
    steps: ['Mix oats, yoghurt and milk; chill overnight.', 'Top with berries and chopped almonds.'],
  },
  {
    id: 'veg_scramble_toast', name: 'Tofu scramble on toast', cuisine: 'continental', slots: ['breakfast'], diet: 'vegan', jain: false,
    allergens: ['soy', 'gluten'], health: ['high_protein', 'low_sugar', 'heart_healthy'], kcal: 320, minutes: 15,
    ingredients: [i('Firm tofu', '400 g', 'Dairy'), i('Spinach', '200 g', 'Produce'), i('Onion', '1', 'Produce'), i('Wholemeal bread', '1 loaf', 'Bakery')],
    steps: ['Crumble tofu into a pan with onion, turmeric and pepper.', 'Wilt in spinach; pile onto toast.'],
  },
  {
    id: 'aloo_paratha', name: 'Aloo paratha with curd', cuisine: 'north_indian', slots: ['breakfast'], diet: 'veg', jain: false,
    allergens: ['gluten', 'dairy'], health: [], kcal: 480, minutes: 40,
    ingredients: [i('Whole wheat flour', '400 g', 'Pantry'), i('Potatoes', '4', 'Produce'), i('Green chilli', '2', 'Produce'), i('Plain yoghurt', '500 g', 'Dairy'), i('Butter', '1 small block', 'Dairy')],
    steps: ['Mash boiled potato with chilli, coriander and spices.', 'Stuff into dough, roll and cook with a little butter.', 'Serve with yoghurt.'],
  },

  // ---------------------------------------------------------------- lunch / dinner
  {
    id: 'dal_tadka', name: 'Dal tadka with jeera rice', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: [], health: ['high_protein', 'heart_healthy', 'low_salt'], kcal: 450, minutes: 35,
    ingredients: [i('Toor dal', '250 g', 'Pantry'), i('Basmati rice', '300 g', 'Pantry'), i('Tomato', '2', 'Produce'), i('Onion', '1', 'Produce'), i('Garlic', '6 cloves', 'Produce')],
    steps: ['Pressure-cook dal with turmeric.', 'Temper ghee or oil with cumin, garlic, onion and tomato; pour over.', 'Cook rice with cumin seeds.'],
  },
  {
    id: 'rajma_chawal', name: 'Rajma chawal', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: [], health: ['high_protein', 'heart_healthy'], kcal: 520, minutes: 45,
    ingredients: [i('Red kidney beans', '2 tins', 'Pantry'), i('Basmati rice', '300 g', 'Pantry'), i('Onion', '2', 'Produce'), i('Tomato', '3', 'Produce'), i('Ginger', '1 piece', 'Produce')],
    steps: ['Cook onion, ginger and garlic until golden.', 'Add tomato and spices, then beans; simmer 20 minutes.', 'Serve with steamed rice.'],
  },
  {
    id: 'palak_paneer', name: 'Palak paneer with roti', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'veg', jain: false,
    allergens: ['dairy', 'gluten'], health: ['high_protein', 'low_sugar', 'pcos'], kcal: 480, minutes: 35,
    ingredients: [i('Paneer', '400 g', 'Dairy'), i('Spinach', '500 g', 'Produce'), i('Onion', '1', 'Produce'), i('Tomato', '1', 'Produce'), i('Whole wheat flour', '300 g', 'Pantry')],
    steps: ['Blanch and blend spinach.', 'Cook onion, tomato and spices; add spinach and simmer.', 'Fold in paneer cubes; serve with roti.'],
  },
  {
    id: 'chole_jain', name: 'Jain chole with jeera rice', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'vegan', jain: true,
    allergens: [], health: ['high_protein', 'heart_healthy'], kcal: 500, minutes: 40,
    ingredients: [i('Chickpeas', '2 tins', 'Pantry'), i('Tomato', '4', 'Produce'), i('Chole masala', '1 pack', 'Pantry'), i('Basmati rice', '300 g', 'Pantry')],
    steps: ['Cook tomato purée with chole masala (no onion, garlic or ginger).', 'Add chickpeas and simmer.', 'Serve with jeera rice.'],
  },
  {
    id: 'bhindi_roti', name: 'Bhindi masala with roti and dal', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: ['gluten'], health: ['low_sugar', 'pcos', 'heart_healthy', 'low_carb'], kcal: 420, minutes: 35,
    ingredients: [i('Okra (bhindi)', '500 g', 'Produce'), i('Onion', '2', 'Produce'), i('Moong dal', '150 g', 'Pantry'), i('Whole wheat flour', '300 g', 'Pantry')],
    steps: ['Stir-fry okra until no longer sticky.', 'Add onion and dry spices.', 'Serve with simple moong dal and roti.'],
  },
  {
    id: 'chicken_curry', name: 'Home-style chicken curry with rice', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'meat', jain: false,
    allergens: [], health: ['high_protein'], kcal: 560, minutes: 50,
    ingredients: [i('Chicken thighs (halal)', '800 g', 'Meat & fish'), i('Onion', '3', 'Produce'), i('Tomato', '3', 'Produce'), i('Ginger-garlic paste', '1 jar', 'Pantry'), i('Basmati rice', '300 g', 'Pantry')],
    steps: ['Brown onions slowly, add ginger-garlic and spices.', 'Add tomato, then chicken; simmer covered 25 minutes.', 'Serve with rice.'],
  },
  {
    id: 'tandoori_chicken_salad', name: 'Tandoori chicken salad', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'meat', jain: false,
    allergens: ['dairy'], health: ['high_protein', 'low_carb', 'low_sugar', 'pcos', 'light_meals', 'heart_healthy'], kcal: 380, minutes: 35,
    ingredients: [i('Chicken breast (halal)', '700 g', 'Meat & fish'), i('Plain yoghurt', '250 g', 'Dairy'), i('Tandoori masala', '1 pack', 'Pantry'), i('Lettuce', '2 heads', 'Produce'), i('Cucumber', '2', 'Produce'), i('Lemon', '2', 'Produce')],
    steps: ['Marinate chicken in yoghurt, lemon and tandoori masala.', 'Grill or bake at 220°C for 20 minutes.', 'Slice over a crisp salad with mint yoghurt.'],
  },
  {
    id: 'fish_curry_bengali', name: 'Bengali fish curry (macher jhol)', cuisine: 'bengali', slots: ['lunch', 'dinner'], diet: 'fish', jain: false,
    allergens: ['fish'], health: ['high_protein', 'heart_healthy', 'low_sugar'], kcal: 430, minutes: 35,
    ingredients: [i('White fish fillets', '700 g', 'Meat & fish'), i('Potatoes', '2', 'Produce'), i('Tomato', '2', 'Produce'), i('Mustard oil', '1 bottle', 'Pantry'), i('Basmati rice', '300 g', 'Pantry')],
    steps: ['Rub fish with turmeric and salt; shallow fry.', 'Cook potatoes and tomato in a light, cumin-spiced broth.', 'Slide in fish and simmer; serve with rice.'],
  },
  {
    id: 'shukto', name: 'Shukto with rice', cuisine: 'bengali', slots: ['lunch'], diet: 'veg', jain: false,
    allergens: ['dairy'], health: ['low_sugar', 'heart_healthy', 'low_salt'], kcal: 380, minutes: 40,
    ingredients: [i('Bitter gourd', '1', 'Produce'), i('Raw banana', '1', 'Produce'), i('Sweet potato', '1', 'Produce'), i('Aubergine', '1', 'Produce'), i('Milk', '250 ml', 'Dairy'), i('Basmati rice', '300 g', 'Pantry')],
    steps: ['Fry bitter gourd separately.', 'Cook the vegetables with panch phoron and mustard paste.', 'Finish with a splash of milk; serve with rice.'],
  },
  {
    id: 'sambar_rice', name: 'Sambar rice with poriyal', cuisine: 'south_indian', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: [], health: ['heart_healthy', 'low_salt'], kcal: 470, minutes: 40,
    ingredients: [i('Toor dal', '200 g', 'Pantry'), i('Rice', '300 g', 'Pantry'), i('Mixed vegetables', '500 g', 'Produce'), i('Sambar powder', '1 pack', 'Pantry'), i('Cabbage', '1/2', 'Produce')],
    steps: ['Cook dal and rice together until soft.', 'Add vegetables, tamarind and sambar powder.', 'Stir-fry cabbage with coconut for poriyal.'],
  },
  {
    id: 'avial', name: 'Avial with red rice', cuisine: 'south_indian', slots: ['lunch', 'dinner'], diet: 'veg', jain: false,
    allergens: ['dairy'], health: ['heart_healthy', 'low_sugar', 'pcos'], kcal: 420, minutes: 35,
    ingredients: [i('Mixed vegetables', '600 g', 'Produce'), i('Fresh coconut', '1', 'Produce'), i('Plain yoghurt', '200 g', 'Dairy'), i('Red rice', '300 g', 'Pantry')],
    steps: ['Simmer vegetables with turmeric.', 'Stir in ground coconut, chilli and cumin.', 'Finish with yoghurt and coconut oil.'],
  },
  {
    id: 'kerala_fish_moilee', name: 'Kerala fish moilee', cuisine: 'south_indian', slots: ['dinner'], diet: 'fish', jain: false,
    allergens: ['fish'], health: ['high_protein', 'low_carb', 'low_sugar'], kcal: 410, minutes: 30,
    ingredients: [i('Kingfish or seabass', '700 g', 'Meat & fish'), i('Coconut milk', '2 tins', 'Pantry'), i('Onion', '1', 'Produce'), i('Tomato', '1', 'Produce'), i('Curry leaves', '1 bunch', 'Produce')],
    steps: ['Soften onion, ginger and curry leaves.', 'Add coconut milk and turmeric; poach fish gently.', 'Top with tomato slices.'],
  },
  {
    id: 'gujarati_thali', name: 'Gujarati dal, bhaat and shaak', cuisine: 'gujarati', slots: ['lunch', 'dinner'], diet: 'vegan', jain: true,
    allergens: [], health: ['heart_healthy', 'low_salt'], kcal: 480, minutes: 45,
    ingredients: [i('Toor dal', '250 g', 'Pantry'), i('Rice', '300 g', 'Pantry'), i('Bottle gourd', '1', 'Produce'), i('Tomato', '2', 'Produce'), i('Kokum', '1 pack', 'Pantry')],
    steps: ['Cook a sweet-sour dal with kokum and a little jaggery (skip for low sugar).', 'Make a simple bottle-gourd shaak.', 'Serve with plain rice.'],
  },
  {
    id: 'undhiyu_lite', name: 'Baked undhiyu with rotla', cuisine: 'gujarati', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: ['sesame'], health: ['heart_healthy', 'low_sugar'], kcal: 460, minutes: 60,
    ingredients: [i('Surti papdi', '300 g', 'Produce'), i('Baby aubergine', '6', 'Produce'), i('Sweet potato', '1', 'Produce'), i('Fresh coconut', '1/2', 'Produce'), i('Bajra flour', '300 g', 'Pantry')],
    steps: ['Stuff vegetables with a coconut-coriander masala.', 'Layer and bake covered at 180°C for 45 minutes.', 'Serve with bajra rotla.'],
  },
  {
    id: 'grilled_hammour', name: 'Grilled hammour with tabbouleh', cuisine: 'arabic', slots: ['lunch', 'dinner'], diet: 'fish', jain: false,
    allergens: ['fish', 'gluten'], health: ['high_protein', 'heart_healthy', 'low_sugar', 'light_meals', 'pcos'], kcal: 390, minutes: 30,
    ingredients: [i('Hammour fillets', '700 g', 'Meat & fish'), i('Bulgur', '150 g', 'Pantry'), i('Parsley', '3 bunches', 'Produce'), i('Tomato', '3', 'Produce'), i('Lemon', '3', 'Produce')],
    steps: ['Season fish with sumac, lemon and garlic; grill 4 minutes a side.', 'Soak bulgur; toss with chopped parsley, tomato, lemon and oil.'],
  },
  {
    id: 'chicken_machboos', name: 'Chicken machboos', cuisine: 'arabic', slots: ['lunch', 'dinner'], diet: 'meat', jain: false,
    allergens: [], health: ['high_protein'], kcal: 600, minutes: 60,
    ingredients: [i('Chicken (halal), jointed', '1.2 kg', 'Meat & fish'), i('Basmati rice', '400 g', 'Pantry'), i('Onion', '2', 'Produce'), i('Tomato', '2', 'Produce'), i('Dried lime (loomi)', '3', 'Pantry')],
    steps: ['Brown chicken with onion, baharat and loomi.', 'Add tomato and water; simmer until tender.', 'Cook rice in the stock and serve together.'],
  },
  {
    id: 'mujaddara', name: 'Mujaddara with salad', cuisine: 'arabic', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: [], health: ['high_protein', 'heart_healthy', 'low_salt'], kcal: 470, minutes: 45,
    ingredients: [i('Brown lentils', '250 g', 'Pantry'), i('Rice', '200 g', 'Pantry'), i('Onion', '4', 'Produce'), i('Cucumber', '2', 'Produce'), i('Tomato', '2', 'Produce')],
    steps: ['Slowly caramelise onions.', 'Cook lentils, then rice in the same pot with cumin.', 'Pile onions on top; serve with chopped salad.'],
  },
  {
    id: 'lamb_kofta', name: 'Lamb kofta with hummus', cuisine: 'arabic', slots: ['dinner'], diet: 'meat', jain: false,
    allergens: ['sesame', 'gluten'], health: ['high_protein', 'low_sugar'], kcal: 560, minutes: 35,
    ingredients: [i('Minced lamb (halal)', '700 g', 'Meat & fish'), i('Hummus', '400 g', 'Dairy'), i('Onion', '1', 'Produce'), i('Parsley', '1 bunch', 'Produce'), i('Arabic bread', '4', 'Bakery')],
    steps: ['Mix lamb with grated onion, parsley and seven-spice.', 'Shape onto skewers and grill.', 'Serve with hummus, bread and pickles.'],
  },
  {
    id: 'greek_chickpea_salad', name: 'Greek chickpea salad', cuisine: 'mediterranean', slots: ['lunch'], diet: 'veg', jain: false,
    allergens: ['dairy'], health: ['heart_healthy', 'high_protein', 'low_sugar', 'pcos', 'light_meals'], kcal: 380, minutes: 15,
    ingredients: [i('Chickpeas', '2 tins', 'Pantry'), i('Cucumber', '2', 'Produce'), i('Cherry tomatoes', '400 g', 'Produce'), i('Feta', '200 g', 'Dairy'), i('Red onion', '1', 'Produce'), i('Olives', '1 jar', 'Pantry')],
    steps: ['Chop everything into bite-size pieces.', 'Dress with olive oil, lemon and oregano.', 'Crumble feta over the top.'],
  },
  {
    id: 'lemon_herb_salmon', name: 'Lemon-herb salmon with greens', cuisine: 'mediterranean', slots: ['dinner'], diet: 'fish', jain: false,
    allergens: ['fish'], health: ['high_protein', 'heart_healthy', 'low_carb', 'low_sugar', 'pcos', 'light_meals', 'low_salt'], kcal: 420, minutes: 25,
    ingredients: [i('Salmon fillets', '4', 'Meat & fish'), i('Broccoli', '2 heads', 'Produce'), i('Green beans', '300 g', 'Produce'), i('Lemon', '2', 'Produce'), i('Dill', '1 bunch', 'Produce')],
    steps: ['Season salmon with lemon zest, dill and pepper.', 'Roast with the greens at 200°C for 15 minutes.'],
  },
  {
    id: 'lentil_soup', name: 'Red lentil soup with bread', cuisine: 'mediterranean', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: ['gluten'], health: ['heart_healthy', 'high_protein', 'low_salt', 'light_meals'], kcal: 340, minutes: 30,
    ingredients: [i('Red lentils', '300 g', 'Pantry'), i('Carrot', '2', 'Produce'), i('Onion', '1', 'Produce'), i('Lemon', '1', 'Produce'), i('Wholemeal bread', '1 loaf', 'Bakery')],
    steps: ['Soften onion and carrot with cumin.', 'Add lentils and water; simmer until soft and blend.', 'Finish with lemon.'],
  },
  {
    id: 'stuffed_peppers', name: 'Quinoa-stuffed peppers', cuisine: 'mediterranean', slots: ['lunch', 'dinner'], diet: 'vegan', jain: true,
    allergens: [], health: ['heart_healthy', 'low_sugar', 'pcos', 'high_protein', 'light_meals'], kcal: 360, minutes: 45,
    ingredients: [i('Bell peppers', '4', 'Produce'), i('Quinoa', '200 g', 'Pantry'), i('Chickpeas', '1 tin', 'Pantry'), i('Tomato', '2', 'Produce'), i('Parsley', '1 bunch', 'Produce')],
    steps: ['Cook quinoa; mix with chickpeas, tomato, herbs and spices.', 'Fill halved peppers and bake at 190°C for 25 minutes.'],
  },
  {
    id: 'sprouts_salad', name: 'Moong sprouts chaat with cucumber raita', cuisine: 'gujarati', slots: ['lunch'], diet: 'veg', jain: true,
    allergens: ['dairy'], health: ['high_protein', 'low_sugar', 'pcos', 'light_meals', 'heart_healthy', 'low_carb'], kcal: 300, minutes: 15,
    ingredients: [i('Moong sprouts', '400 g', 'Produce'), i('Cucumber', '2', 'Produce'), i('Tomato', '2', 'Produce'), i('Pomegranate', '1', 'Produce'), i('Plain yoghurt', '400 g', 'Dairy')],
    steps: ['Steam sprouts for 3 minutes.', 'Toss with tomato, pomegranate, chaat masala and lemon.', 'Serve with cucumber raita.'],
  },
  {
    id: 'veg_stir_fry', name: 'Vegetable and tofu stir-fry', cuisine: 'asian', slots: ['lunch', 'dinner'], diet: 'vegan', jain: false,
    allergens: ['soy', 'gluten'], health: ['high_protein', 'low_carb', 'low_sugar', 'pcos', 'light_meals'], kcal: 360, minutes: 20,
    ingredients: [i('Firm tofu', '400 g', 'Dairy'), i('Broccoli', '1 head', 'Produce'), i('Bell peppers', '2', 'Produce'), i('Pak choi', '300 g', 'Produce'), i('Soy sauce (low sodium)', '1 bottle', 'Pantry')],
    steps: ['Crisp tofu cubes in a hot wok.', 'Stir-fry vegetables with garlic and ginger.', 'Toss with low-sodium soy sauce.'],
  },
  {
    id: 'chicken_fried_rice', name: 'Chicken fried rice', cuisine: 'asian', slots: ['lunch', 'dinner'], diet: 'meat', jain: false,
    allergens: ['eggs', 'soy', 'gluten'], health: ['high_protein'], kcal: 560, minutes: 25,
    ingredients: [i('Chicken breast (halal)', '500 g', 'Meat & fish'), i('Cooked rice', '600 g', 'Pantry'), i('Eggs', '3', 'Dairy'), i('Mixed vegetables', '300 g', 'Frozen'), i('Spring onions', '1 bunch', 'Produce'), i('Soy sauce (low sodium)', '1 bottle', 'Pantry')],
    steps: ['Stir-fry diced chicken until cooked.', 'Push aside, scramble eggs, then add vegetables and rice.', 'Season with soy sauce and spring onions.'],
  },
  {
    id: 'thai_green_curry', name: 'Thai green vegetable curry', cuisine: 'asian', slots: ['dinner'], diet: 'vegan', jain: false,
    allergens: [], health: ['low_sugar'], kcal: 480, minutes: 30,
    ingredients: [i('Green curry paste (vegan)', '1 jar', 'Pantry'), i('Coconut milk', '2 tins', 'Pantry'), i('Aubergine', '1', 'Produce'), i('Green beans', '200 g', 'Produce'), i('Jasmine rice', '300 g', 'Pantry')],
    steps: ['Fry curry paste, add coconut milk.', 'Simmer vegetables until tender.', 'Serve over jasmine rice with basil.'],
  },
  {
    id: 'egg_curry', name: 'Egg curry with rice', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'egg', jain: false,
    allergens: ['eggs'], health: ['high_protein', 'low_sugar'], kcal: 470, minutes: 30,
    ingredients: [i('Eggs', '8', 'Dairy'), i('Onion', '2', 'Produce'), i('Tomato', '3', 'Produce'), i('Basmati rice', '300 g', 'Pantry')],
    steps: ['Boil and peel eggs; score lightly.', 'Cook an onion-tomato masala.', 'Simmer eggs in the gravy; serve with rice.'],
  },
  {
    id: 'grilled_chicken_veg', name: 'Herb grilled chicken with roast vegetables', cuisine: 'continental', slots: ['lunch', 'dinner'], diet: 'meat', jain: false,
    allergens: [], health: ['high_protein', 'low_carb', 'low_sugar', 'pcos', 'heart_healthy', 'light_meals', 'low_salt'], kcal: 400, minutes: 40,
    ingredients: [i('Chicken breast (halal)', '700 g', 'Meat & fish'), i('Courgette', '2', 'Produce'), i('Bell peppers', '2', 'Produce'), i('Red onion', '2', 'Produce'), i('Rosemary', '1 bunch', 'Produce')],
    steps: ['Marinate chicken in lemon, garlic and herbs.', 'Roast vegetables at 200°C for 25 minutes.', 'Grill chicken and serve on top.'],
  },
  {
    id: 'pasta_primavera', name: 'Wholewheat pasta primavera', cuisine: 'continental', slots: ['lunch', 'dinner'], diet: 'veg', jain: false,
    allergens: ['gluten', 'dairy'], health: ['heart_healthy'], kcal: 520, minutes: 25,
    ingredients: [i('Wholewheat pasta', '400 g', 'Pantry'), i('Courgette', '1', 'Produce'), i('Cherry tomatoes', '300 g', 'Produce'), i('Peas', '200 g', 'Frozen'), i('Parmesan', '100 g', 'Dairy')],
    steps: ['Cook pasta.', 'Sauté vegetables with garlic and olive oil.', 'Toss together with parmesan and basil.'],
  },
  {
    id: 'khichdi', name: 'Moong dal khichdi with kadhi', cuisine: 'gujarati', slots: ['dinner'], diet: 'veg', jain: true,
    allergens: ['dairy'], health: ['light_meals', 'heart_healthy', 'low_salt'], kcal: 400, minutes: 35,
    ingredients: [i('Moong dal', '150 g', 'Pantry'), i('Rice', '200 g', 'Pantry'), i('Plain yoghurt', '500 g', 'Dairy'), i('Gram flour', '50 g', 'Pantry')],
    steps: ['Pressure-cook rice and dal with turmeric until soft.', 'Whisk yoghurt with gram flour; simmer with spices for kadhi.', 'Serve together with a spoon of ghee.'],
  },
  {
    id: 'paneer_tikka_bowl', name: 'Paneer tikka salad bowl', cuisine: 'north_indian', slots: ['lunch', 'dinner'], diet: 'veg', jain: false,
    allergens: ['dairy'], health: ['high_protein', 'low_carb', 'low_sugar', 'pcos', 'light_meals'], kcal: 420, minutes: 30,
    ingredients: [i('Paneer', '400 g', 'Dairy'), i('Plain yoghurt', '200 g', 'Dairy'), i('Bell peppers', '2', 'Produce'), i('Onion', '1', 'Produce'), i('Lettuce', '1 head', 'Produce')],
    steps: ['Marinate paneer and peppers in spiced yoghurt.', 'Grill or air-fry until charred.', 'Serve over salad with mint chutney.'],
  },
  {
    id: 'prawn_masala', name: 'Prawn masala with appam', cuisine: 'south_indian', slots: ['dinner'], diet: 'fish', jain: false,
    allergens: ['shellfish'], health: ['high_protein', 'low_sugar'], kcal: 450, minutes: 30,
    ingredients: [i('Prawns', '600 g', 'Meat & fish'), i('Onion', '2', 'Produce'), i('Tomato', '2', 'Produce'), i('Appam batter', '1 kg', 'Dairy'), i('Curry leaves', '1 bunch', 'Produce')],
    steps: ['Cook onion, tomato and Kerala spices.', 'Add prawns and cook 4 minutes.', 'Make appams in a small pan; serve together.'],
  },
];

export const RECIPES_BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

export const cuisineLabels: Record<Cuisine, string> = {
  north_indian: 'North Indian',
  south_indian: 'South Indian',
  gujarati: 'Gujarati',
  bengali: 'Bengali',
  arabic: 'Arabic',
  mediterranean: 'Mediterranean',
  asian: 'Asian',
  continental: 'Continental',
};
