import { Suspense } from "react";
import Link from "next/link";
import { Info, MoreHorizontal, Upload } from "lucide-react";
import { TargetBarChart } from "@/components/charts/target-bar-chart";
import { CopyButton, DateNav } from "@/components/client-actions";
import { DailyQuickLog } from "@/components/quick-log";
import { ActivityCard, MealTimeline, SERIES, TrainingCard, WhyCard } from "@/components/dashboard";
import { DayWatcher } from "@/components/day-watcher";
import { MealLogger } from "@/components/log/meal-logger";
import { AnswerPanel, TodayTitle } from "@/components/today-hero";
import { Card, PageSkeleton } from "@/components/ui";
import { requireOwner } from "@/lib/server/auth/current-owner";
import { getDayView, resolveDate } from "@/lib/server/day";
import { addDays } from "@/lib/shared/dates";
import { fmtDateShort } from "@/lib/shared/format";

export default function DashboardPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

/** Rarely used day actions, kept out of the way. */
function DayMenu({ date }: { date: string }) {
  return (
    <details className="relative">
      <summary aria-label="More actions" className="flex size-9 cursor-pointer list-none items-center justify-center rounded-[10px] border border-line text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
        <MoreHorizontal aria-hidden className="size-4" />
      </summary>
      <div className="card absolute right-0 z-30 mt-2 flex w-56 flex-col gap-1 rounded-xl p-2 shadow-none">
        <CopyButton url={`/api/export?scope=day&date=${date}`} label="Copy day JSON" json />
        <Link href="/data" className="inline-flex h-9 items-center gap-2 rounded-[10px] px-3 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
          <Upload aria-hidden className="size-4" />
          Import from an assistant
        </Link>
      </div>
    </details>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const { ownerId } = await requireOwner();
  // One decision about "today" per request; every section below uses `date`.
  const ctx = await resolveDate(ownerId, (await searchParams).date);
  const { date, today } = ctx;
  const view = await getDayView(ownerId, date, ctx);
  const kicker = date === today ? "Today" : date < today ? "Past day" : "Upcoming day";
  const weekFrom = view.week[0]?.date ?? date;
  const future = date > today;

  return (
    <div className="space-y-6">
      <DayWatcher today={today} msUntilNextDay={ctx.msUntilNextDay} />
      <TodayTitle
        view={view}
        date={date}
        kicker={kicker}
        actions={
          <>
            <DateNav date={date} prev={addDays(date, -1)} next={addDays(date, 1)} today={today} />
            <DayMenu date={date} />
          </>
        }
      />

      {ctx.invalidRequest && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink-2">
          <Info aria-hidden className="size-4" />
          The date in the address wasn&apos;t a valid calendar date, so today is shown.
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {!future && (
            <section id="log" aria-label="Log food" className="card scroll-mt-6 rounded-2xl p-5">
              <h2 className="mb-3 font-display text-lg font-semibold tracking-tight text-ink">
                {date === today ? "What did you eat?" : `What did you eat on ${fmtDateShort(date)}?`}
              </h2>
              <MealLogger key={date} mode="app" date={date} autoFocus />
            </section>
          )}
          <MealTimeline meals={view.meals} />
        </div>
        <div className="min-w-0 space-y-6">
          <AnswerPanel summary={view.summary} />
          <ActivityCard
            summary={view.summary}
            measurements={view.measurements}
            note={view.note}
            quickLog={<DailyQuickLog key={date} date={date} today={today} steps={view.summary.steps} weightKg={view.summary.weight_kg} embedded />}
          />
          <WhyCard verdict={view.verdict} />
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <TrainingCard workouts={view.workouts} cardio={view.cardio} />
        <Card
          title={`7 days to ${fmtDateShort(date)}: calories`}
          action={
            <Link href="/trends" className="text-xs font-medium text-ink-2 hover:text-ink">
              See progress →
            </Link>
          }
        >
          <TargetBarChart
            height={180}
            color={SERIES.calories}
            label="Calories"
            unit="kcal"
            summary={`${fmtDateShort(weekFrom)} to ${fmtDateShort(date)}: food logged on ${view.week.filter((d) => d.food.entries > 0).length} of 7 days.`}
            data={view.week.map((d) => ({
              date: d.date,
              value: d.food.entries ? d.food.totals.calories : null,
              target: (d.targets?.calories as number | null | undefined) ?? null,
              partial: d.food.missing.calories > 0,
            }))}
          />
        </Card>
      </div>
    </div>
  );
}
