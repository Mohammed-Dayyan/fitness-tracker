import Link from "next/link";
import type { HistoryDay } from "@/lib/server/history";
import type { VerdictStatus } from "@/lib/server/verdict";
import { dateToDb } from "@/lib/shared/dates";
import { fmtDateLong, fmtNumber } from "@/lib/shared/format";

/** One mark per day: colour plus a word, never colour alone (the word is in the label and the legend). */
const MARK: Record<VerdictStatus, { dot: string; word: string } | null> = {
  on_target: { dot: "bg-good", word: "On target" },
  under: { dot: "bg-[var(--s-calories)]", word: "Under target" },
  over: { dot: "bg-warning", word: "Over target" },
  mixed: { dot: "bg-warning", word: "Some over, some under" },
  incomplete: { dot: "border-2 border-ink-2 bg-transparent", word: "Totals incomplete" },
  in_progress: { dot: "bg-ink-2/40", word: "In progress" },
  no_data: null,
  future: null,
};

const LEGEND: VerdictStatus[] = ["on_target", "under", "over", "incomplete"];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A month as a Monday-first grid. Each logged day links to that day on Today, where it can be edited. */
export function HistoryCalendar({ days, today }: { days: HistoryDay[]; today: string }) {
  if (!days.length) return null;
  const first = days[0].summary.date;
  const lead = (dateToDb(first).getUTCDay() + 6) % 7; // Monday = 0

  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted" aria-hidden>
        {WEEKDAYS.map((w) => (
          <span key={w} className="py-1">
            {w}
          </span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1" aria-label="Days of the month">
        {Array.from({ length: lead }, (_, i) => (
          <li key={`pad-${i}`} aria-hidden />
        ))}
        {days.map(({ summary: s, verdict: v }) => {
          const day = Number(s.date.slice(8));
          const mark = MARK[v.status];
          const kcal = s.food.entries ? `${fmtNumber(s.food.totals.calories)}${s.food.missing.calories ? "+" : ""}` : null;
          const isToday = s.date === today;
          const label = [fmtDateLong(s.date), mark?.word ?? (s.has_data ? "Logged" : "Nothing logged"), kcal ? `${kcal} kcal` : null]
            .filter(Boolean)
            .join(", ");
          const body = (
            <>
              <span className={`tabular text-sm ${s.has_data ? "font-semibold text-ink" : "text-muted"}`}>{day}</span>
              <span className="flex h-2.5 items-center justify-center">
                {mark ? <span aria-hidden className={`size-2.5 rounded-full ${mark.dot}`} /> : s.has_data ? <span aria-hidden className="size-1.5 rounded-full bg-muted" /> : null}
              </span>
              <span className="tabular hidden h-4 text-[11px] leading-4 text-ink-2 sm:block">{kcal ?? ""}</span>
            </>
          );
          const cell = `flex min-h-14 flex-col items-center justify-start gap-1 rounded-lg py-1.5 sm:min-h-16 ${isToday ? "ring-2 ring-accent-ink ring-inset" : ""}`;
          return (
            <li key={s.date}>
              {s.date > today ? (
                <span className={`${cell} opacity-40`} aria-label={`${fmtDateLong(s.date)}, upcoming`}>
                  {body}
                </span>
              ) : (
                <Link href={`/?date=${s.date}`} aria-label={label} aria-current={isToday ? "date" : undefined} className={`${cell} hover:bg-surface-2`}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2" aria-label="Legend">
        {LEGEND.map((st) => (
          <li key={st} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2.5 rounded-full ${MARK[st]!.dot}`} />
            {MARK[st]!.word}
          </li>
        ))}
      </ul>
    </div>
  );
}
