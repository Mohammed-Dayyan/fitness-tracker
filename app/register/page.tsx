import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { AuthShell } from "@/components/auth-shell";
import { redirectIfSignedIn } from "@/lib/server/auth/current-owner";
import { EmailSignIn } from "@/components/email-sign-in";
import { GoogleButton } from "@/components/google-button";
import { googleEnabled } from "@/lib/server/auth/google";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage({ searchParams }: PageProps<"/register">) {
  return (
    <AuthShell alternative={{ prompt: "Already have an account?", label: "Sign in", href: "/login" }}>
      <Suspense>
        <SignedInRedirect />
      </Suspense>
      <Suspense>
        <FromDemoNote searchParams={searchParams} />
      </Suspense>
      <Suspense>
        <RegisterChoices />
      </Suspense>
    </AuthShell>
  );
}

/** Renders nothing; redirects when a valid sign-in already exists. */
async function SignedInRedirect() {
  await redirectIfSignedIn(null);
  return null;
}

/** Coming from the home-page demo: say the meal is kept. */
async function FromDemoNote({ searchParams }: { searchParams: PageProps<"/register">["searchParams"] }) {
  if ((await searchParams).from !== "demo") return null;
  return (
    <p role="status" className="mb-6 rounded-xl bg-surface-2 px-4 py-3 text-sm text-ink">
      Your meal is ready. Create your account and it&apos;ll be waiting on your Today page to check and save.
    </p>
  );
}

/** Google first when it is configured, then the emailed code. Read per request (the setting lives in the environment). */
async function RegisterChoices() {
  await connection();
  return (
    <EmailSignIn
      title="Create your account"
      subtitle="Track food, workouts and weight against your own targets."
      above={googleEnabled() ? <GoogleButton next={null} /> : undefined}
    />
  );
}
