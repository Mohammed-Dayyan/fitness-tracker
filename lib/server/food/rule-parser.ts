import "server-only";
import type { FoodUnit, Meal } from "@/lib/shared/food-log";
import { MAX_LOG_ITEMS, MAX_QUANTITY } from "@/lib/shared/food-log";
import { defaultUnit, findDish, gramsFor } from "@/lib/server/food/match";

/**
 * Reads simple meal descriptions without the AI model: "2 roti, dal, half
 * katori rice and chai for lunch". When every part matches a dish in the
 * table, the result is used as is (no model call, no cost, same answer every
 * time). Anything it can't place makes the whole text go to the model.
 */

export type RuleItem = {
  span: string;
  name: string;
  quantity: number;
  unit: FoodUnit;
  meal: Meal | null;
  dishId: string;
  /** False when the text gave no amount and the dish's default serving was assumed. */
  quantityGiven: boolean;
};

export type RuleResult = { complete: boolean; items: RuleItem[]; /** Parts of the text no dish matched. */ unparsed: string[] };

const MEAL_WORDS: [RegExp, Meal][] = [
  [/\b(breakfast|nashta|nasta|naashta)\b/, "Breakfast"],
  [/\b(lunch)\b/, "Lunch"],
  [/\b(dinner|supper|raat ka khana)\b/, "Dinner"],
  [/\b(snacks?|evening snack|pre[- ]?workout|post[- ]?workout)\b/, "Snack"],
];

const UNIT_WORDS: [RegExp, FoodUnit][] = [
  [/^(pieces?|pcs?|nos?)$/, "piece"],
  [/^(katoris?|katori)$/, "katori"],
  [/^(bowls?)$/, "bowl"],
  [/^(plates?)$/, "plate"],
  [/^(glass|glasses)$/, "glass"],
  [/^(cups?)$/, "cup"],
  [/^(tbsp|tablespoons?)$/, "tbsp"],
  [/^(tsp|teaspoons?|chammach|chamach|spoons?)$/, "tsp"],
  [/^(g|gm|gms|grams?)$/, "g"],
  [/^(ml|mls)$/, "ml"],
  [/^(scoops?)$/, "scoop"],
  [/^(slices?)$/, "slice"],
  [/^(packets?|packs?)$/, "packet"],
];

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3, four: 4, char: 4, chaar: 4, five: 5, paanch: 5, panch: 5,
  six: 6, che: 6, half: 0.5, aadha: 0.5, adha: 0.5, aadhi: 0.5, quarter: 0.25, dedh: 1.5,
};

const FILLER = /^(i\s+)?(had|ate|eaten|have had|drank|khaya|khayi|kha liya|piya|pi)\s+/;
const SIZE = /^(small|medium|large|big|full|thoda|thodi|some)$/;

function unitOf(word: string): FoodUnit | null {
  for (const [re, u] of UNIT_WORDS) if (re.test(word)) return u;
  return null;
}

function numberOf(word: string): number | null {
  if (/^\d+(\.\d+)?$/.test(word)) return Number(word);
  if (/^\d+\/\d+$/.test(word)) {
    const [a, b] = word.split("/").map(Number);
    return b ? a / b : null;
  }
  if (word === "½") return 0.5;
  if (word === "¼") return 0.25;
  return NUMBER_WORDS[word] ?? null;
}

/** Splits "200g" / "2pc" into ["200", "g"]. */
function splitGlued(word: string): string[] {
  const m = /^(\d+(?:\.\d+)?)([a-z]+)$/.exec(word);
  return m && unitOf(m[2]) ? [m[1], m[2]] : [word];
}

function mealIn(text: string): Meal | null {
  for (const [re, meal] of MEAL_WORDS) if (re.test(text)) return meal;
  return null;
}

/** Removes meal phrases ("for lunch", "lunch:", "at breakfast") from a line. */
function stripMeal(text: string): string {
  let t = text;
  for (const [re] of MEAL_WORDS) {
    const src = re.source;
    t = t.replace(new RegExp(`\\b(for|at|in|during|ke liye|mein|me)\\s+${src}`, "g"), " ");
    t = t.replace(new RegExp(`${src}\\s*[:\\-–]`, "g"), " ");
    t = t.replace(new RegExp(src, "g"), " ");
  }
  return t.replace(/\b(today|aaj|morning|evening|night|subah|shaam|raat)\b/g, " ");
}

function parseSegment(raw: string, meal: Meal | null): RuleItem | null {
  const span = raw.trim();
  let words = span
    .replace(FILLER, "")
    .replace(/[()]/g, " ")
    .split(/\s+/)
    .flatMap(splitGlued)
    .filter(Boolean);
  let quantity: number | null = null;
  let unit: FoodUnit | null = null;

  // Leading "2", "2 katori", "half katori of", "1.5 cups".
  const n0 = words.length ? numberOf(words[0]) : null;
  if (n0 != null) {
    quantity = n0;
    words = words.slice(1);
  }
  while (words.length && SIZE.test(words[0])) words = words.slice(1);
  const u0 = words.length ? unitOf(words[0]) : null;
  if (u0) {
    unit = u0;
    words = words.slice(1);
    if (words[0] === "of") words = words.slice(1);
  }
  // Trailing "rice 200 g", "roti x2", "eggs 3".
  if (quantity == null && words.length >= 2) {
    const last = words.at(-1)!;
    const lastUnit = unitOf(last);
    const beforeLast = words.at(-2)!;
    if (lastUnit && numberOf(beforeLast) != null) {
      quantity = numberOf(beforeLast);
      unit = lastUnit;
      words = words.slice(0, -2);
    } else if (/^x\d+$/.test(last)) {
      quantity = Number(last.slice(1));
      words = words.slice(0, -1);
    } else if (numberOf(last) != null && /^\d/.test(last)) {
      quantity = numberOf(last);
      words = words.slice(0, -1);
    }
  }
  const name = words.join(" ").trim();
  if (!name) return null;
  const dish = findDish(name, { strict: true });
  if (!dish) return null;
  const quantityGiven = quantity != null;
  const finalUnit: FoodUnit = unit ?? defaultUnit(dish);
  // A count with no unit on a dish measured in grams ("2 chicken") is ambiguous: let the model decide.
  if (!unit && finalUnit === "g" && quantity != null) return null;
  const q = quantity ?? (finalUnit === "g" ? 100 : 1);
  if (!(q > 0) || q > MAX_QUANTITY[finalUnit]) return null;
  if (gramsFor(dish, q, finalUnit) == null) return null;
  return { span, name: dish.name, quantity: q, unit: finalUnit, meal, dishId: dish.id, quantityGiven };
}

export function parseByRules(text: string): RuleResult {
  const items: RuleItem[] = [];
  const unparsed: string[] = [];
  let complete = true;
  let carryMeal: Meal | null = null;
  const lines = text.toLowerCase().split(/\n|;|\.(?=\s|$)/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const meal: Meal | null = mealIn(line) ?? carryMeal;
    carryMeal = meal;
    const body = stripMeal(line);
    const segments = body
      .split(/,|\+|&|\s+and\s+|\s+aur\s+|\s+n\s+/)
      .map((s) => s.trim())
      .filter((s) => s && !/^(i\s+)?(had|ate)$/.test(s));
    for (const seg of segments) {
      const item = parseSegment(seg, meal);
      if (!item) {
        complete = false;
        unparsed.push(seg.slice(0, 80));
        continue;
      }
      items.push(item);
    }
  }
  if (!items.length || items.length > MAX_LOG_ITEMS) complete = false;
  return { complete, items, unparsed };
}
