import type { ReactNode } from "react";
import Link from "next/link";
import { Dumbbell } from "lucide-react";
import type { DayView } from "@/lib/server/day";
import type { DailySummary } from "@/lib/server/summary";
import { fmtDateMedium, fmtNumber } from "@/lib/shared/format";
import { VerdictBadge } from "@/components/dashboard";

/**
 * The top of the Today page: the date, whether it is today, and the one finding
 * (the status and its headline, then the per-measure strip). `actions` holds the
 * date navigation and the copy button. Everything shown is derived from the same
 * DayView as the panels below it.
 */
const QUIET = new Set(["no_data", "future", "in_progress"]);

/** "1,049 kcal left · 106 g protein to go", or the next step when targets or food are missing. */
function RemainingLine({ view, isToday }: { view: DayView; isToday: boolean }) {
  const s = view.summary;
  const kcalTarget = (s.targets?.calories as number | null | undefined) ?? null;
  const proteinTarget = (s.targets?.protein_g as number | null | undefined) ?? null;
  const logged = s.food.entries > 0;
  if (kcalTarget == null) {
    return (
      <p className="text-base text-ink-2">
        {logged ? `${fmtNumber(s.food.totals.calories)} kcal logged. ` : ""}
        <Link href="/settings#targets" className="font-semibold text-ink underline decoration-accent decoration-2 underline-offset-4">
          Set your daily target
        </Link>{" "}
        to see what&apos;s left.
      </p>
    );
  }
  const left = kcalTarget - s.food.totals.calories;
  const partial = s.food.missing.calories > 0;
  const protein = proteinTarget != null ? proteinTarget - (s.food.totals.protein_g ?? 0) : null;
  const parts = [
    left >= 0 ? `${fmtNumber(left)}${partial ? "?" : ""} kcal left` : `${fmtNumber(-left)} kcal over`,
    protein != null ? (protein > 0 ? `${fmtNumber(protein)} g protein to go` : "protein done") : null,
  ].filter(Boolean);
  return (
    <p className="font-display text-2xl leading-tight font-semibold tracking-tight text-ink md:text-3xl">
      {!logged && isToday ? <span className="text-ink-2">Nothing logged yet · </span> : null}
      {parts.join(" · ")}
    </p>
  );
}

/**
 * The top of the Today page: a one-line date with its navigation, then the
 * answer to "what's left today?". `actions` holds the date navigation and the
 * overflow menu.
 */
export function TodayTitle({ view, date, kicker, actions }: { view: DayView; date: string; kicker: string; actions: ReactNode }) {
  return (
    <header aria-label="Day summary">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-sm font-medium text-ink-2" data-testid="day-heading" data-date={date}>
          <span data-testid="day-kicker">{kicker}</span>
          <span aria-hidden> · </span>
          {fmtDateMedium(date)}
        </h1>
        <div className="flex items-center gap-2">{actions}</div>
      </div>
      <div className="mt-3 space-y-2">
        <RemainingLine view={view} isToday={view.today === date} />
        {/* The day's finding in words, when it says more than the line above (incomplete totals, over or under target). */}
        {!QUIET.has(view.verdict.status) && (
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-2">
            <VerdictBadge status={view.verdict.status} />
            <span>{view.verdict.headline}</span>
          </p>
        )}
      </div>
    </header>
  );
}

/** A thin bar on the answer panel's dark field. The number beside it carries the meaning; the bar is only a picture of it. */
function FieldBar({
  label,
  value,
  target,
  unit,
  fill,
  overIsBad,
  emptyLabel,
  height = "h-1.5",
}: {
  label: string;
  value: number | null;
  target: number | null;
  unit: string;
  fill: string;
  overIsBad: boolean;
  emptyLabel: string;
  height?: string;
}) {
  const pct = value != null && target != null && target > 0 ? value / target : null;
  if (target == null || target <= 0) return <p className="mt-1 text-xs text-hero-ink-2">Target not set</p>;
  return (
    <div
      role="meter"
      aria-label={`${label}: ${value == null ? emptyLabel.toLowerCase() : fmtNumber(value)} of ${fmtNumber(target)} ${unit}`.trim()}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={value ?? 0}
      className={`relative mt-2 overflow-hidden rounded-full bg-white/15 ${height}`}
    >
      <div className="h-full rounded-full" style={{ width: `${Math.min(pct ?? 0, 1) * 100}%`, background: fill }} />
      {overIsBad && pct != null && pct > 1 && <div aria-hidden className="absolute inset-y-0 right-0 w-1 bg-warning" title="Over target" />}
    </div>
  );
}

const ROWS = [
  { key: "protein_g", label: "Protein", overIsBad: false },
  { key: "carbs_g", label: "Carbs", overIsBad: true },
  { key: "fat_g", label: "Fat", overIsBad: true },
  { key: "fiber_g", label: "Fiber", overIsBad: false },
] as const;

/**
 * The answer to "am I on track, and what's left?": calories as the leading
 * figure with what remains, then protein, carbs, fat and fiber against their
 * targets. Replaces the old ring pair, Calories card and Macros card.
 * Partial totals keep their "+" and their explanation.
 */
export function AnswerPanel({ summary }: { summary: DailySummary }) {
  const t = summary.targets;
  const logged = summary.food.entries > 0;
  const target = (t?.calories as number | null | undefined) ?? null;
  const eaten = summary.food.totals.calories;
  const missing = summary.food.missing.calories;
  const diff = target != null ? target - eaten : null;
  const exercise = summary.estimated_exercise_calories;

  return (
    <section className="hero rounded-2xl p-6" aria-label="Calories and macros">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="tabular font-display text-[44px] leading-none font-semibold tracking-tight">
          {logged ? fmtNumber(eaten) : "–"}
          {logged && missing > 0 && <span className="text-3xl text-hero-ink-2">+</span>}
        </p>
        <p className="text-sm text-hero-ink-2">{target != null ? `of ${fmtNumber(target)} kcal` : "kcal"}</p>
      </div>
      <p className="mt-1.5 text-sm text-hero-ink-2">
        {!logged
          ? `No food logged${target != null ? ` · target ${fmtNumber(target)} kcal` : ""}.`
          : missing > 0
            ? `Partial: ${missing} ${missing === 1 ? "entry has" : "entries have"} no calories yet`
            : diff == null
              ? "Calorie target not set"
              : diff >= 0
                ? `${fmtNumber(diff)} kcal remaining`
                : `${fmtNumber(-diff)} kcal over target`}
      </p>
      <FieldBar label="Food intake" value={logged ? eaten : null} target={target} unit="kcal" fill="var(--accent)" overIsBad emptyLabel="No food logged" height="h-2.5" />

      <ul className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-1" aria-label="Macros against targets">
        {ROWS.map((r) => {
          const value = logged ? summary.food.totals[r.key] : null;
          const rowTarget = (t?.[r.key] as number | null | undefined) ?? null;
          const gaps = summary.food.missing[r.key];
          return (
            <li key={r.key}>
              <p className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium">{r.label}</span>
                <span className="tabular text-hero-ink-2">
                  {value == null ? (
                    "No food logged"
                  ) : (
                    <>
                      <span className="font-semibold text-hero-ink">{fmtNumber(value)}</span>
                      {rowTarget != null ? ` / ${fmtNumber(rowTarget)}` : ""} g
                    </>
                  )}
                </span>
              </p>
              <FieldBar label={r.label} value={value} target={rowTarget} unit="g" fill="var(--hero-ink-2)" overIsBad={r.overIsBad} emptyLabel="No food logged" />
              {gaps > 0 && (
                <p className="mt-1 text-xs text-hero-ink-2">
                  Partial: {gaps} {gaps === 1 ? "entry" : "entries"} unknown, so the true total may be higher
                </p>
              )}
            </li>
          );
        })}
      </ul>

      <p className="mt-6 flex items-start gap-2 text-xs text-hero-ink-2">
        <Dumbbell aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Exercise (estimated): <span className="font-medium text-hero-ink">{exercise == null ? "none recorded" : `≈ ${fmtNumber(exercise)} kcal`}</span>. Shown separately and never added back to your food budget.
        </span>
      </p>
    </section>
  );
}

