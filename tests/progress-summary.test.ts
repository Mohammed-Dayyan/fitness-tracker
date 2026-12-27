import { describe, expect, it } from "vitest";
import { progressSummary, weeklyRate } from "@/lib/shared/progress-summary";
import { addDays } from "@/lib/shared/dates";

const START = "2026-11-01";
/** `n` days where the 7-day average moves linearly from `from` to `to`, with a weigh-in every day. */
function days(n: number, from: number, to: number) {
  return Array.from({ length: n }, (_, i) => {
    const w = from + ((to - from) * i) / (n - 1);
    return { date: addDays(START, i), weight_kg: w, weight_avg7: w };
  });
}
const adherence = (o: Partial<Parameters<typeof progressSummary>[0]["adherence"]> = {}) => ({
  days_logged: 20,
  calorie: { on_target: 12, evaluated: 18 },
  protein: { hit: 10, evaluated: 18 },
  avg_protein_g: { value: 121.4, days: 18 },
  ...o,
});

describe("Progress summary", () => {
  it("weekly rate comes from the 7-day average across the range", () => {
    expect(weeklyRate(days(29, 80, 78))).toBeCloseTo(-0.5, 5);
    // Under 6 days apart: too short to call a pace.
    expect(weeklyRate(days(5, 80, 79))).toBeNull();
    // A single weigh-in can't show a trend.
    expect(weeklyRate([{ date: START, weight_kg: 80, weight_avg7: 80 }])).toBeNull();
  });

  it("says the pace, the distance to the goal and the weeks left when moving towards it", () => {
    const s = progressSummary({ days: days(29, 80, 78), adherence: adherence(), goalWeightKg: 74, proteinTarget: 140 });
    expect(s.sentence).toBe("You're losing about 0.5 kg a week, 4 kg from your goal of 74 kg: about 8 weeks at this pace.");
    expect(s.detail).toBe("Calories were on target on 12 of 18 days with a complete log.");
    expect(s.figures.map((f) => [f.label, f.value])).toEqual([
      ["Weight trend", "−0.5 kg/wk"],
      ["Calories on target", "12 of 18"],
      ["Average protein", "121 g"],
    ]);
    expect(s.figures[2].sub).toBe("target 140 g · hit on 10 of 18 days");
  });

  it("is plain about moving away from the goal, holding steady, or being there", () => {
    expect(progressSummary({ days: days(29, 78, 79), adherence: adherence(), goalWeightKg: 74, proteinTarget: null }).sentence).toBe(
      "You're gaining about 0.25 kg a week, away from your goal of 74 kg (5 kg above it now).",
    );
    expect(progressSummary({ days: days(29, 78, 78.1), adherence: adherence(), goalWeightKg: 74, proteinTarget: null }).sentence).toBe(
      "You're holding steady, 4.1 kg above your goal of 74 kg.",
    );
    expect(progressSummary({ days: days(29, 74.6, 74.2), adherence: adherence(), goalWeightKg: 74, proteinTarget: null }).sentence).toBe(
      "You're at your goal of 74 kg, losing about 0.1 kg a week.",
    );
    expect(progressSummary({ days: days(29, 80, 78), adherence: adherence(), goalWeightKg: null, proteinTarget: null }).sentence).toBe(
      "You're losing about 0.5 kg a week. Set a goal weight to see how far there is to go.",
    );
  });

  it("asks for data instead of guessing when there isn't enough", () => {
    const none = progressSummary({ days: [], adherence: adherence({ days_logged: 0, calorie: { on_target: 0, evaluated: 0 }, avg_protein_g: { value: null, days: 0 } }), goalWeightKg: 74, proteinTarget: 140 });
    expect(none.sentence).toBe("No weigh-ins in this range yet. Weigh in a few times a week to see your pace.");
    expect(none.detail).toBeNull();
    expect(none.figures.map((f) => f.value)).toEqual(["–", "–", "–"]);
    const one = progressSummary({ days: [{ date: START, weight_kg: 80, weight_avg7: 80 }], adherence: adherence({ calorie: { on_target: 0, evaluated: 0 } }), goalWeightKg: null, proteinTarget: null });
    expect(one.sentence).toMatch(/^Not enough weigh-ins yet/);
    expect(one.detail).toBe("Food logged on 20 days. Set a calorie target to see how they went.");
  });
});
