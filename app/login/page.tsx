import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { EmailSignIn } from "@/components/email-sign-in";
import { redirectIfSignedIn } from "@/lib/server/auth/current-owner";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell alternative={{ prompt: "New here?", label: "Create an account", href: "/register" }}>
      <Suspense>
        <SignedInRedirect searchParams={searchParams} />
      </Suspense>
      <Suspense>
        <ChooseForm searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

/** Email code by default; the password form for accounts that have one (?with=password). */
async function ChooseForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  if (sp.with !== "password") {
    return <EmailSignIn title="Welcome back" subtitle="Sign in to see where today stands." />;
  }
  const next = typeof sp.next === "string" ? sp.next : null;
  return (
    <div className="space-y-6">
      <LoginForm />
      <p className="text-center text-[13px]">
        <Link
          href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
          className="font-medium text-ink-2 underline decoration-line decoration-2 underline-offset-4 hover:text-ink hover:decoration-accent"
        >
          Sign in with an emailed code instead
        </Link>
      </p>
    </div>
  );
}

/** Renders nothing; redirects when a valid sign-in already exists. */
async function SignedInRedirect({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const next = (await searchParams).next;
  await redirectIfSignedIn(typeof next === "string" ? next : null);
  return null;
}
