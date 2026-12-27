import { describe, expect, it } from "vitest";
import { POST as emailCode } from "@/app/api/auth/email-code/route";
import { POST as verifyEmail } from "@/app/api/auth/verify-email/route";
import { POST as login } from "@/app/api/auth/login/route";
import { prisma } from "@/lib/server/db";
import { renderOtpEmail } from "@/lib/server/auth/email-templates";
import { flushBackground } from "./helpers/setup";
import { lastCode, sentMail } from "./helpers/mail";
import { cookieFrom, createOwner, EMAIL, loginBody, request } from "./helpers/factory";

const NEW = "new.person@example.test";

async function ask(email: string, headers: Record<string, string> = {}) {
  const res = await emailCode(request("/api/auth/email-code", { body: { email }, headers }));
  await flushBackground();
  return res;
}

describe("passwordless: continue with email", () => {
  it("a new address gets an account with no password and a sign-up code; the code signs in and confirms it", async () => {
    const res = await ask("  New.Person@Example.test ");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, message: `We sent a 6-digit code to ${NEW}.`, retryAfter: 60, expiresIn: 600 });
    const owner = await prisma.owner.findUniqueOrThrow({ where: { email: NEW } });
    expect(owner).toMatchObject({ passwordHash: null, emailVerifiedAt: null });
    expect(sentMail.at(-1)).toMatchObject({ kind: "otp", to: NEW, purpose: "sign_up" });

    const ok = await verifyEmail(request("/api/auth/verify-email", { body: { email: NEW, code: lastCode(NEW) } }));
    expect(ok.status).toBe(200);
    expect(cookieFrom(ok)).toContain("ft_access=");
    expect((await prisma.owner.findUniqueOrThrow({ where: { email: NEW } })).emailVerifiedAt).toBeInstanceOf(Date);
  });

  it("an existing account gets a sign-in code, and the code signs in without its password", async () => {
    const ownerId = await createOwner();
    const before = await prisma.owner.findUniqueOrThrow({ where: { id: ownerId } });
    await ask(EMAIL);
    expect(sentMail.at(-1)).toMatchObject({ kind: "otp", to: EMAIL, purpose: "sign_in" });
    const ok = await verifyEmail(request("/api/auth/verify-email", { body: { email: EMAIL, code: lastCode(EMAIL) } }));
    expect(ok.status).toBe(200);
    const after = await prisma.owner.findUniqueOrThrow({ where: { id: ownerId } });
    // Nothing about the account changes: same password, same confirmation date.
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.emailVerifiedAt).toEqual(before.emailVerifiedAt);
    // The password still works too.
    expect((await login(request("/api/auth/login", { body: loginBody() }))).status).toBe(200);
  });

  it("answers new and existing addresses identically, so it can't be used to find accounts", async () => {
    await createOwner();
    const a = await (await ask(EMAIL)).json();
    const b = await (await ask(NEW, { "x-forwarded-for": "203.0.113.7" })).json();
    expect(Object.keys(a)).toEqual(Object.keys(b));
    expect({ ...a, message: "" }).toEqual({ ...b, message: "" });
  });

  it("a code is single use, and wrong codes give one generic answer", async () => {
    await ask(NEW);
    const code = lastCode(NEW);
    const wrong = code === "000000" ? "111111" : "000000";
    const bad = await verifyEmail(request("/api/auth/verify-email", { body: { email: NEW, code: wrong } }));
    expect(bad.status).toBe(400);
    expect((await verifyEmail(request("/api/auth/verify-email", { body: { email: NEW, code } }))).status).toBe(200);
    expect((await verifyEmail(request("/api/auth/verify-email", { body: { email: NEW, code } }))).status).toBe(400);
  });

  it("rejects other sites and bad addresses, and limits how many codes an address can get", async () => {
    expect((await emailCode(request("/api/auth/email-code", { body: { email: NEW }, origin: "https://evil.example" }))).status).toBe(403);
    expect((await ask("not-an-email")).status).toBe(400);
    expect(await prisma.owner.count()).toBe(0);

    expect((await ask(NEW)).status).toBe(200);
    // Within the minute: not an error, the earlier code stays valid and nothing new is sent.
    const again = await ask(NEW);
    expect(again.status).toBe(200);
    expect((await again.json()).codeAlreadySent).toBe(true);
    expect(sentMail.filter((m) => m.to === NEW)).toHaveLength(1);
  });

  it("sign-in emails say sign in, sign-up emails say confirm", () => {
    expect(renderOtpEmail({ code: "123456", ttlMinutes: 10, purpose: "sign_in" }).subject).toBe("123456 is your Fitness Tracker sign-in code");
    expect(renderOtpEmail({ code: "123456", ttlMinutes: 10 }).subject).toBe("123456 is your Fitness Tracker confirmation code");
    expect(renderOtpEmail({ code: "123456", ttlMinutes: 10, purpose: "sign_in" }).text).toContain("Didn't try to sign in?");
  });
});
