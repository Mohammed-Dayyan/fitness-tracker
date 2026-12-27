import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Beef, CalendarRange, ChevronRight, Flame, Footprints, Scale } from "lucide-react";
import { TargetBarChart } from "@/components/charts/target-bar-chart";
import { WeightChart } from "@/components/charts/weight-chart";
import { SERIES } from "@/components/dashboard";
import { Card, EmptyState, PageHeader, PageSkeleton, SEG_ITEM, Segmented } from "@/components/ui";
import { requireOwner } from "@/lib/server/auth/current-owner";
import { getDayContext } from "@/lib/server/day";
import { DayWatcher } from "@/components/day-watcher";
import { getTrends } from "@/lib/server/trends";
import { listTargets } from "@/lib/server/repo";
import { progressSummary } from "@/lib/shared/progress-summary";
import { targetsInEffect } from "@/lib/shared/targets";
import { resolveTrendRange } from "@/lib/shared/trend-range";
import { buildWeightLog } from "@/lib/shared/weight-log";
import { fmtDateMedium, fmtDateShort, fmtNumber } from "@/lib/shared/format";

export const metadata: Metadata = { title: "Progress" };

const PRESETS = [
  { key: "7", label: "7 days" },
  { key: "30", label: "30 days" },
  { key: "90", label: "90 days" },
  { key: "mtd", label: "This month" },
] as const;

export default function TrendsPage({ searchParams }: PageProps<"/trends">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <TrendsView searchParams={searchParams} />
    </Suspense>
  );
}

async function TrendsView({ searchParams }: { searchParams: PageProps<"/trends">["searchParams"] }) {
  const { ownerId } = await requireOwner();
  const ctx = await getDayContext(ownerId);
  const today = ctx.today;
  const range = resolveTrendRange(await searchParams, today);
  const [t, targets] = await Promise.all([getTrends(ownerId, range.from, range.to), listTargets(ownerId)]);
  const a = t.adherence;
  const current = targetsInEffect(targets, range.to);
  const summary = progressSummary({
    days: t.days,
    adherence: a,
    goalWeightKg: (current?.goal_weight_kg as number | null | undefined) ?? null,
    proteinTarget: (current?.protein_g as number | null | undefined) ?? null,
  });
  const hasWeights = t.days.some((d) => d.weight_kg != null);
  const foodDays = t.days.filter((d) => d.logged).length;
  const stepDays = t.days.filter((d) => d.steps != null).length;
  const coverage = (n: number, what: string) =>
    `${what} on ${n} of ${a.days} days. Days without data are left empty, never drawn as zero.`;

  return (
    <div className="space-y-6">
      <DayWatcher today={today} msUntilNextDay={ctx.msUntilNextDay} />
      <PageHeader
        title="Progress"
        subtitle={`${fmtDateShort(range.from)} – ${fmtDateShort(range.to)} · ${a.days} days`}
        actions={
          <Link href="/exercises" className="inline-flex h-9 items-center gap-1 rounded-[10px] px-3 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink">
            Your lifts
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        }
      />

      {/* Filters: one row above the charts. */}
      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Date range">
          {PRESETS.map((p) => (
            <Link key={p.key} href={`/trends?range=${p.key}`} aria-current={range.key === p.key ? "true" : undefined} className={SEG_ITEM}>
              {p.label}
            </Link>
          ))}
        </Segmented>
        <details className="ml-auto" open={range.key === "custom"}>
          <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink">Custom range</summary>
        <form action="/trends" method="get" className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="range" value="custom" />
          <label className="sr-only" htmlFor="from">From</label>
          <input id="from" name="from" type="date" defaultValue={range.from} required className="h-9 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink" />
          <span className="text-sm text-ink-2">to</span>
          <label className="sr-only" htmlFor="to">To</label>
          <input id="to" name="to" type="date" defaultValue={range.to} required className="h-9 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink" />
          <button type="submit" aria-current={range.key === "custom" ? "true" : undefined} className={`${SEG_ITEM} h-9 bg-surface-2`}>
            Apply
          </button>
        </form>
        </details>
      </div>
      {range.notice && (
        <p role="status" className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink-2">
          {range.notice}
        </p>
      )}
      {range.error && (
        <p role="alert" className="rounded-lg bg-warning/18 px-3 py-2 text-sm text-warning-ink">
          {range.error}
        </p>
      )}

      <section aria-label="Summary" className="space-y-4">
        <p className="max-w-3xl font-display text-2xl leading-snug font-semibold tracking-tight text-ink md:text-3xl" data-testid="progress-sentence">
          {summary.sentence}
        </p>
        {summary.detail && <p className="text-ink-2">{summary.detail}</p>}
        <dl className="grid gap-x-10 gap-y-4 sm:grid-cols-3">
          {summary.figures.map((f) => (
            <div key={f.label}>
              <dt className="text-sm text-ink-2">{f.label}</dt>
              <dd className="tabular font-display text-2xl font-semibold text-ink">{f.value}</dd>
              <dd className="text-xs text-muted">{f.sub}</dd>
            </div>
          ))}
        </dl>
      </section>

      {a.days_logged === 0 && !hasWeights && a.steps.evaluated === 0 ? (
        <Card>
          <EmptyState icon={CalendarRange} title="No data in this range">
            Choose another range or import history on the <Link href="/data" className="font-medium underline">Data</Link> page.
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid gap-4">
            <Card title="Body weight (7-day average)">
              {t.weight.weigh_ins >= 2 ? (
                <WeightChart
                  summary={`${t.weight.weigh_ins} weigh-ins in ${a.days} days. The line is the average of weigh-ins in the previous 7 days.`}
                  data={t.days.map((d) => ({ date: d.date, weight_kg: d.weight_kg, weight_avg7: d.weight_avg7 }))}
                />
              ) : (
                <EmptyState icon={Scale} title={t.weight.weigh_ins ? "Only 1 weigh-in in this range" : "No weigh-ins in this range"}>
                  {t.weight.last ? `${fmtNumber(t.weight.last.kg, 1)} kg on ${fmtDateShort(t.weight.last.date)}. ` : ""}A trend needs at least two.
                </EmptyState>
              )}
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Calories vs target">
              {foodDays < 2 ? (
                <EmptyState icon={Flame} title={foodDays ? "Only 1 day with food in this range" : "No food logged in this range"}>
                  A chart needs at least two days. See the day itself on Today or History.
                </EmptyState>
              ) : (
                <TargetBarChart summary={coverage(foodDays, "Food logged")} color={SERIES.calories} label="Calories" unit="kcal" data={t.days.map((d) => ({ date: d.date, value: d.calories, target: d.calorie_target, partial: d.logged && !d.nutrient_complete.calories }))} />
              )}
            </Card>
            <Card title="Protein vs target">
              {foodDays < 2 ? (
                <EmptyState icon={Beef} title={foodDays ? "Only 1 day with food in this range" : "No food logged in this range"} />
              ) : (
                <TargetBarChart summary={coverage(foodDays, "Food logged")} color={SERIES.protein_g} label="Protein" unit="g" data={t.days.map((d) => ({ date: d.date, value: d.protein_g, target: d.protein_target, partial: d.logged && !d.nutrient_complete.protein_g }))} />
              )}
            </Card>
            <Card title="Steps vs goal">
              {stepDays < 2 ? (
                <EmptyState icon={Footprints} title={stepDays ? "Only 1 day with steps in this range" : "No steps recorded in this range"} />
              ) : (
                <TargetBarChart summary={coverage(stepDays, "Steps recorded")} color={SERIES.steps} label="Steps" unit="" data={t.days.map((d) => ({ date: d.date, value: d.steps, target: d.steps_target }))} />
              )}
            </Card>
          </div>

          <details className="card rounded-2xl p-5">
            <summary className="cursor-pointer text-sm font-medium text-ink">Weight log</summary>
            <div className="mt-4">
            <p className="mb-3 text-xs text-ink-2">
              Every day in the range, newest first. Change is since the previous weigh-in in this range. A day with no weigh-in
              has an Add link that opens that day so you can log it.
            </p>
            {t.weight.weigh_ins === 0 ? (
              <EmptyState icon={Scale} title="No weigh-ins in this range">
                Log your weight on the <Link href="/" className="font-medium underline">Today</Link> page.
              </EmptyState>
            ) : (
              <div className="-mx-5 max-h-96 overflow-auto">
                <table className="tabular w-full min-w-[420px] text-left text-sm">
                  <caption className="sr-only">Weight by day, newest first</caption>
                  <thead className="text-xs text-ink-2">
                    <tr className="border-b border-line">
                      <th scope="col" className="sticky top-0 bg-[var(--card-bg)] px-5 py-2 font-medium">Date</th>
                      <th scope="col" className="sticky top-0 bg-[var(--card-bg)] px-2 py-2 text-right font-medium">Weight</th>
                      <th scope="col" className="sticky top-0 bg-[var(--card-bg)] px-2 py-2 text-right font-medium">Change</th>
                      <th scope="col" className="sticky top-0 bg-[var(--card-bg)] px-5 py-2 text-right font-medium">7-day avg</th>
                    </tr>
                  </thead>
                  <tbody>
                    {buildWeightLog(t.days).map((r) => (
                      <tr key={r.date} className="border-b border-line last:border-0">
                        <th scope="row" className="px-5 py-2 text-left font-medium text-ink">
                          {fmtDateMedium(r.date)}
                        </th>
                        {r.weight_kg == null ? (
                          <td colSpan={2} className="px-2 py-2 text-right text-muted">
                            – <Link href={`/?date=${r.date}`} className="ml-2 font-medium text-accent-ink underline" aria-label={`Add weight for ${fmtDateMedium(r.date)}`}>Add</Link>
                          </td>
                        ) : (
                          <>
                            <td className="px-2 py-2 text-right font-medium text-ink">{fmtNumber(r.weight_kg, 1)} kg</td>
                            <td className="px-2 py-2 text-right text-ink-2">{r.change_kg == null ? "–" : `${r.change_kg > 0 ? "+" : ""}${fmtNumber(r.change_kg, 1)} kg`}</td>
                          </>
                        )}
                        <td className="px-5 py-2 text-right text-ink-2">{r.weight_avg7 == null ? "–" : `${fmtNumber(r.weight_avg7, 1)} kg`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            </div>
          </details>

          <details className="card rounded-2xl p-5">
            <summary className="cursor-pointer text-sm font-medium text-ink">Weekly averages</summary>
            <div className="mt-4">
            <p className="mb-2 text-xs text-ink-2">
              Weeks run Monday to Sunday and show only the dates inside your range. (Nd) is how many days each average covers:
              only days where that nutrient is fully known.
            </p>
            <div className="-mx-5 overflow-x-auto">
              <table className="tabular w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs text-ink-2">
                  <tr className="border-b border-line">
                    <th scope="col" className="px-5 py-2 font-medium">Dates</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">Food days</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">Avg calories</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">Avg protein</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">Avg steps</th>
                    <th scope="col" className="px-5 py-2 text-right font-medium">Sessions</th>
                  </tr>
                </thead>
                <tbody>
                  {[...t.weeks].reverse().map((w) => (
                    <tr key={w.week_start} className="border-b border-line last:border-0">
                      <th scope="row" className="px-5 py-2 text-left font-medium text-ink">
                        {w.from === w.to ? fmtDateShort(w.from) : `${fmtDateShort(w.from)} – ${fmtDateShort(w.to)}`}
                        {w.partial_week && <span className="ml-2 text-xs font-normal text-ink-2">(partial week)</span>}
                      </th>
                      <td className="px-2 py-2 text-right">{w.days_logged}</td>
                      <td className="px-2 py-2 text-right">
                        {w.avg_calories == null ? "–" : fmtNumber(w.avg_calories)}
                        {w.avg_calories != null && <span className="ml-1 text-xs text-ink-2">({w.calorie_days}d)</span>}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {w.avg_protein_g == null ? "–" : `${fmtNumber(w.avg_protein_g)} g`}
                        {w.avg_protein_g != null && <span className="ml-1 text-xs text-ink-2">({w.protein_days}d)</span>}
                      </td>
                      <td className="px-2 py-2 text-right">{fmtNumber(w.avg_steps)}</td>
                      <td className="px-5 py-2 text-right">{w.workouts + w.cardio_sessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </div>
          </details>

          <details className="rounded-2xl px-1 text-sm text-ink-2">
            <summary className="cursor-pointer font-medium text-ink-2 hover:text-ink">How we calculate this</summary>
            <div className="mt-2 max-w-3xl space-y-2">
              <p>
                Weight pace is the change in your 7-day average weight, spread over the weeks between its first and last value in
                this range. The goal is the goal weight in your current targets.
              </p>
              <p>
                Each nutrient is judged only on days where it is fully known and a target exists; a day missing one nutrient
                (say fiber) still counts for the others. Unknown days are left out rather than guessed. Calories count as on target
                within ±10%; protein and steps count as met at 90% or more.
              </p>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
