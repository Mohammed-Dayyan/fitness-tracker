import { NextResponse, type NextRequest } from "next/server";
import { beginAttempt } from "@/lib/server/auth/rate-limit";
import { encodeFlow, FLOW_COOKIE, FLOW_TTL_SECONDS, googleEnabled, startFlow } from "@/lib/server/auth/google";
import { appOrigin, clientIpKey, jsonError } from "@/lib/server/http";
import { requestLogger } from "@/lib/server/log";
import { safeNextPath } from "@/lib/shared/redirect";

/** Sign-in attempts with Google allowed per client in 15 minutes. */
const PER_CLIENT = 20;

/** GET ?next=/path → redirect to Google's account chooser, remembering state, nonce, PKCE verifier and destination. */
export async function GET(req: NextRequest) {
  const log = requestLogger(req);
  if (!googleEnabled()) return jsonError(404, "Google sign-in is not available.");
  const origin = appOrigin(req);
  if (!origin) return jsonError(400, "Unknown host.");

  const gate = await beginAttempt([{ key: `google-${clientIpKey(req)}`, max: PER_CLIENT }]);
  if (gate.limited) {
    log.warn("auth.google.rate_limited", { retryAfter: gate.retryAfter });
    return NextResponse.redirect(new URL("/login?error=google_limited", origin), 303);
  }

  const { flow, url } = startFlow(origin, safeNextPath(req.nextUrl.searchParams.get("next")));
  log.info("auth.google.started", {});
  const res = NextResponse.redirect(url, 303);
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set(FLOW_COOKIE, encodeFlow(flow), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    // Lax: sent on the top-level GET back from Google, never on cross-site subrequests.
    sameSite: "lax",
    path: "/api/auth/google",
    maxAge: FLOW_TTL_SECONDS,
  });
  return res;
}
