import { daysBetweenInclusive } from "@/lib/shared/dates";
import { fmtNumber } from "@/lib/shared/format";

/**
 * The answer at the top of Progress: one sentence on pace (weight against the
 * goal), one line on how the food went, and at most three figures. Pure, so
 * it is tested without a database.
 */

type Day = { date: string; weight_kg: number | null; weight_avg7: number | null };
type Adherence = {
  days_logged: number;
  calorie: { on_target: number; evaluated: number };
  protein: { hit: number; evaluated: number };
  avg_protein_g: { value: number | null; days: number };
};

export type ProgressFigure = { label: string; value: string; sub: string };
export type ProgressSummary = { sentence: string; detail: string | null; figures: ProgressFigure[] };

/** Within this distance the goal counts as reached. */
const AT_GOAL_KG = 0.5;
/** Slower than this (kg/week) is "holding steady". */
const STEADY_KG_PER_WEEK = 0.05;

const kg = (v: number) => `${fmtNumber(v, 1)} kg`;

/** Weekly rate of the 7-day average, from its first to its last value in the range. Null if they're under 6 days apart. */
export function weeklyRate(days: Day[]): number | null {
  const avgs = days.filter((d) => d.weight_avg7 != null);
  if (avgs.length < 2 || days.filter((d) => d.weight_kg != null).length < 2) return null;
  const first = avgs[0];
  const last = avgs.at(-1)!;
  const span = daysBetweenInclusive(first.date, last.date) - 1;
  if (span < 6) return null;
  return ((last.weight_avg7! - first.weight_avg7!) / span) * 7;
}

export function progressSummary(input: { days: Day[]; adherence: Adherence; goalWeightKg: number | null; proteinTarget: number | null }): ProgressSummary {
  const { days, adherence: a, goalWeightKg: goal, proteinTarget } = input;
  const rate = weeklyRate(days);
  const latestAvg = [...days].reverse().find((d) => d.weight_avg7 != null)?.weight_avg7 ?? null;
  const weighIns = days.filter((d) => d.weight_kg != null).length;

  let sentence: string;
  if (rate == null || latestAvg == null) {
    sentence =
      weighIns === 0
        ? "No weigh-ins in this range yet. Weigh in a few times a week to see your pace."
        : "Not enough weigh-ins yet to show a pace. Two or more, a week apart, are needed.";
  } else {
    const moving = Math.abs(rate) < STEADY_KG_PER_WEEK ? "steady" : rate < 0 ? "down" : "up";
    // Rounded to the nearest 0.05 kg: "about 0.25 kg a week" without false precision.
    const shown = Math.round(Math.abs(rate) * 20) / 20;
    const pace = moving === "steady" ? "holding steady" : `${moving === "down" ? "losing" : "gaining"} about ${fmtNumber(shown, 2)} kg a week`;
    if (goal == null) {
      sentence = `You're ${pace}. Set a goal weight to see how far there is to go.`;
    } else {
      const gap = latestAvg - goal; // positive: above the goal
      if (Math.abs(gap) <= AT_GOAL_KG) sentence = `You're at your goal of ${kg(goal)}, ${pace}.`;
      else {
        const towards = (gap > 0 && moving === "down") || (gap < 0 && moving === "up");
        if (towards) {
          const weeks = Math.ceil(Math.abs(gap) / Math.abs(rate));
          sentence = `You're ${pace}, ${kg(Math.abs(gap))} from your goal of ${kg(goal)}: about ${weeks} ${weeks === 1 ? "week" : "weeks"} at this pace.`;
        } else if (moving === "steady") {
          sentence = `You're holding steady, ${kg(Math.abs(gap))} ${gap > 0 ? "above" : "below"} your goal of ${kg(goal)}.`;
        } else {
          sentence = `You're ${pace}, away from your goal of ${kg(goal)} (${kg(Math.abs(gap))} ${gap > 0 ? "above" : "below"} it now).`;
        }
      }
    }
  }

  const detail =
    a.calorie.evaluated > 0
      ? `Calories were on target on ${a.calorie.on_target} of ${a.calorie.evaluated} ${a.calorie.evaluated === 1 ? "day" : "days"} with a complete log.`
      : a.days_logged > 0
        ? `Food logged on ${a.days_logged} ${a.days_logged === 1 ? "day" : "days"}. Set a calorie target to see how they went.`
        : null;

  const figures: ProgressFigure[] = [
    {
      label: "Weight trend",
      value: rate == null ? "–" : `${rate > 0 ? "+" : rate < 0 ? "−" : ""}${fmtNumber(Math.abs(rate), 2)} kg/wk`,
      sub: latestAvg == null ? `${weighIns} weigh-${weighIns === 1 ? "in" : "ins"}` : `7-day average now ${kg(latestAvg)}`,
    },
    {
      label: "Calories on target",
      value: a.calorie.evaluated ? `${a.calorie.on_target} of ${a.calorie.evaluated}` : "–",
      sub: a.calorie.evaluated ? "days, within ±10%" : "no days with a target and a complete log",
    },
    {
      label: "Average protein",
      value: a.avg_protein_g.value == null ? "–" : `${fmtNumber(a.avg_protein_g.value)} g`,
      sub:
        a.avg_protein_g.value == null
          ? "no days with complete protein"
          : proteinTarget != null
            ? `target ${fmtNumber(proteinTarget)} g · hit on ${a.protein.hit} of ${a.protein.evaluated} days`
            : `over ${a.avg_protein_g.days} ${a.avg_protein_g.days === 1 ? "day" : "days"}`,
    },
  ];
  return { sentence, detail, figures };
}
