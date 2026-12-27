import "server-only";
import { z } from "zod";
import {
  EMPTY_NUTRITION,
  FOOD_UNITS,
  MAX_LOG_ITEMS,
  MAX_QUANTITY,
  MEALS,
  type DraftItem,
  type FoodUnit,
  type Meal,
  type Nutrition,
  roundNutrition,
} from "@/lib/shared/food-log";
import { AiError, aiConfigured, runChat } from "@/lib/server/ai/workers-ai";
import { SYSTEM_PROMPT, userPrompt } from "@/lib/server/ai/prompt";
import { dishById } from "@/lib/server/food/dishes";
import { alternativesFor, defaultUnit, dishOption, findDish, nutritionFor } from "@/lib/server/food/match";
import { parseByRules } from "@/lib/server/food/rule-parser";

/**
 * One item as stored in a parse record. Nutrition is not stored for dish
 * matches (the dish table is the source); for unmatched items the AI's
 * estimate is kept per 1 unit, so changing the quantity rescales it.
 */
export type ParsedItem = {
  ref: number;
  span: string | null;
  name: string;
  quantity: number;
  unit: FoodUnit;
  meal: Meal | null;
  time: string | null;
  dish_id: string | null;
  estimate_per_unit: Nutrition | null;
  quantity_given: boolean;
};

export type ParseOutcome =
  | { status: "ok"; parsedBy: "rules" | "ai"; items: ParsedItem[]; skipped: string[] }
  | { status: "no_food"; parsedBy: "rules" | "ai"; items: []; skipped: string[] }
  | { status: "failed"; parsedBy: "ai"; items: []; skipped: string[]; reason: "not_configured" | "unavailable" | "unreadable" };

// ---- Reading the model's reply -------------------------------------------------

const num = z.number().finite().nullable().optional();
const replySchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string(),
        quantity: z.number().finite().nullable().optional(),
        unit: z.string().nullable().optional(),
        meal: z.string().nullable().optional(),
        time: z.string().nullable().optional(),
        span: z.string().nullable().optional(),
        estimate: z
          .object({ calories: num, protein_g: num, carbs_g: num, fat_g: num, fiber_g: num })
          .nullable()
          .optional(),
      }),
    )
    .max(50),
});

/** Pulls the JSON object out of a reply that may carry reasoning tags or code fences. */
export function extractJson(reply: string): unknown {
  const text = reply.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```(?:json)?/gi, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
}

const UNIT_ALIASES: Record<string, FoodUnit> = {
  pieces: "piece", pc: "piece", pcs: "piece", no: "piece", nos: "piece", serving: "piece", servings: "piece",
  katoris: "katori", bowls: "bowl", plates: "plate", glasses: "glass", cups: "cup",
  tablespoon: "tbsp", tablespoons: "tbsp", teaspoon: "tsp", teaspoons: "tsp", spoon: "tsp",
  gram: "g", grams: "g", gm: "g", gms: "g", milliliter: "ml", millilitre: "ml", mls: "ml",
  scoops: "scoop", slices: "slice", packets: "packet", pack: "packet",
};

function toUnit(raw: string | null | undefined): FoodUnit | null {
  if (!raw) return null;
  const u = raw.trim().toLowerCase();
  if ((FOOD_UNITS as readonly string[]).includes(u)) return u as FoodUnit;
  return UNIT_ALIASES[u] ?? null;
}

function toMeal(raw: string | null | undefined): Meal | null {
  if (!raw) return null;
  const m = raw.trim().toLowerCase();
  return MEALS.find((x) => x.toLowerCase() === m || (x === "Snack" && m === "snacks")) ?? null;
}

const toTime = (raw: string | null | undefined) => (raw && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.trim()) ? raw.trim() : null);

const clean = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Keeps an estimate only if it is plausible: every value within bounds, and
 * calories roughly agreeing with the macros (4/4/9 kcal per gram). Anything
 * else becomes unknown (null), never 0.
 */
export function saneEstimate(e: Partial<Record<keyof Nutrition, number | null | undefined>> | null | undefined): Nutrition | null {
  if (!e) return null;
  const pick = (v: number | null | undefined, max: number) => (v == null || !Number.isFinite(v) || v < 0 || v > max ? null : v);
  const n: Nutrition = {
    calories: pick(e.calories, 3000),
    protein_g: pick(e.protein_g, 300),
    carbs_g: pick(e.carbs_g, 500),
    fat_g: pick(e.fat_g, 300),
    fiber_g: pick(e.fiber_g, 100),
  };
  if (n.calories == null) return null;
  if (n.protein_g != null && n.carbs_g != null && n.fat_g != null && n.calories > 0) {
    const fromMacros = 4 * n.protein_g + 4 * n.carbs_g + 9 * n.fat_g;
    if (Math.abs(fromMacros - n.calories) / n.calories > 0.35) return { ...EMPTY_NUTRITION, calories: n.calories };
  }
  return n;
}

const perUnit = (n: Nutrition | null, quantity: number): Nutrition | null => {
  if (!n || !(quantity > 0)) return null;
  const d = (v: number | null) => (v == null ? null : v / quantity);
  return { calories: d(n.calories), protein_g: d(n.protein_g), carbs_g: d(n.carbs_g), fat_g: d(n.fat_g), fiber_g: d(n.fiber_g) };
};

/** Validates the model's items and matches them to the dish table. Pure; exported for tests. */
export function itemsFromReply(reply: string): ParsedItem[] | null {
  const parsed = replySchema.safeParse(extractJson(reply));
  if (!parsed.success) return null;
  const out: ParsedItem[] = [];
  for (const raw of parsed.data.items) {
    if (out.length >= MAX_LOG_ITEMS) break;
    const name = clean(raw.name, 80);
    if (!name) continue;
    const dish = findDish(name);
    let unit = toUnit(raw.unit);
    if (dish && (!unit || (dish.units[unit] == null && unit !== "g" && unit !== "ml"))) unit = defaultUnit(dish);
    unit ??= "piece";
    let quantity = raw.quantity != null && raw.quantity > 0 ? raw.quantity : 1;
    if (quantity > MAX_QUANTITY[unit]) quantity = MAX_QUANTITY[unit];
    quantity = Math.round(quantity * 100) / 100;
    out.push({
      ref: out.length,
      span: raw.span ? clean(raw.span, 120) : null,
      name: dish?.name ?? name,
      quantity,
      unit,
      meal: toMeal(raw.meal),
      time: toTime(raw.time),
      dish_id: dish?.id ?? null,
      estimate_per_unit: dish ? null : perUnit(saneEstimate(raw.estimate), quantity),
      quantity_given: raw.quantity != null,
    });
  }
  return out;
}

/**
 * Turns a description into items: plain rules first; the AI model only when
 * the rules can't place every part. Retries the model once on an unreadable
 * reply.
 */
export async function parseMeal(text: string, opts: { allowAi: boolean }): Promise<ParseOutcome> {
  const rules = parseByRules(text);
  if (rules.complete) {
    const items: ParsedItem[] = rules.items.map((r, i) => ({
      ref: i,
      span: r.span,
      name: r.name,
      quantity: r.quantity,
      unit: r.unit,
      meal: r.meal,
      time: null,
      dish_id: r.dishId,
      estimate_per_unit: null,
      quantity_given: r.quantityGiven,
    }));
    return { status: "ok", parsedBy: "rules", items, skipped: [] };
  }
  if (!opts.allowAi || !aiConfigured()) {
    if (rules.items.length) {
      // Without the model, keep what the rules understood and say what was left out.
      const items = rules.items.map((r, i) => ({
        ref: i, span: r.span, name: r.name, quantity: r.quantity, unit: r.unit, meal: r.meal, time: null,
        dish_id: r.dishId, estimate_per_unit: null, quantity_given: r.quantityGiven,
      }));
      return { status: "ok", parsedBy: "rules", items, skipped: rules.unparsed };
    }
    return { status: "failed", parsedBy: "ai", items: [], skipped: rules.unparsed, reason: "not_configured" };
  }

  const messages = [
    { role: "system" as const, content: SYSTEM_PROMPT },
    { role: "user" as const, content: userPrompt(text) },
  ];
  for (let attempt = 0; attempt < 2; attempt++) {
    let reply: string;
    try {
      reply = await runChat(messages, { maxTokens: 1200 });
    } catch (e) {
      if (e instanceof AiError && e.kind === "not_configured") return { status: "failed", parsedBy: "ai", items: [], skipped: [], reason: "not_configured" };
      if (attempt === 1) return { status: "failed", parsedBy: "ai", items: [], skipped: [], reason: "unavailable" };
      continue;
    }
    const items = itemsFromReply(reply);
    if (items == null) continue;
    if (!items.length) return { status: "no_food", parsedBy: "ai", items: [], skipped: [] };
    return { status: "ok", parsedBy: "ai", items, skipped: [] };
  }
  return { status: "failed", parsedBy: "ai", items: [], skipped: [], reason: "unreadable" };
}

// ---- From stored items to what the person sees ---------------------------------

/** Nutrition for an item at a given quantity/unit: dish table when matched, else the AI estimate rescaled (same unit only). */
export function nutritionOf(item: { dish_id: string | null; quantity: number; unit: FoodUnit }, original?: ParsedItem): Nutrition {
  const dish = item.dish_id ? dishById(item.dish_id) : undefined;
  if (dish) return nutritionFor(dish, item.quantity, item.unit);
  const est = original?.estimate_per_unit;
  if (!est || !original || original.unit !== item.unit) return { ...EMPTY_NUTRITION };
  const m = (v: number | null) => (v == null ? null : v * item.quantity);
  return roundNutrition({ calories: m(est.calories), protein_g: m(est.protein_g), carbs_g: m(est.carbs_g), fat_g: m(est.fat_g), fiber_g: m(est.fiber_g) });
}

/** Whether numbers for this item count as estimates (no dish, or a dish not yet reviewed). */
export function isEstimated(dishId: string | null): boolean {
  const dish = dishId ? dishById(dishId) : undefined;
  return !dish?.reviewed;
}

const COUNTED_UNITS = new Set<FoodUnit>(["piece", "scoop", "slice", "glass", "cup", "packet"]);

export function toDraftItems(items: ParsedItem[], defaults: { meal: Meal }): DraftItem[] {
  const drafts = items.map((it): DraftItem => {
    const dish = it.dish_id ? dishById(it.dish_id) : undefined;
    const nutrition = nutritionOf(it, it);
    return {
      ref: it.ref,
      span: it.span,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      meal: it.meal ?? defaults.meal,
      time: it.time,
      dish: dish ? dishOption(dish) : null,
      nutrition,
      estimate_per_unit: dish ? null : it.estimate_per_unit,
      estimated: isEstimated(it.dish_id),
      check: false,
      alternatives: alternativesFor(it.span ?? it.name, it.dish_id).map(dishOption),
    };
  });
  // Worth a second look: nothing matched, or no amount given for something that
  // makes up a large share (30%+) of the meal's calories.
  const total = drafts.reduce((s, d) => s + (d.nutrition.calories ?? 0), 0);
  for (const d of drafts) {
    const src = items.find((i) => i.ref === d.ref)!;
    const big = total > 0 && (d.nutrition.calories ?? 0) / total >= 0.3;
    // "1 banana" or "a scoop of whey" is clear without an amount; "dal" or "rice" (how big a bowl?) is not.
    const vague = !src.quantity_given && !COUNTED_UNITS.has(src.unit);
    d.check = !d.dish || d.nutrition.calories == null || (vague && big);
  }
  return drafts;
}
