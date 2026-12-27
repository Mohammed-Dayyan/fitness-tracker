import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, ChevronRightIcon } from "lucide-react";
import { VerdictBadge } from "@/components/dashboard";
import { HistoryCalendar } from "@/components/history-calendar";
import { DayWatcher } from "@/components/day-watcher";
import { Card, EmptyState, PageHeader, PageSkeleton } from "@/components/ui";
import { requireOwner } from "@/lib/server/auth/current-owner";
import { getDayContext } from "@/lib/server/day";
import { getHistory, resolveHistoryRange, type HistoryDay } from "@/lib/server/history";
import { addMonths, fmtDateMedium, fmtDateShort, fmtMonth, fmtNumber } from "@/lib/shared/format";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage({ searchParams }: PageProps<"/history">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <History searchParams={searchParams} />
    </Suspense>
  );
}

function calories(d: HistoryDay) {
  const f = d.summary.food;
  if (!f.entries) return "–";
  const target = d.summary.targets?.calories as number | null | undefined;
  return `${fmtNumber(f.totals.calories)}${f.missing.calories ? "+" : ""}${target != null ? ` / ${fmtNumber(target)}` : ""}`;
}
const protein = (d: HistoryDay) =>
  d.summary.food.entries && d.summary.food.missing.protein_g < d.summary.food.entries
    ? `${fmtNumber(d.summary.food.totals.protein_g)}${d.summary.food.missing.protein_g ? "+" : ""} g`
    : "–";
const training = (d: HistoryDay) => {
  const w = d.summary.workouts.count;
  const c = d.summary.cardio.count;
  return w + c === 0 ? "–" : [w ? `${w} workout${w > 1 ? "s" : ""}` : null, c ? `${c} cardio` : null].filter(Boolean).join(", ");
};
// Partial only for the figure shown: missing fiber doesn't make the calories partial.
const partial = (d: HistoryDay) => d.summary.food.entries > 0 && d.summary.food.missing.calories > 0;

async function History({ searchParams }: { searchParams: PageProps<"/history">["searchParams"] }) {
  const { ownerId } = await requireOwner();
  const ctx = await getDayContext(ownerId);
  const sp = await searchParams;
  const { range, error } = resolveHistoryRange(sp, ctx.today);
  const showAll = sp.all === "1";
  const view = await getHistory(ownerId, range, ctx.today, showAll);

  const base = range.kind === "month" ? `month=${range.month}` : `from=${range.from}&to=${range.to}`;
  const toggleHref = `/history?${base}${showAll ? "" : "&all=1"}`;
  const thisMonth = ctx.today.slice(0, 7);
  const navBtn = "inline-flex size-9 items-center justify-center rounded-[10px] bg-surface-2 text-ink-2 hover:text-ink";
  const title = range.kind === "month" ? fmtMonth(range.month) : `${fmtDateShort(range.from)} – ${fmtDateShort(range.to)}`;

  // Only days that got an under/over/on-target judgement count (not incomplete, in-progress or empty days).
  const judged = view.days.filter((d) => ["on_target", "under", "over", "mixed"].includes(d.verdict.status)).length;
  const onTarget = view.days.filter((d) => d.verdict.status === "on_target").length;

  return (
    <div className="space-y-6">
      <DayWatcher today={ctx.today} msUntilNextDay={ctx.msUntilNextDay} />
      <PageHeader
        title="History"
        subtitle={title}
        actions={
          range.kind === "month" ? (
            <div className="flex items-center gap-2">
              <Link href={`/history?month=${addMonths(range.month, -1)}${showAll ? "&all=1" : ""}`} className={navBtn} aria-label="Previous month">
                <ChevronLeft aria-hidden className="size-4" />
              </Link>
              {range.month < thisMonth ? (
                <Link href={`/history?month=${addMonths(range.month, 1)}${showAll ? "&all=1" : ""}`} className={navBtn} aria-label="Next month">
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
              ) : (
                <span className={`${navBtn} opacity-40`} aria-hidden>
                  <ChevronRight className="size-4" />
                </span>
              )}
            </div>
          ) : (
            <Link href="/history" className="rounded-[10px] bg-surface-2 px-3 py-2 text-sm font-medium text-ink-2 hover:text-ink">
              Back to this month
            </Link>
          )
        }
      />

      <details open={range.kind === "range"}>
        <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink">Custom range</summary>
        <form action="/history" method="get" className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="h-from" className="block text-xs text-ink-2">From</label>
            <input id="h-from" name="from" type="date" defaultValue={range.from} max={ctx.today} required className="h-9 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink" />
          </div>
          <div>
            <label htmlFor="h-to" className="block text-xs text-ink-2">To</label>
            <input id="h-to" name="to" type="date" defaultValue={range.to} max={ctx.today} required className="h-9 rounded-[10px] border border-line bg-surface px-2 text-sm text-ink" />
          </div>
          {showAll && <input type="hidden" name="all" value="1" />}
          <button type="submit" className="h-9 rounded-[10px] bg-surface-2 px-3 text-sm font-medium text-ink hover:opacity-80">
            Show range
          </button>
        </form>
      </details>
      {error && (
        <p role="alert" className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink-2">
          {error}
        </p>
      )}

      {range.kind === "month" && view.totalDays > 0 && (
        <Card>
          <HistoryCalendar days={view.allDays} today={ctx.today} />
        </Card>
      )}

      {view.totalDays > 0 && (
        <p className="tabular text-sm text-ink-2" data-testid="history-summary">
          {[
            `Logged ${view.loggedDays} of ${view.totalDays} days`,
            judged > 0 ? `all targets met on ${onTarget} of ${judged} ${judged === 1 ? "day" : "days"}` : null,
            view.avgCalories != null ? `${fmtNumber(view.avgCalories)} kcal a day on average` : null,
            view.sessions ? `${view.sessions} training ${view.sessions === 1 ? "session" : "sessions"}` : null,
            view.avgSteps != null ? `${fmtNumber(view.avgSteps)} steps a day` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      <Card
        title={showAll ? "All dates" : "Logged days"}
        action={
          <Link href={toggleHref} className="text-xs font-medium text-ink-2 hover:text-ink">
            {showAll ? "Show logged days only" : "Show all dates"}
          </Link>
        }
      >
        {view.totalDays === 0 ? (
          <EmptyState icon={CalendarDays} title="This period hasn't started yet" />
        ) : view.days.length === 0 ? (
          <EmptyState icon={CalendarDays} title={`Nothing logged in ${title}`}>
            Type what you ate on the <Link href="/" className="font-medium underline">Today</Link> page, or import history from{" "}
            <Link href="/data" className="font-medium underline">Import &amp; export</Link>.
          </EmptyState>
        ) : (
            <ul className="divide-y divide-line" aria-label={showAll ? "Every date in the period, newest first" : "Days with records, newest first"}>
              {view.days.map((d) => {
                const facts = [
                  d.summary.food.entries ? `${calories(d)} kcal${partial(d) ? " (partial)" : ""}` : null,
                  protein(d) !== "–" ? `${protein(d)} protein` : null,
                  training(d) !== "–" ? training(d) : null,
                  d.summary.steps != null ? `${fmtNumber(d.summary.steps)} steps` : null,
                  d.summary.weight_kg != null ? `${fmtNumber(d.summary.weight_kg, 1)} kg` : null,
                ].filter(Boolean);
                return (
                  <li key={d.summary.date}>
                    <Link href={`/?date=${d.summary.date}`} className={`flex items-center gap-3 py-3 hover:bg-surface-2 ${d.summary.has_data ? "" : "text-muted"}`}>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-ink">{fmtDateMedium(d.summary.date)}</span>
                          <VerdictBadge status={d.verdict.status} />
                        </div>
                        <p className="tabular mt-0.5 text-sm text-ink-2">{facts.length ? facts.join(" · ") : "Nothing logged"}</p>
                      </div>
                      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted" />
                    </Link>
                  </li>
                );
              })}
            </ul>
        )}
      </Card>
    </div>
  );
}
