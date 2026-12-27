import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { redirectIfSignedIn } from "@/lib/server/auth/current-owner";
import { RegisterForm } from "./register-form";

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
      <RegisterForm />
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
