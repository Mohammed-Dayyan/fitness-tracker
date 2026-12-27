/**
 * "Continue with Google": a plain link (full-page navigation) to the start of
 * the Google flow. Shown only when Google sign-in is configured. The mark is
 * Google's standard "G", as its sign-in branding guidelines ask.
 */
export function GoogleButton({ next }: { next: string | null }) {
  const href = `/api/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  return (
    <a
      href={href}
      className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-line bg-surface text-[15px] font-semibold text-ink hover:bg-surface-2"
    >
      <svg aria-hidden viewBox="0 0 48 48" className="size-5">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      Continue with Google
    </a>
  );
}

const GOOGLE_ERRORS: Record<string, string> = {
  google: "Google sign-in didn't work. Try again, or continue with email.",
  google_cancelled: "Google sign-in was cancelled.",
  google_unverified: "That Google account's email isn't verified. Continue with email instead.",
  google_limited: "Too many sign-in attempts. Try again in a few minutes.",
};

/** The message for ?error= after a failed Google sign-in, or null. */
export const googleErrorMessage = (code: unknown) => (typeof code === "string" ? (GOOGLE_ERRORS[code] ?? null) : null);
