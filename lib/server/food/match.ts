import "server-only";
import { EMPTY_NUTRITION, FOOD_UNITS, type DishOption, type FoodUnit, type Nutrition, type PerUnit, roundNutrition } from "@/lib/shared/food-log";
import { DEFAULT_UNIT_GRAMS, DISHES, type Dish } from "@/lib/server/food/dishes";

/** Lowercase, plain letters and spaces, light plural folding ("rotis" -> "roti"). */
export function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ");
}

type Indexed = { dish: Dish; keys: string[]; tokens: Set<string> };

const INDEX: Indexed[] = DISHES.map((dish) => {
  const keys = [...new Set([dish.name, dish.id.replace(/-/g, " "), ...dish.aliases].map(normalizeName))];
  return { dish, keys, tokens: new Set(keys.flatMap((k) => k.split(" "))) };
});
const EXACT = new Map<string, Dish>();
for (const { dish, keys } of INDEX) for (const k of keys) if (!EXACT.has(k)) EXACT.set(k, dish);

/** Words that describe a dish without naming it; they don't count towards a match. */
const NOISE = new Set(["homemade", "home", "made", "fresh", "hot", "cold", "plain", "small", "medium", "large", "big", "half", "full", "with", "and", "of", "a", "the", "some", "thoda", "thodi", "ek", "do"]);

/**
 * The dish a name refers to, or null. Exact name/alias first, then the
 * longest alias whose words all appear in the name. With `strict`, every
 * meaningful word of the name must belong to that alias ("dosa with chutney"
 * is then no match, because "chutney" would be silently dropped).
 */
export function findDish(name: string, opts: { strict?: boolean } = {}): Dish | null {
  const n = normalizeName(name);
  if (!n) return null;
  const exact = EXACT.get(n);
  if (exact) return exact;
  const words = n.split(" ").filter((w) => !NOISE.has(w));
  if (!words.length) return null;
  const stripped = EXACT.get(words.join(" "));
  if (stripped) return stripped;
  // Longest alias whose every word appears in the name ("2 hot jeera rice" -> jeera rice, not rice).
  let best: { dish: Dish; len: number } | null = null;
  const set = new Set(n.split(" "));
  for (const { dish, keys } of INDEX) {
    for (const k of keys) {
      const kw = k.split(" ");
      if (!kw.some((w) => !NOISE.has(w))) continue;
      if (!kw.every((w) => set.has(w))) continue;
      if (opts.strict && !words.every((w) => kw.includes(w))) continue;
      if (!best || kw.length > best.len) best = { dish, len: kw.length };
    }
  }
  return best?.dish ?? null;
}

/** Up to `limit` dishes that share words with the name, best first (the matched dish excluded). */
export function alternativesFor(name: string, exclude: string | null, limit = 5): Dish[] {
  const words = normalizeName(name)
    .split(" ")
    .filter((w) => w && !NOISE.has(w));
  if (!words.length) return [];
  const scored: { dish: Dish; score: number }[] = [];
  for (const { dish, tokens } of INDEX) {
    if (dish.id === exclude) continue;
    let score = 0;
    for (const w of words) {
      if (tokens.has(w)) score += 2;
      else if (w.length >= 4 && [...tokens].some((t) => t.startsWith(w.slice(0, 4)))) score += 1;
    }
    if (score > 0) scored.push({ dish, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.dish.name.localeCompare(b.dish.name))
    .slice(0, limit)
    .map((s) => s.dish);
}

export function dishOption(d: Dish): DishOption {
  const units = FOOD_UNITS.filter((u) => d.units[u] != null);
  const per_unit: PerUnit = {};
  for (const u of units) per_unit[u] = perUnitNutrition(d, u);
  return { id: d.id, name: d.name, units, per_unit, reviewed: d.reviewed };
}

/** Nutrition of exactly one unit (unrounded, so scaling stays accurate). */
function perUnitNutrition(d: Dish, unit: FoodUnit): Nutrition {
  const grams = gramsFor(d, 1, unit);
  if (grams == null) return { ...EMPTY_NUTRITION };
  const f = grams / 100;
  const [kcal, p, c, fat, fib] = d.per100;
  return { calories: kcal * f, protein_g: p * f, carbs_g: c * f, fat_g: fat * f, fiber_g: fib * f };
}

/** The unit to use for a dish when the text didn't give one (its first listed unit). */
export function defaultUnit(d: Dish): FoodUnit {
  return (Object.keys(d.units)[0] as FoodUnit | undefined) ?? "g";
}

/** Grams of `quantity` `unit` of a dish, or null when the unit has no known weight for it. */
export function gramsFor(d: Dish, quantity: number, unit: FoodUnit): number | null {
  const per = d.units[unit] ?? DEFAULT_UNIT_GRAMS[unit];
  return per == null ? null : per * quantity;
}

/** Nutrition of `quantity` `unit` of a dish; all-null when the weight can't be worked out. */
export function nutritionFor(d: Dish, quantity: number, unit: FoodUnit): Nutrition {
  const grams = gramsFor(d, quantity, unit);
  if (grams == null) return { ...EMPTY_NUTRITION };
  const f = grams / 100;
  const [kcal, p, c, fat, fib] = d.per100;
  return roundNutrition({ calories: kcal * f, protein_g: p * f, carbs_g: c * f, fat_g: fat * f, fiber_g: fib * f });
}
