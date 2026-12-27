"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Minus, Plus } from "lucide-react";
import { FOOD_UNITS, MAX_QUANTITY, MEALS, QUANTITY_STEP, scaleNutrition, type DishOption, type FoodUnit, type Meal, type Nutrition } from "@/lib/shared/food-log";
import { fmtNumber } from "@/lib/shared/format";

type Entry = {
  id: string;
  name: string;
  meal: string | null;
  time: string | null;
  quantity: number | null;
  unit: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  estimated: boolean | null;
  source: string | null;
  notes: string | null;
  dish: DishOption | null;
  from_ai: boolean;
  edited_at: string | null;
};

const isUnit = (u: string | null): u is FoodUnit => u != null && (FOOD_UNITS as readonly string[]).includes(u);

/** "2 pieces", "1 katori", "150 g", "1.5 cups". */
export function amountLabel(q: number | null, unit: string | null): string {
  if (q == null) return unit ?? "";
  if (!unit) return fmtNumber(q, 2);
  if (unit === "g" || unit === "ml" || unit === "tbsp" || unit === "tsp") return `${fmtNumber(q, 2)} ${unit}`;
  const plural = q <= 1 ? unit : unit === "glass" ? "glasses" : `${unit}s`;
  return `${fmtNumber(q, 2)} ${plural}`;
}

function provenance(e: Entry): string {
  if (e.from_ai) return e.edited_at ? "Logged by typing · changed by you" : "Logged by typing";
  if (e.source === "manual") return "Added by you";
  return "Imported";
}

/** One food entry in the meal list. Tap to change the amount, unit or meal, or to delete it. */
export function FoodEntryRow({ entry, showTime }: { entry: Entry; showTime: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState(entry.quantity ?? 1);
  const [unit, setUnit] = useState<string | null>(entry.unit);
  const [meal, setMeal] = useState<string>(entry.meal ?? "Snack");
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelId = useId();
  const unitId = useId();
  const mealId = useId();

  const editableUnit = isUnit(unit);
  const units: string[] = entry.dish ? entry.dish.units : unit ? [unit] : [];
  const step = editableUnit ? QUANTITY_STEP[unit] : 1;
  const maxQ = editableUnit ? MAX_QUANTITY[unit] : 100000;

  // What the numbers will be after saving (the server recomputes the same way).
  const preview: Nutrition =
    entry.dish && editableUnit
      ? scaleNutrition(entry.dish.per_unit[unit], quantity)
      : entry.quantity
        ? scaleNutrition(
            { calories: entry.calories, protein_g: entry.protein_g, carbs_g: entry.carbs_g, fat_g: entry.fat_g, fiber_g: entry.fiber_g },
            quantity / entry.quantity,
          )
        : { calories: entry.calories, protein_g: entry.protein_g, carbs_g: entry.carbs_g, fat_g: entry.fat_g, fiber_g: entry.fiber_g };
  const changed = quantity !== entry.quantity || unit !== entry.unit || meal !== (entry.meal ?? "Snack");

  async function save() {
    setBusy("save");
    setError(null);
    const body: Record<string, unknown> = { meal: MEALS.includes(meal as Meal) ? meal : undefined };
    if (quantity !== entry.quantity) body.quantity = quantity;
    if (unit !== entry.unit && isUnit(unit)) body.unit = unit;
    try {
      const res = await fetch(`/api/food/${encodeURIComponent(entry.id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(data?.error ?? "Couldn't save the change.");
        return;
      }
      setOpen(false);
      router.refresh();
    } catch {
      setError("You seem to be offline. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy("delete");
    setError(null);
    try {
      const res = await fetch(`/api/food/${encodeURIComponent(entry.id)}`, { method: "DELETE" });
      if (!res.ok) {
        setError("Couldn't delete it. Try again.");
        return;
      }
      toast.success(`Deleted ${entry.name}`);
      router.refresh();
    } catch {
      setError("You seem to be offline. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const amount = amountLabel(entry.quantity, entry.unit);
  return (
    <li className="py-2.5">
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className="block text-sm font-medium text-ink" data-testid="food-name">
            {entry.name}
          </span>
          <span className="block text-xs text-ink-2">
            {[showTime ? entry.time : null, amount || null, entry.estimated ? "estimated" : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="tabular shrink-0 text-right">
          <span className="block text-sm font-semibold text-ink">{entry.calories == null ? "kcal unknown" : `${entry.estimated ? "≈ " : ""}${fmtNumber(entry.calories)} kcal`}</span>
          <span className="block text-xs text-ink-2">{entry.protein_g == null ? "protein unknown" : `${fmtNumber(entry.protein_g, 1)} g protein`}</span>
        </span>
      </button>

      {open && (
        <div id={panelId} className="mt-3 rounded-xl bg-surface-2 p-3">
          {entry.notes && <p className="mb-2 text-xs text-ink-2 italic">{entry.notes}</p>}
          <p className="tabular text-xs text-ink-2">
            Protein {fmtNumber(preview.protein_g, 1)} g · Carbs {fmtNumber(preview.carbs_g, 1)} g · Fat {fmtNumber(preview.fat_g, 1)} g · Fibre {fmtNumber(preview.fiber_g, 1)} g
            {changed && preview.calories != null && <span className="font-medium text-ink"> · {fmtNumber(preview.calories)} kcal</span>}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {entry.quantity != null && (
              <div className="flex items-center rounded-[10px] border border-line bg-surface">
                <button type="button" aria-label="Less" disabled={quantity <= step} onClick={() => setQuantity((q) => Math.max(step, Math.round((q - step) * 100) / 100))} className="flex size-10 items-center justify-center text-ink-2 disabled:opacity-40">
                  <Minus aria-hidden className="size-4" />
                </button>
                <span className="tabular min-w-10 text-center text-sm font-medium text-ink">{fmtNumber(quantity, 2)}</span>
                <button type="button" aria-label="More" disabled={quantity + step > maxQ} onClick={() => setQuantity((q) => Math.min(maxQ, Math.round((q + step) * 100) / 100))} className="flex size-10 items-center justify-center text-ink-2 disabled:opacity-40">
                  <Plus aria-hidden className="size-4" />
                </button>
              </div>
            )}
            {units.length > 0 && (
              <>
                <label htmlFor={unitId} className="sr-only">
                  Unit
                </label>
                <select
                  id={unitId}
                  value={unit ?? ""}
                  disabled={units.length < 2}
                  onChange={(e) => {
                    const u = e.target.value;
                    setUnit(u);
                    setQuantity(u === "g" || u === "ml" ? 100 : 1);
                  }}
                  className="h-10 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink disabled:opacity-70"
                >
                  {units.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </>
            )}
            <label htmlFor={mealId} className="sr-only">
              Meal
            </label>
            <select id={mealId} value={meal} onChange={(e) => setMeal(e.target.value)} className="h-10 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink">
              {[...new Set([...(entry.meal && !MEALS.includes(entry.meal as Meal) ? [entry.meal] : []), ...MEALS])].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">{provenance(entry)}</p>
            <div className="flex items-center gap-2">
              <button type="button" onClick={remove} disabled={busy !== null} className="h-10 rounded-[10px] px-3 text-sm font-medium text-critical-ink hover:bg-critical/10 disabled:opacity-50">
                {busy === "delete" ? <Loader2 aria-label="Deleting" className="size-4 animate-spin" /> : confirmDelete ? "Tap again to delete" : "Delete"}
              </button>
              <button type="button" onClick={save} disabled={!changed || busy !== null} className="btn-primary inline-flex h-10 items-center gap-2 rounded-[10px] px-4 text-sm font-semibold disabled:opacity-50">
                {busy === "save" && <Loader2 aria-hidden className="size-4 animate-spin" />}
                Save
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-critical-ink">
              {error}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
