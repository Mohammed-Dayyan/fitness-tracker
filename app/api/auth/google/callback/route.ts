import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { decodeFlow, exchangeCode, findOrCreateGoogleOwner, FLOW_COOKIE, GoogleSignInError, googleEnabled } from "@/lib/server/auth/google";
import { issueSession, setAuthCookies } from "@/lib/server/auth/session";
import { appOrigin, jsonError } from "@/lib/server/http";
import { errorFields, requestLogger } from "@/lib/server/log";
import { safeNextPath } from "@/lib/shared/redirect";

const sameText = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Google sends the person back here with ?code&state (or ?error). The state
 * must match the one in our flow cookie (login CSRF); the ID token is then
 * verified and the person is signed in. Every failure goes back to /login.
 */
export async function GET(req: NextRequest) {
  const log = requestLogger(req);
  if (!googleEnabled()) return jsonError(404, "Google sign-in is not available.");
  const origin = appOrigin(req);
  if (!origin) return jsonError(400, "Unknown host.");

  const flow = decodeFlow(req.cookies.get(FLOW_COOKIE)?.value);
  const fail = (error: string) => {
    const res = NextResponse.redirect(new URL(`/login?error=${error}`, origin), 303);
    res.cookies.set(FLOW_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    res.headers.set("Cache-Control", "no-store");
    return res;
  };

  const params = req.nextUrl.searchParams;
  if (params.get("error")) {
    log.info("auth.google.cancelled", { error: params.get("error")?.slice(0, 64) });
    return fail("google_cancelled");
  }
  const code = params.get("code");
  const state = params.get("state");
  if (!flow || !code || !state || code.length > 2048 || !sameText(state, flow.state)) {
    log.warn("auth.google.rejected", { reason: !flow ? "no_flow" : "state_mismatch" });
    return fail("google");
  }

  try {
    const identity = await exchangeCode(code, flow, origin);
    const { ownerId, outcome } = await findOrCreateGoogleOwner(identity);
    const tokens = await issueSession(ownerId, req.headers.get("user-agent"));
    log.info("auth.google.ok", { ownerId, outcome, email: identity.email });
    const res = NextResponse.redirect(new URL(safeNextPath(flow.next), origin), 303);
    res.cookies.set(FLOW_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    res.headers.set("Cache-Control", "no-store");
    setAuthCookies(res, tokens);
    return res;
  } catch (e) {
    if (e instanceof GoogleSignInError) {
      log.warn("auth.google.rejected", { reason: e.reason });
      return fail(e.reason === "email_unverified" ? "google_unverified" : "google");
    }
    log.error("auth.google.failed", errorFields(e, { stack: true }));
    return fail("google");
  }
}
