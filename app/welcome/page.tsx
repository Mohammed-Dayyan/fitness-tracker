import type { Metadata } from "next";
import Link from "next/link";
import { Minus, Plus } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { SampleDay } from "@/components/auth-shell";
import { StickyTry, ToBox, TryText } from "@/components/home/home-client";
import { MealLogger } from "@/components/log/meal-logger";
import { Toaster } from "@/components/toaster";
import { FOUNDER } from "@/content/founder";
import { DISHES } from "@/lib/server/food/dishes";

export const metadata: Metadata = {
  title: { absolute: "Fitness Tracker · Log your thali in one line" },
  description: "Type what you ate, the way you'd say it. See calories and protein for Indian meals in seconds, and fix anything before it's saved. Free during beta.",
};

/** Dishes shown in "It knows Indian food": the everyday ones first. */
const SHOWCASE = [
  "roti", "dal", "rice", "paneer-bhurji", "rajma", "chole", "idli", "dosa", "masala-dosa", "sambar", "poha", "upma",
  "aloo-paratha", "chicken-curry", "egg-bhurji", "curd", "chaas", "chai", "whey", "khichdi", "dal-makhani", "vada-pav",
  "chicken-biryani", "sprouts",
];

const FAQ: [string, string][] = [
  [
    "How accurate are the numbers?",
    "Each dish you name is matched to our dish table, which gives the same numbers every time. The table uses typical home recipes, so treat totals as close estimates and adjust portions in the list before saving. Anything we can't match is marked “Estimated”.",
  ],
  [
    "What about ghee and oil?",
    "Home cooking varies a lot. If you added extra ghee or oil, add it as its own item, like “1 tsp ghee”. It's counted separately so you can see it.",
  ],
  [
    "Which portions does it understand?",
    "Pieces, katori, bowl, plate, glass, cup, spoons, grams and ml, plus everyday words like “half”, “do” and “thoda”. If an amount looks wrong, change it with the + and − buttons before you save.",
  ],
  [
    "Is my data private?",
    "Your log is visible only to you. There are no ads. You can export everything as a file at any time. What you type in the box on this page isn't stored.",
  ],
  ["What does it cost?", "Nothing during the beta. No card, no trial timer."],
  ["Can I use it outside India?", "Yes. It works anywhere, and you can set your own time zone. The dish table is Indian-food first, and common foods like eggs, oats and whey are in it too."],
];

export default function WelcomePage() {
  const showcase = SHOWCASE.map((id) => DISHES.find((d) => d.id === id)).filter((d) => d != null);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-2 md:px-8">
        <p className="flex items-center gap-2 font-display text-base font-semibold tracking-tight text-ink">
          <BrandMark className="size-6" />
          Fitness Tracker
        </p>
        <nav aria-label="Account" className="flex items-center gap-4">
          <Link href="/login" className="text-sm font-medium text-ink-2 hover:text-ink">
            Sign in
          </Link>
          <ToBox className="btn-primary hidden h-9 items-center rounded-[10px] px-4 text-sm font-semibold sm:inline-flex">Start free</ToBox>
        </nav>
      </header>

      <main className="flex-1">
        {/* Hero: the product itself. */}
        <section id="try" aria-labelledby="hero-title" className="mx-auto grid max-w-6xl scroll-mt-4 gap-8 px-5 pt-8 pb-16 md:px-8 md:pt-16 lg:grid-cols-[5fr_6fr] lg:gap-14">
          <div className="min-w-0 lg:pt-6">
            <h1 id="hero-title" className="font-display text-[2.6rem] leading-[1.02] font-bold tracking-tight text-balance text-ink md:text-6xl">
              Log your thali in one line.
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-ink-2">
              Type what you ate, the way you&apos;d say it. See calories and protein in seconds. Fix anything before it&apos;s saved.
            </p>
            <p className="mt-6 hidden max-w-md text-sm text-muted lg:block">
              Try it with your last meal. What you type here isn&apos;t stored. Saving it creates your free account.
            </p>
          </div>
          <div className="card min-w-0 rounded-2xl p-5 md:p-6">
            <MealLogger mode="demo" />
            <p className="mt-4 text-xs text-muted lg:hidden">What you type here isn&apos;t stored. Saving it creates your free account.</p>
          </div>
        </section>

        {/* The safeguard: you check before anything is saved. */}
        <section aria-labelledby="check-title" className="border-t border-line">
          <div className="mx-auto max-w-6xl px-5 py-16 md:px-8">
            <h2 id="check-title" className="font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">
              Check it before it&apos;s saved.
            </h2>
            <p className="mt-3 max-w-xl text-ink-2">AI gets portions wrong sometimes. So nothing goes into your log until you&apos;ve seen the list.</p>
            <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-8">
              <li>
                <p className="text-sm font-semibold text-ink">1. Type it</p>
                <div className="mt-3 rounded-xl border border-line bg-surface p-4 text-[15px] leading-relaxed text-ink">do roti, ek katori dal, thoda chawal aur chaas</div>
              </li>
              <li>
                <p className="text-sm font-semibold text-ink">2. Check and fix</p>
                <div aria-hidden className="mt-3 rounded-xl border border-line bg-surface p-4">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-semibold text-ink">Rice</span>
                    <span className="tabular text-ink">≈ 98 kcal</span>
                  </div>
                  <p className="text-xs text-warning-ink">Estimated · check the portion</p>
                  <div className="mt-2 flex items-center gap-2">
                    <span className="flex items-center rounded-[10px] border border-line text-ink-2">
                      <span className="flex size-8 items-center justify-center">
                        <Minus className="size-3.5" />
                      </span>
                      <span className="tabular w-8 text-center text-sm text-ink">0.5</span>
                      <span className="flex size-8 items-center justify-center">
                        <Plus className="size-3.5" />
                      </span>
                    </span>
                    <span className="rounded-[10px] border border-line px-2 py-1 text-sm text-ink">katori</span>
                  </div>
                </div>
              </li>
              <li>
                <p className="text-sm font-semibold text-ink">3. Saved to your day</p>
                <div aria-hidden className="mt-3 rounded-xl border border-line bg-surface p-4">
                  <p className="text-sm font-semibold text-ink">Lunch</p>
                  {[
                    ["Roti", "2 pieces", "240"],
                    ["Dal", "1 katori", "165"],
                    ["Rice", "0.5 katori", "98"],
                    ["Buttermilk", "1 glass", "63"],
                  ].map(([n, a, k]) => (
                    <div key={n} className="flex items-baseline justify-between border-b border-line py-1.5 text-sm last:border-0">
                      <span className="text-ink">
                        {n} <span className="text-xs text-ink-2">{a}</span>
                      </span>
                      <span className="tabular text-ink-2">≈ {k} kcal</span>
                    </div>
                  ))}
                </div>
              </li>
            </ol>
          </div>
        </section>

        {/* The specific claim: it knows the food people actually eat. */}
        <section aria-labelledby="food-title" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:px-8 lg:grid-cols-[4fr_7fr]">
            <div>
              <h2 id="food-title" className="font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">
                It knows dal from dal makhani.
              </h2>
              <p className="mt-3 text-ink-2">
                Katori, roti, glass, plate, scoop. &ldquo;Half&rdquo;, &ldquo;do&rdquo;, &ldquo;thoda&rdquo;. Write it in English or Hinglish. Tap a dish to try it.
              </p>
            </div>
            <ul className="flex flex-wrap content-start gap-2">
              {showcase.map((d) => (
                <li key={d.id}>
                  <TryText text={`1 ${Object.keys(d.units)[0] === "g" ? "bowl" : Object.keys(d.units)[0]} ${d.name.toLowerCase()}`} className="rounded-full border border-line bg-surface px-3.5 py-2 text-sm text-ink hover:border-ink-2">
                    {d.name}
                  </TryText>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* There is a tracker behind the box. */}
        <section aria-labelledby="day-title" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:px-8 lg:grid-cols-2">
            <div>
              <h2 id="day-title" className="font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">
                Then see where the day stands.
              </h2>
              <dl className="mt-6 space-y-5">
                <div>
                  <dt className="font-semibold text-ink">What&apos;s left today</dt>
                  <dd className="text-ink-2">Calories and protein against your own target, in one line at the top.</dd>
                </div>
                <div>
                  <dt className="font-semibold text-ink">Workouts</dt>
                  <dd className="text-ink-2">Sets, reps and weights, with your best lifts for every exercise.</dd>
                </div>
                <div>
                  <dt className="font-semibold text-ink">Weight and steps</dt>
                  <dd className="text-ink-2">Your weight trend and daily steps against your goal, week by week.</dd>
                </div>
              </dl>
            </div>
            <div className="hero rounded-3xl p-6 md:p-8">
              <SampleDay />
            </div>
          </div>
        </section>

        {FOUNDER && (
          <section aria-labelledby="founder-title" className="border-t border-line">
            <div className="mx-auto max-w-3xl px-5 py-16 md:px-8">
              <h2 id="founder-title" className="font-display text-3xl font-semibold tracking-tight text-ink">
                Why I built this
              </h2>
              <p className="mt-4 text-lg leading-relaxed text-ink">{FOUNDER.note}</p>
              <p className="mt-3 text-sm text-ink-2">— {FOUNDER.name}</p>
              {FOUNDER.numbers.length > 0 && (
                <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
                  {FOUNDER.numbers.slice(0, 3).map((n) => (
                    <div key={n.label}>
                      <dt className="text-sm text-ink-2">{n.label}</dt>
                      <dd className="tabular font-display text-2xl font-semibold text-ink">{n.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </section>
        )}

        <section aria-labelledby="data-title" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:px-8 lg:grid-cols-2">
            <h2 id="data-title" className="font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">
              Your log is yours.
            </h2>
            <ul className="space-y-3 text-ink">
              <li>Only you can see your log.</li>
              <li>No ads.</li>
              <li>Export everything as a file whenever you want.</li>
              <li>What you type on this page isn&apos;t stored.</li>
              <li>Free during the beta. No card needed.</li>
            </ul>
          </div>
        </section>

        <section aria-labelledby="faq-title" className="border-t border-line">
          <div className="mx-auto max-w-3xl px-5 py-16 md:px-8">
            <h2 id="faq-title" className="font-display text-3xl font-semibold tracking-tight text-ink">
              Questions
            </h2>
            <div className="mt-6 divide-y divide-line border-y border-line">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink [&::-webkit-details-marker]:hidden">
                    {q}
                    <Plus aria-hidden className="size-4 shrink-0 text-ink-2 transition-transform group-open:rotate-45" />
                  </summary>
                  <p className="mt-2 text-ink-2">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="end-title" className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-5 py-16 md:px-8">
            <h2 id="end-title" className="font-display text-3xl font-semibold tracking-tight text-ink md:text-4xl">
              What did you eat last?
            </h2>
            <ToBox className="btn-primary inline-flex h-12 items-center rounded-[10px] px-6 text-base font-semibold">Try it with your last meal</ToBox>
          </div>
        </section>
      </main>

      <footer className="border-t border-line pb-24 md:pb-0">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-ink-2 md:px-8">
          <p className="flex items-center gap-2">
            <BrandMark className="size-4" />
            Fitness Tracker · beta
          </p>
          <Link href="/login" className="hover:text-ink">
            Sign in
          </Link>
        </div>
      </footer>
      <StickyTry />
      <Toaster />
    </div>
  );
}
