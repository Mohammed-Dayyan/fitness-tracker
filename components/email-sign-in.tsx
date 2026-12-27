"use client";

import { Mail } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { AuthHeading, FormError, SubmitButton, TextField } from "@/components/auth-ui";
import { OtpStep } from "@/components/otp-step";
import { formatClock } from "@/lib/shared/clock";

type Sent = { email: string; message: string; retryAfter?: number; expiresIn?: number };

/**
 * The way in without a password: type an email, get a 6-digit code, enter it.
 * Works for new and existing accounts alike (the server decides which), so
 * sign-in and sign-up are the same two steps. `above` holds other ways in
 * (Google), shown first with an "or" between.
 */
export function EmailSignIn({ title, subtitle, above }: { title: string; subtitle: ReactNode; above?: ReactNode }) {
  const params = useSearchParams();
  const next = params.get("next");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<Sent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [waitUntil, setWaitUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [waitUntil]);
  const waitFor = Math.max(0, Math.ceil((waitUntil - now) / 1000));

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/email-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string; retryAfter?: number; expiresIn?: number; codeAlreadySent?: boolean };
      if (res.ok) {
        setSent({ email: email.trim().toLowerCase(), message: body.codeAlreadySent ? (body.message ?? "") : "", retryAfter: body.retryAfter, expiresIn: body.expiresIn });
      } else if (res.status === 429 && body.retryAfter) {
        setNow(Date.now());
        setWaitUntil(Date.now() + body.retryAfter * 1000);
        setError(body.error ?? "Too many requests.");
      } else {
        setError(body.error ?? "Couldn't send a code. Try again.");
      }
    } catch {
      setError("Network error. Check your connection and try again.");
    }
    setPending(false);
  }

  if (sent) {
    return (
      <OtpStep
        email={sent.email}
        initial={sent}
        next={next}
        intro={sent.message || null}
        onStartOver={() => setSent(null)}
        startOverLabel="Wrong email? Change it"
        resendUrl="/api/auth/email-code"
        codeLabel="6-digit code"
      />
    );
  }

  const passwordHref = `/login?with=password${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  return (
    <div className="space-y-6">
      <AuthHeading title={title} subtitle={subtitle} />
      {above && (
        <>
          {above}
          <p className="flex items-center gap-3 text-xs text-muted" aria-hidden>
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </p>
        </>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        <TextField
          id="email"
          name="email"
          label="Email"
          icon={Mail}
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          autoFocus={!above}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        {error && (
          <FormError>
            {error}
            {waitFor > 0 && (
              <>
                {" "}
                Try again in <span className="tabular font-medium">{formatClock(waitFor)}</span>.
              </>
            )}
          </FormError>
        )}
        <SubmitButton pending={pending} pendingLabel="Sending a code…" disabled={waitFor > 0}>
          Continue with email
        </SubmitButton>
        <p className="text-center text-[13px] text-muted">We&apos;ll email you a 6-digit code. No password needed.</p>
      </form>
      <p className="text-center text-[13px]">
        <Link href={passwordHref} className="font-medium text-ink-2 underline decoration-line decoration-2 underline-offset-4 hover:text-ink hover:decoration-accent">
          Sign in with a password instead
        </Link>
      </p>
    </div>
  );
}
