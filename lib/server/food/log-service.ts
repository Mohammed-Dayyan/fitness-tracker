import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/server/db";
import { getDayContext } from "@/lib/server/day";
import { dateSchema } from "@/lib/server/import/spec";
import { aiModel } from "@/lib/server/ai/workers-ai";
import { PROMPT_VERSION } from "@/lib/server/ai/prompt";
import { isEstimated, nutritionOf, parseMeal, toDraftItems, type ParsedItem } from "@/lib/server/ai/parse-meal";
import { dishById } from "@/lib/server/food/dishes";
import { nutritionFor } from "@/lib/server/food/match";
import { dateToDb } from "@/lib/shared/dates";
import {
  FOOD_UNITS,
  MAX_LOG_CHARS,
  MAX_LOG_ITEMS,
  MAX_QUANTITY,
  MEAL_DEFAULT_TIME,
  MEALS,
  mealForTime,
  type Meal,
  type Draft,
  type FoodUnit,
  type Nutrition,
} from "@/lib/shared/food-log";

/** Raw meal text is personal data: parse records are deleted after this many days. */
export const PARSE_RETENTION_DAYS = 90;
const PURGE_BATCH = 500;

/** "HH:MM" now in a timezone. */
export function nowTimeIn(tz: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

async function purgeOldParses(now = new Date()) {
  const cutoff = new Date(now.getTime() - PARSE_RETENTION_DAYS * 86_400_000);
  const old = await prisma.foodLogParse.findMany({ where: { createdAt: { lt: cutoff } }, select: { id: true }, take: PURGE_BATCH });
  if (old.length) await prisma.foodLogParse.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
}

export type ParseResult =
  | { ok: true; draft: Draft }
  | { ok: false; status: number; error: string; skipped?: string[] };

const FAILED_MESSAGE: Record<string, string> = {
  not_configured: "I couldn't match that to dishes I know yet. Try simpler names, like \"2 roti, dal, rice\".",
  unavailable: "The food reader is busy right now. Try again in a minute.",
  unreadable: "I couldn't read that. Try listing the foods with commas, like \"2 idli, sambar, chai\".",
};
export const NO_FOOD_MESSAGE = "I couldn't find any food in that. Try \"2 idli and sambar for breakfast\".";

/**
 * Reads a description for a signed-in owner, stores the parse record, and
 * returns the draft to review. Nothing is written to the food log here.
 */
export async function createParse(ownerId: string, text: string, date: string): Promise<ParseResult> {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, status: 400, error: "Type what you ate first." };
  if (trimmed.length > MAX_LOG_CHARS) return { ok: false, status: 400, error: `That's more than ${MAX_LOG_CHARS} characters. Split it into two logs.` };

  const ctx = await getDayContext(ownerId);
  const defaultMeal = mealForTime(nowTimeIn(ctx.timezone));
  const outcome = await parseMeal(trimmed, { allowAi: true });
  await purgeOldParses();

  const record = await prisma.foodLogParse.create({
    data: {
      ownerId,
      rawText: trimmed,
      model: outcome.parsedBy === "rules" ? "rules" : aiModel(),
      promptVersion: outcome.parsedBy === "rules" ? "rules" : PROMPT_VERSION,
      status: outcome.status,
      items: outcome.items as unknown as Prisma.InputJsonValue,
    },
    select: { id: true },
  });

  if (outcome.status === "no_food") return { ok: false, status: 422, error: NO_FOOD_MESSAGE };
  if (outcome.status === "failed") return { ok: false, status: outcome.reason === "unavailable" ? 503 : 422, error: FAILED_MESSAGE[outcome.reason], skipped: outcome.skipped };
  return {
    ok: true,
    draft: { parse_id: record.id, date, items: toDraftItems(outcome.items, { meal: defaultMeal }), parsed_by: outcome.parsedBy, skipped: outcome.skipped },
  };
}

// ---- Saving ------------------------------------------------------------------------

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const saveItemSchema = z
  .object({
    ref: z.number().int().min(0).max(MAX_LOG_ITEMS - 1).nullable(),
    name: z.string().trim().min(1).max(80),
    quantity: z.number().positive(),
    unit: z.enum(FOOD_UNITS),
    meal: z.enum(MEALS),
    time: timeSchema.nullable(),
    dish_id: z.string().max(60).nullable(),
  })
  .refine((v) => v.quantity <= MAX_QUANTITY[v.unit], { message: "quantity is too large for that unit", path: ["quantity"] });

export const saveSchema = z.object({
  parse_id: z.string().uuid().nullable(),
  date: dateSchema,
  items: z.array(saveItemSchema).min(1).max(MAX_LOG_ITEMS + 5),
});

export type SaveResult = { ok: true; ids: string[]; date: string } | { ok: false; status: number; error: string };

const hasAny = (n: Nutrition) => Object.values(n).some((v) => v != null);

/**
 * Saves reviewed items as food entries. Nutrition is recomputed here from the
 * dish table (or the parse record's stored estimate); the browser's numbers are
 * never used. The parse record must belong to the same owner.
 */
export async function saveParse(ownerId: string, input: unknown): Promise<SaveResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 400, error: "Some items are invalid. Check the amounts and try again." };
  const { parse_id, date, items } = parsed.data;

  let originals: ParsedItem[] = [];
  if (parse_id) {
    const rec = await prisma.foodLogParse.findFirst({ where: { id: parse_id, ownerId }, select: { items: true, savedAt: true } });
    if (!rec) return { ok: false, status: 404, error: "This draft has expired. Type the meal again." };
    if (rec.savedAt) return { ok: false, status: 409, error: "This meal was already saved." };
    originals = rec.items as unknown as ParsedItem[];
  }

  const rows: Prisma.FoodEntryCreateManyInput[] = [];
  for (const it of items) {
    if (it.dish_id && !dishById(it.dish_id)) return { ok: false, status: 400, error: "Unknown dish." };
    const original = it.ref != null ? originals.find((o) => o.ref === it.ref) : undefined;
    if (it.ref != null && !original) return { ok: false, status: 400, error: "Item does not belong to this draft." };
    const nutrition = nutritionOf({ dish_id: it.dish_id, quantity: it.quantity, unit: it.unit }, original);
    rows.push({
      ownerId,
      id: `food-${randomUUID()}`,
      date: dateToDb(date),
      name: it.name,
      meal: it.meal,
      time: it.time ?? MEAL_DEFAULT_TIME[it.meal],
      quantity: it.quantity,
      unit: it.unit,
      calories: nutrition.calories,
      proteinG: nutrition.protein_g,
      carbsG: nutrition.carbs_g,
      fatG: nutrition.fat_g,
      fiberG: nutrition.fiber_g,
      estimated: hasAny(nutrition) ? isEstimated(it.dish_id) : null,
      source: parse_id ? "ai_text" : "manual",
      dishId: it.dish_id,
      parseId: parse_id,
    });
  }

  try {
    await prisma.$transaction(async (tx) => {
      if (parse_id) {
        // Claims the draft: a second save of the same draft finds savedAt set and stops here.
        const claimed = await tx.foodLogParse.updateMany({
          where: { id: parse_id, ownerId, savedAt: null },
          data: { savedAt: new Date(), savedItems: items as unknown as Prisma.InputJsonValue },
        });
        if (claimed.count !== 1) throw new AlreadySaved();
      }
      await tx.foodEntry.createMany({ data: rows });
    });
  } catch (e) {
    if (e instanceof AlreadySaved) return { ok: false, status: 409, error: "This meal was already saved." };
    throw e;
  }
  return { ok: true, ids: rows.map((r) => r.id), date };
}

class AlreadySaved extends Error {}

// ---- Editing and deleting ----------------------------------------------------------

const optionalNum = (max: number) => z.number().min(0).max(max).nullable().optional();
export const entryPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    quantity: z.number().positive().optional(),
    unit: z.enum(FOOD_UNITS).optional(),
    meal: z.enum(MEALS).optional(),
    time: timeSchema.nullable().optional(),
    dish_id: z.string().max(60).nullable().optional(),
    /** Only for entries without a dish: numbers the person typed (e.g. from a label). */
    nutrition: z
      .object({
        calories: optionalNum(20000),
        protein_g: optionalNum(2000),
        carbs_g: optionalNum(2000),
        fat_g: optionalNum(2000),
        fiber_g: optionalNum(2000),
      })
      .optional(),
  })
  .strict();

export type EntryResult = { ok: true } | { ok: false; status: number; error: string };

/**
 * Edits one entry. Dish entries get their nutrition recomputed; an entry
 * without a dish keeps its numbers scaled to the new amount (same unit), or
 * takes numbers the person typed. An AI-made entry changed by a person gets
 * `editedAt` the first time.
 */
export async function updateFoodEntry(ownerId: string, id: string, input: unknown): Promise<EntryResult> {
  const parsed = entryPatchSchema.safeParse(input);
  if (!parsed.success) return { ok: false, status: 400, error: "Some values are invalid." };
  const patch = parsed.data;
  const entry = await prisma.foodEntry.findUnique({ where: { ownerId_id: { ownerId, id } } });
  if (!entry) return { ok: false, status: 404, error: "That entry no longer exists." };

  const unit = (patch.unit ?? entry.unit) as FoodUnit | null;
  const quantity = patch.quantity ?? entry.quantity;
  if (unit && quantity != null && (FOOD_UNITS as readonly string[]).includes(unit) && quantity > MAX_QUANTITY[unit]) {
    return { ok: false, status: 400, error: "That amount is too large for the unit." };
  }
  const dishId = patch.dish_id !== undefined ? patch.dish_id : entry.dishId;
  const dish = dishId ? dishById(dishId) : undefined;
  if (dishId && !dish) return { ok: false, status: 400, error: "Unknown dish." };

  // Moving an entry to another meal moves its default time with it (a time the person set is kept).
  const oldDefault = entry.meal && (MEALS as readonly string[]).includes(entry.meal) ? MEAL_DEFAULT_TIME[entry.meal as Meal] : null;
  const time = patch.time !== undefined ? patch.time : patch.meal && patch.meal !== entry.meal && (entry.time == null || entry.time === oldDefault) ? MEAL_DEFAULT_TIME[patch.meal] : undefined;
  const data: Prisma.FoodEntryUpdateInput = {
    name: patch.name ?? (patch.dish_id && dish ? dish.name : undefined),
    meal: patch.meal,
    time,
    quantity,
    unit,
    dishId,
  };

  let n: Nutrition | null = null;
  if (dish && unit && quantity != null && (FOOD_UNITS as readonly string[]).includes(unit)) {
    n = nutritionFor(dish, quantity, unit as FoodUnit);
    data.estimated = isEstimated(dish.id);
  } else if (patch.nutrition) {
    n = {
      calories: patch.nutrition.calories ?? null,
      protein_g: patch.nutrition.protein_g ?? null,
      carbs_g: patch.nutrition.carbs_g ?? null,
      fat_g: patch.nutrition.fat_g ?? null,
      fiber_g: patch.nutrition.fiber_g ?? null,
    };
    data.estimated = false;
  } else if (!dish && entry.quantity && quantity != null && quantity !== entry.quantity && (patch.unit == null || patch.unit === entry.unit)) {
    const f = quantity / entry.quantity;
    const s = (v: number | null) => (v == null ? null : Math.round(v * f * 10) / 10);
    n = { calories: entry.calories == null ? null : Math.round(entry.calories * f), protein_g: s(entry.proteinG), carbs_g: s(entry.carbsG), fat_g: s(entry.fatG), fiber_g: s(entry.fiberG) };
  } else if (!dish && patch.unit && patch.unit !== entry.unit) {
    // A new unit without a dish: the old numbers no longer apply.
    n = { calories: null, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null };
  }
  if (n) Object.assign(data, { calories: n.calories, proteinG: n.protein_g, carbsG: n.carbs_g, fatG: n.fat_g, fiberG: n.fiber_g });
  if (entry.parseId && !entry.editedAt) data.editedAt = new Date();

  await prisma.foodEntry.update({ where: { ownerId_id: { ownerId, id } }, data });
  return { ok: true };
}

/** Deletes entries by ID (at most 30 at a time, e.g. "Undo" after saving a meal). Only the owner's own entries. */
export async function deleteFoodEntries(ownerId: string, ids: string[]): Promise<number> {
  const list = [...new Set(ids)].slice(0, 30);
  const res = await prisma.foodEntry.deleteMany({ where: { ownerId, id: { in: list } } });
  return res.count;
}
