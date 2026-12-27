/**
 * The founder note on the home page. It is hidden until this is filled in:
 * the page never shows invented people, quotes or numbers.
 *
 * Fill it with your real name, a photo in /public (optional), why you built
 * the app in your own words, and numbers from your own log (for example days
 * logged, average protein, weight change). Keep every figure checkable.
 */
export type FounderNote = {
  name: string;
  /** Path under /public, e.g. "/founder.jpg". Optional. */
  photo?: string;
  /** 2–4 short sentences, first person. */
  note: string;
  /** Up to three real figures from your own log, e.g. { value: "212", label: "days logged" }. */
  numbers: { value: string; label: string }[];
};

export const FOUNDER: FounderNote | null = null;
