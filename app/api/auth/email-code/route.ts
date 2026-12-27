import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sendConfirmationCode } from "@/lib/server/auth/confirmation";
import { beginAttempt, CODE_COOLDOWN_MS, codeSendBuckets } from "@/lib/server/auth/rate-limit";
import { hasLiveOtp, OTP_TTL_MS } from "@/lib/server/auth/otp";
import { prisma } from "@/lib/server/db";
import { clientIpKey, inBackground, isSameOriginRequest, jsonError, readJsonBody, requireJsonContentType } from "@/lib/server/http";
import { type Logger, requestLogger } from "@/lib/server/log";
import { findOwnerByEmail, normalizeEmail } from "@/lib/server/owner";

const emailSchema = z.email().max(254);

/**
 * After the response: find or create the account and email it a code. A new
 * address gets an account with no password (removed after a day if the code is
 * never entered); an existing one gets a sign-in code. The reply and its
 * timing never depend on which it was.
 */
async function sendCodeInBackground(email: string, log: Logger, codeJustSent: boolean): Promise<void> {
  let owner = await findOwnerByEmail(email);
  let created = false;
  if (!owner) {
    try {
      owner = await prisma.owner.create({ data: { email, passwordHash: null, profile: { create: {} } } });
      created = true;
    } catch (e) {
      // Lost a race with a parallel request for the same address; that one sends the code.
      if (typeof e === "object" && e && "code" in e && e.code === "P2002") {
        log.info("auth.email_code.outcome", { outcome: "race_lost", email });
        return;
      }
      throw e;
    }
  }
  const purpose = owner.emailVerifiedAt ? "sign_in" : "sign_up";
  log.info("auth.email_code.outcome", { outcome: created ? "created" : purpose, ownerId: owner.id, email });
  // A code went out within the last minute and is still valid: keep it (the person is about to type it).
  if (codeJustSent && (await hasLiveOtp(owner.id))) {
    log.info("auth.email_code.reused", { ownerId: owner.id, email });
    return;
  }
  await sendConfirmationCode(log, { id: owner.id, email }, purpose);
}

/**
 * Body: { "email": "..." }. The single way in without a password: emails a
 * 6-digit code that both creates an account (new address) and signs in
 * (existing address). The code is checked by /api/auth/verify-email.
 */
export async function POST(req: NextRequest) {
  const log = requestLogger(req);
  if (!isSameOriginRequest(req)) {
    log.warn("auth.email_code.rejected", { reason: "cross_origin", origin: req.headers.get("origin") });
    return jsonError(403, "Cross-origin request rejected.");
  }
  if (!requireJsonContentType(req)) return jsonError(415, "Expected application/json.");

  const body = await readJsonBody(req, 1024);
  if (!body.ok) return jsonError(body.status, body.error);
  const rawEmail = (body.value as { email?: unknown } | null)?.email;
  if (typeof rawEmail !== "string") return jsonError(400, "Enter your email address.");
  const email = normalizeEmail(rawEmail);
  if (!emailSchema.safeParse(email).success) {
    log.debug("auth.email_code.rejected", { reason: "invalid_email" });
    return jsonError(400, "Enter a valid email address.");
  }

  // Keyed on the address, not on whether it exists, so a refusal reveals nothing.
  const buckets = codeSendBuckets(clientIpKey(req), email);
  const gate = await beginAttempt(buckets);
  let codeJustSent = false;
  if (gate.limited) {
    // Only the 60-second gap fired: a code went out moments ago. Show the code screen for it.
    // The request still counts against the per-client cap, so this cannot be used to hammer.
    if (gate.limitedBy.length === 1 && gate.limitedBy[0] === "code-gap") {
      const clientGate = await beginAttempt([buckets[0]]);
      if (clientGate.limited) {
        log.warn("auth.email_code.rate_limited", { email, retryAfter: clientGate.retryAfter, limitedBy: clientGate.limitedBy });
        return jsonError(429, "Too many requests from this device. Try again later.", { retryAfter: clientGate.retryAfter });
      }
      codeJustSent = true;
    } else {
      log.warn("auth.email_code.rate_limited", { email, retryAfter: gate.retryAfter, limitedBy: gate.limitedBy });
      return jsonError(429, "You have asked for too many codes for this address. Try again later.", { retryAfter: gate.retryAfter });
    }
  }

  log.info("auth.email_code.accepted", { email, codeJustSent });
  inBackground(() => sendCodeInBackground(email, log, codeJustSent), log);

  const sinceSent = codeJustSent ? CODE_COOLDOWN_MS / 1000 - gate.retryAfter : 0;
  return NextResponse.json(
    {
      ok: true,
      message: codeJustSent ? "A code was sent a moment ago. Enter it below, or wait to request a new one." : `We sent a 6-digit code to ${email}.`,
      retryAfter: codeJustSent ? gate.retryAfter : CODE_COOLDOWN_MS / 1000,
      expiresIn: OTP_TTL_MS / 1000 - sinceSent,
      codeAlreadySent: codeJustSent,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
