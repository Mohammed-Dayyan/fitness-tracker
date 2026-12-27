"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, Loader2, Minus, Plus, X } from "lucide-react";
import {
  COUNTER_FROM,
  MAX_DEMO_CHARS,
  MAX_LOG_CHARS,
  MAX_QUANTITY,
  MEALS,
  QUANTITY_STEP,
  scaleNutrition,
  sumNutrition,
  type DishOption,
  type Draft,
  type DraftItem,
  type FoodUnit,
  type Meal,
  type Nutrition,
} from "@/lib/shared/food-log";
import { fmtNumber } from "@/lib/shared/format";

/** Key for a meal typed on the home page, carried through sign-up into the app. */
export const PENDING_MEAL_KEY = "ft:pending-meal";

const EXAMPLES = ["2 roti, dal, half katori rice", "paneer bhurji, 2 paratha", "whey shake, banana", "masala dosa, sambar, chai"];

type Row = DraftItem & { removed: boolean };

function rowNutrition(r: Row): Nutrition {
  if (r.dish) return scaleNutrition(r.dish.per_unit[r.unit], r.quantity);
  return scaleNutrition(r.estimate_per_unit, r.quantity);
}

function unitsFor(r: Row): FoodUnit[] {
  return r.dish ? r.dish.units : [r.unit];
}

/**
 * Type what you ate, check the result, save it. In "app" mode the result is
 * saved to the signed-in log for `date`. In "demo" mode (public home page)
 * nothing is stored: "Save to my log" keeps the text in this browser and goes
 * to sign-up, where the app reads it again.
 */
export function MealLogger({ mode, date, autoFocus = false }: { mode: "app" | "demo"; date?: string; autoFocus?: boolean }) {
  const router = useRouter();
  const max = mode === "demo" ? MAX_DEMO_CHARS : MAX_LOG_CHARS;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"parse" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const counterId = useId();

  async function parse(value: string) {
    const t = value.trim();
    if (!t || busy) return;
    setBusy("parse");
    setError(null);
    try {
      const res = await fetch(mode === "demo" ? "/api/demo/parse" : "/api/log/parse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(mode === "demo" ? { text: t } : { text: t, date }),
      });
      const data = (await res.json().catch(() => null)) as (Draft & { error?: string; skipped?: string[] }) | null;
      if (!res.ok || !data || data.error) {
        setError(data?.error ?? "Something went wrong. Try again.");
        return;
      }
      setDraft(data);
      setRows(data.items.map((i) => ({ ...i, removed: false })));
    } catch {
      setError("You seem to be offline. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  // A meal typed on the home page before signing up: read it once, then forget it.
  useEffect(() => {
    if (mode !== "app") return;
    const pending = window.localStorage.getItem(PENDING_MEAL_KEY);
    if (!pending) return;
    const t = pending.slice(0, MAX_LOG_CHARS);
    // Deferred so the first render matches the server; then read the meal as if typed.
    // Removed inside the timer so a cancelled run (React's dev double-mount) doesn't lose it.
    const timer = window.setTimeout(() => {
      window.localStorage.removeItem(PENDING_MEAL_KEY);
      setText(t);
      void parse(t);
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Home page: dish names elsewhere on the page put their text in the box and read it.
  useEffect(() => {
    if (mode !== "demo") return;
    const onTry = (e: Event) => {
      const t = String((e as CustomEvent).detail ?? "").slice(0, max);
      setDraft(null);
      setRows([]);
      setText(t);
      void parse(t);
    };
    window.addEventListener("ft:try", onTry);
    return () => window.removeEventListener("ft:try", onTry);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (!autoFocus) return;
    if (window.location.hash === "#log") inputRef.current?.focus();
  }, [autoFocus]);

  function update(ref: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r) => (r.ref === ref ? { ...r, ...patch } : r)));
  }

  function reset() {
    setDraft(null);
    setRows([]);
    setError(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function save() {
    if (!draft || busy) return;
    const kept = rows.filter((r) => !r.removed);
    if (!kept.length) return;
    if (mode === "demo") {
      window.localStorage.setItem(PENDING_MEAL_KEY, text.trim());
      router.push("/register?from=demo");
      return;
    }
    setBusy("save");
    setError(null);
    try {
      const res = await fetch("/api/log/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          parse_id: draft.parse_id,
          date: draft.date || date,
          items: kept.map((r) => ({ ref: r.ref, name: r.name, quantity: r.quantity, unit: r.unit, meal: r.meal, time: r.time, dish_id: r.dish?.id ?? null })),
        }),
      });
      const data = (await res.json().catch(() => null)) as { ids?: string[]; error?: string } | null;
      if (!res.ok || !data?.ids) {
        setError(data?.error ?? "Couldn't save. Try again.");
        return;
      }
      const ids = data.ids;
      setText("");
      setDraft(null);
      setRows([]);
      router.refresh();
      toast.success(`Logged ${ids.length} ${ids.length === 1 ? "item" : "items"}`, {
        duration: 8000,
        action: {
          label: "Undo",
          onClick: async () => {
            const undo = await fetch("/api/food/delete", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) });
            if (undo.ok) {
              toast("Removed.");
              router.refresh();
            } else toast.error("Couldn't undo. Delete the items from the meal list.");
          },
        },
      });
    } catch {
      setError("You seem to be offline. Your meal is still here; try saving again.");
    } finally {
      setBusy(null);
    }
  }

  const showCounter = text.length >= max * COUNTER_FROM;

  if (draft) {
    return (
      <ReviewList
        text={text}
        draft={draft}
        rows={rows}
        mode={mode}
        busy={busy === "save"}
        error={error}
        onUpdate={update}
        onEdit={reset}
        onSave={save}
      />
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void parse(text);
      }}
      aria-busy={busy === "parse"}
    >
      <label htmlFor={inputId} className="sr-only">
        What did you eat?
      </label>
      <textarea
        id={inputId}
        ref={inputRef}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void parse(text);
        }}
        maxLength={max}
        rows={3}
        placeholder="2 roti, dal, half katori rice, chai with sugar"
        aria-describedby={showCounter ? counterId : undefined}
        aria-invalid={error ? true : undefined}
        className="block w-full resize-none rounded-xl border border-line bg-surface px-4 py-3 text-base leading-relaxed text-ink placeholder:text-muted focus:border-accent-ink"
      />
      <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => {
              setText(ex);
              void parse(ex);
            }}
            className="shrink-0 rounded-full border border-line px-3 py-1.5 text-[13px] whitespace-nowrap text-ink-2 hover:border-ink-2 hover:text-ink"
          >
            {ex}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {showCounter ? (
            <span id={counterId} className="tabular">
              {text.length}/{max}
            </span>
          ) : (
            "Tip: tap the mic on your keyboard and just say it."
          )}
        </p>
        <button type="submit" disabled={!text.trim() || busy !== null} className="btn-primary inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] px-5 text-sm font-semibold whitespace-nowrap disabled:opacity-50">
          {busy === "parse" && <Loader2 aria-hidden className="size-4 animate-spin" />}
          Count it
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-critical-ink">
          {error}
        </p>
      )}
    </form>
  );
}

function ReviewList({
  text,
  draft,
  rows,
  mode,
  busy,
  error,
  onUpdate,
  onEdit,
  onSave,
}: {
  text: string;
  draft: Draft;
  rows: Row[];
  mode: "app" | "demo";
  busy: boolean;
  error: string | null;
  onUpdate: (ref: number, patch: Partial<Row>) => void;
  onEdit: () => void;
  onSave: () => void;
}) {
  const kept = rows.filter((r) => !r.removed);
  const nutritions = kept.map(rowNutrition);
  const { total, partial } = sumNutrition(nutritions);
  const anyEstimated = kept.some((r) => r.estimated);
  const toCheck = kept.filter((r) => r.check).length;
  const groups = useMemo(() => {
    const by = new Map<Meal, Row[]>();
    for (const r of rows) by.set(r.meal, [...(by.get(r.meal) ?? []), r]);
    return MEALS.filter((m) => by.has(m)).map((m) => [m, by.get(m)!] as const);
  }, [rows]);

  return (
    <div aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm text-ink-2">
          <span className="text-muted">You wrote: </span>
          <q className="break-words">{text}</q>
        </p>
        <button type="button" onClick={onEdit} className="shrink-0 text-sm font-medium text-ink underline decoration-line decoration-2 underline-offset-4 hover:decoration-accent">
          Edit text
        </button>
      </div>

      {toCheck > 0 && (
        <p className="mt-3 text-sm text-warning-ink">
          {toCheck === 1 ? "1 item needs a quick look." : `${toCheck} items need a quick look.`} The amounts there are guesses.
        </p>
      )}

      <div className="mt-4 space-y-5">
        {groups.map(([meal, list]) => (
          <section key={meal} aria-label={meal}>
            <MealPicker meal={meal} onChange={(m) => list.forEach((r) => onUpdate(r.ref, { meal: m }))} />
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {list.map((r) => (r.removed ? <RemovedRow key={r.ref} row={r} onRestore={() => onUpdate(r.ref, { removed: false })} /> : <ItemRow key={r.ref} row={r} onUpdate={onUpdate} />))}
            </ul>
          </section>
        ))}
      </div>

      {draft.skipped.length > 0 && (
        <p className="mt-3 text-sm text-ink-2">
          Not counted: {draft.skipped.map((s) => `“${s}”`).join(", ")}. Add them with simpler names, like &ldquo;2 idli&rdquo;.
        </p>
      )}

      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <p className="tabular text-sm text-ink-2">
          <span className="text-muted">Total </span>
          <span className="font-display text-2xl font-semibold text-ink">
            {anyEstimated && total.calories != null ? "≈ " : ""}
            {fmtNumber(total.calories)}
            {partial.calories && total.calories != null ? "+" : ""}
          </span>{" "}
          kcal · <span className="font-semibold text-ink">{fmtNumber(total.protein_g)}</span>
          {partial.protein_g && total.protein_g != null ? "+" : ""} g protein
        </p>
        <div className="flex flex-col items-end gap-1.5">
          <button type="button" onClick={onSave} disabled={busy || !kept.length} className="btn-primary inline-flex h-11 items-center gap-2 rounded-[10px] px-5 text-sm font-semibold disabled:opacity-50">
            {busy && <Loader2 aria-hidden className="size-4 animate-spin" />}
            {mode === "demo" ? "Save to my log" : kept.length === 1 ? "Save 1 item" : `Save ${kept.length} items`}
          </button>
          {mode === "demo" && <p className="text-xs text-muted">Free during beta. No card needed.</p>}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-critical-ink">
          {error}
        </p>
      )}
    </div>
  );
}

function MealPicker({ meal, onChange }: { meal: Meal; onChange: (m: Meal) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">
        Meal
      </label>
      <select id={id} value={meal} onChange={(e) => onChange(e.target.value as Meal)} className="rounded-md bg-transparent py-0.5 pr-1 text-sm font-semibold text-ink">
        {MEALS.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );
}

function ItemRow({ row, onUpdate }: { row: Row; onUpdate: (ref: number, patch: Partial<Row>) => void }) {
  const n = rowNutrition(row);
  const units = unitsFor(row);
  const step = QUANTITY_STEP[row.unit];
  const maxQ = MAX_QUANTITY[row.unit];
  const unitId = useId();
  const setQty = (q: number) => onUpdate(row.ref, { quantity: Math.min(maxQ, Math.max(step, Math.round(q * 100) / 100)) });

  return (
    <li className={`py-3 ${row.check ? "border-l-2 border-warning pl-3" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <DishSwitch row={row} onPick={(d) => onUpdate(row.ref, { dish: d, name: d.name, unit: d.units.includes(row.unit) ? row.unit : d.units[0], estimated: !d.reviewed, check: false })} />
          <p className="mt-0.5 text-xs text-muted">
            {row.estimated ? <span className="text-ink-2">Estimated</span> : "From the dish table"}
            {row.check && <span className="text-warning-ink"> · check the portion</span>}
          </p>
        </div>
        <p className="tabular shrink-0 text-right text-sm">
          <span className="font-semibold text-ink">{n.calories == null ? "–" : `${row.estimated ? "≈ " : ""}${fmtNumber(n.calories)}`}</span>
          <span className="text-muted"> kcal</span>
          <br />
          <span className="text-xs text-muted">{n.protein_g == null ? "protein unknown" : `${fmtNumber(n.protein_g, 1)} g protein`}</span>
        </p>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="flex items-center rounded-[10px] border border-line">
          <button type="button" aria-label={`Less ${row.name}`} onClick={() => setQty(row.quantity - step)} disabled={row.quantity <= step} className="flex size-10 items-center justify-center text-ink-2 disabled:opacity-40">
            <Minus aria-hidden className="size-4" />
          </button>
          <span className="tabular min-w-10 text-center text-sm font-medium text-ink" aria-live="polite">
            {fmtNumber(row.quantity, 2)}
          </span>
          <button type="button" aria-label={`More ${row.name}`} onClick={() => setQty(row.quantity + step)} disabled={row.quantity + step > maxQ} className="flex size-10 items-center justify-center text-ink-2 disabled:opacity-40">
            <Plus aria-hidden className="size-4" />
          </button>
        </div>
        <label htmlFor={unitId} className="sr-only">
          Unit for {row.name}
        </label>
        <select
          id={unitId}
          value={row.unit}
          disabled={units.length < 2}
          onChange={(e) => {
            const unit = e.target.value as FoodUnit;
            onUpdate(row.ref, { unit, quantity: Math.min(MAX_QUANTITY[unit], unit === "g" || unit === "ml" ? 100 : 1) });
          }}
          className="h-10 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink disabled:opacity-70"
        >
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => onUpdate(row.ref, { removed: true })} aria-label={`Remove ${row.name}`} className="ml-auto flex size-10 items-center justify-center rounded-[10px] text-muted hover:text-ink">
          <X aria-hidden className="size-4" />
        </button>
      </div>
    </li>
  );
}

function RemovedRow({ row, onRestore }: { row: Row; onRestore: () => void }) {
  return (
    <li className="flex items-center justify-between py-3 text-sm text-muted">
      <span className="line-through">{row.name}</span>
      <button type="button" onClick={onRestore} className="font-medium text-ink underline decoration-line decoration-2 underline-offset-4">
        Put back
      </button>
    </li>
  );
}

/** The item name; tapping it lists nearby dishes to switch to. */
function DishSwitch({ row, onPick }: { row: Row; onPick: (d: DishOption) => void }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (!row.alternatives.length) return <p className="truncate text-sm font-semibold text-ink">{row.name}</p>;
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)} className="inline-flex max-w-full items-center gap-1 text-left text-sm font-semibold text-ink">
        <span className="truncate">{row.name}</span>
        <ChevronDown aria-hidden className="size-3.5 shrink-0 text-muted" />
      </button>
      {open && (
        <ul id={listId} className="mt-1.5 flex flex-wrap gap-1.5">
          <li className="w-full text-xs text-muted">Not right? Switch to:</li>
          {row.alternatives.map((d) => (
            <li key={d.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(d);
                  setOpen(false);
                }}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-2 hover:border-ink-2 hover:text-ink"
              >
                {d.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
