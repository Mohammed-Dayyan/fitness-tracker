/**
 * Types and limits shared by the AI food log (server and browser).
 *
 * The flow: the person types what they ate; the server turns it into items
 * (by plain rules for simple lines, otherwise with the AI model), matches each
 * item to the dish table for nutrition, and returns a draft. The person checks
 * and edits the draft, then saves it. Nutrition is always recomputed on the
 * server when saving; numbers sent by the browser are never trusted.
 */

/** Longest description a signed-in person can send in one go. */
export const MAX_LOG_CHARS = 500;
/** Longest description the public home-page demo accepts. */
export const MAX_DEMO_CHARS = 300;
/** Most items one description can produce. */
export const MAX_LOG_ITEMS = 15;
/** Show the character counter once the text passes this share of the limit. */
export const COUNTER_FROM = 0.8;

export const FOOD_UNITS = ["piece", "katori", "bowl", "plate", "glass", "cup", "tbsp", "tsp", "g", "ml", "scoop", "slice", "packet"] as const;
export type FoodUnit = (typeof FOOD_UNITS)[number];

export const MEALS = ["Breakfast", "Lunch", "Snack", "Dinner"] as const;
export type Meal = (typeof MEALS)[number];

/** Largest sensible quantity per unit; anything above is treated as a mistake. */
export const MAX_QUANTITY: Record<FoodUnit, number> = {
  piece: 20,
  katori: 6,
  bowl: 5,
  plate: 4,
  glass: 6,
  cup: 6,
  tbsp: 10,
  tsp: 15,
  g: 2000,
  ml: 2000,
  scoop: 4,
  slice: 10,
  packet: 4,
};

/** How much one tap of the stepper adds or removes. */
export const QUANTITY_STEP: Record<FoodUnit, number> = {
  piece: 1,
  katori: 0.5,
  bowl: 0.5,
  plate: 0.5,
  glass: 0.5,
  cup: 0.5,
  tbsp: 1,
  tsp: 1,
  g: 25,
  ml: 50,
  scoop: 0.5,
  slice: 1,
  packet: 0.5,
};

export type Nutrition = {
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
};

export const EMPTY_NUTRITION: Nutrition = { calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null };

/** Nutrition of one unit, per unit the dish (or estimate) supports. Lets the browser update numbers live. */
export type PerUnit = Partial<Record<FoodUnit, Nutrition>>;

/** A dish the item can be switched to. */
export type DishOption = { id: string; name: string; units: FoodUnit[]; per_unit: PerUnit; /** Checked against a licensed source; numbers are not estimates. */ reviewed: boolean };

/** One item of a draft, as the server returns it. */
export type DraftItem = {
  /** Position in the parse record; identifies the AI's original item when saving. */
  ref: number;
  /** The words in the person's text this item came from, when known. */
  span: string | null;
  name: string;
  quantity: number;
  unit: FoodUnit;
  meal: Meal;
  time: string | null;
  /** The matched dish, or null when nothing in the table fits. */
  dish: DishOption | null;
  /** Nutrition for this quantity (dish table, or the AI's estimate when unmatched). */
  nutrition: Nutrition;
  /** For an unmatched item: the estimate for one unit of `unit` (other units are unknown). */
  estimate_per_unit: Nutrition | null;
  /** True when the numbers are an estimate (no reviewed dish matched). */
  estimated: boolean;
  /** Worth a second look: unmatched, or a vague portion of something large. */
  check: boolean;
  /** Up to 5 nearest dishes, for "switch to". */
  alternatives: DishOption[];
};

export type Draft = {
  parse_id: string | null;
  date: string;
  items: DraftItem[];
  /** "rules" when no AI call was needed. */
  parsed_by: "rules" | "ai";
  /** Parts of the text that produced no item (shown so nothing is silently dropped). */
  skipped: string[];
};

/** One item the browser sends back when saving. */
export type SaveItem = {
  /** The draft item this came from, or null for a row the person added. */
  ref: number | null;
  name: string;
  quantity: number;
  unit: FoodUnit;
  meal: Meal;
  time: string | null;
  dish_id: string | null;
};

/** Time used to order an entry in the day when the text gave none. */
export const MEAL_DEFAULT_TIME: Record<Meal, string> = { Breakfast: "08:30", Lunch: "13:30", Snack: "17:30", Dinner: "20:30" };

/** The meal a clock time most likely belongs to. */
export function mealForTime(hhmm: string): Meal {
  const h = Number(hhmm.slice(0, 2));
  if (h >= 4 && h < 11) return "Breakfast";
  if (h >= 11 && h < 16) return "Lunch";
  if (h >= 16 && h < 19) return "Snack";
  return "Dinner";
}

/** Rounds nutrition for display and storage: kcal to whole numbers, grams to one decimal. */
export function roundNutrition(n: Nutrition): Nutrition {
  const r1 = (v: number | null) => (v == null ? null : Math.round(v * 10) / 10);
  return {
    calories: n.calories == null ? null : Math.round(n.calories),
    protein_g: r1(n.protein_g),
    carbs_g: r1(n.carbs_g),
    fat_g: r1(n.fat_g),
    fiber_g: r1(n.fiber_g),
  };
}

/** Sums nutrition; a nutrient unknown for any item makes the total a lower bound (reported via `partial`). */
export function sumNutrition(list: Nutrition[]): { total: Nutrition; partial: Record<keyof Nutrition, boolean> } {
  const keys = ["calories", "protein_g", "carbs_g", "fat_g", "fiber_g"] as const;
  const total = { ...EMPTY_NUTRITION };
  const partial = { calories: false, protein_g: false, carbs_g: false, fat_g: false, fiber_g: false };
  for (const k of keys) {
    let sum: number | null = null;
    for (const n of list) {
      const v = n[k];
      if (v == null) partial[k] = true;
      else sum = (sum ?? 0) + v;
    }
    total[k] = sum;
  }
  return { total: roundNutrition(total), partial };
}

/** Nutrition of `quantity` units, from a per-unit table; all-null when that unit isn't known. */
export function scaleNutrition(perUnit: Nutrition | undefined | null, quantity: number): Nutrition {
  if (!perUnit) return { ...EMPTY_NUTRITION };
  const m = (v: number | null) => (v == null ? null : v * quantity);
  return roundNutrition({ calories: m(perUnit.calories), protein_g: m(perUnit.protein_g), carbs_g: m(perUnit.carbs_g), fat_g: m(perUnit.fat_g), fiber_g: m(perUnit.fiber_g) });
}
