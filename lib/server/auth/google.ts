import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { prisma } from "@/lib/server/db";
import { normalizeEmail } from "@/lib/server/owner";

/**
 * "Sign in with Google": OpenID Connect authorization-code flow with PKCE,
 * state and nonce. Credentials come only from the environment
 * (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET); without them the feature is off.
 *
 * The redirect URI registered in Google Cloud must be
 * <origin>/api/auth/google/callback (APP_ORIGIN in production).
 */

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

/** The short-lived cookie that carries state, nonce, PKCE verifier and destination across the redirect. */
export const FLOW_COOKIE = "ft_google_flow";
export const FLOW_TTL_SECONDS = 10 * 60;

export function googleConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
export const googleEnabled = () => googleConfig() !== null;

export const redirectUri = (origin: string) => `${origin}/api/auth/google/callback`;

const b64url = (buf: Buffer) => buf.toString("base64url");

export type Flow = { state: string; nonce: string; verifier: string; next: string };

/** A fresh flow (random state, nonce and PKCE verifier) and the Google URL to send the person to. */
export function startFlow(origin: string, next: string): { flow: Flow; url: string } {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google sign-in is not configured.");
  const flow: Flow = { state: b64url(randomBytes(32)), nonce: b64url(randomBytes(32)), verifier: b64url(randomBytes(48)), next };
  const challenge = b64url(createHash("sha256").update(flow.verifier).digest());
  const url = new URL(GOOGLE_AUTH_URL);
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { flow, url: url.toString() };
}

export function encodeFlow(flow: Flow): string {
  return b64url(Buffer.from(JSON.stringify(flow)));
}

export function decodeFlow(raw: string | undefined): Flow | null {
  if (!raw || raw.length > 2048) return null;
  try {
    const v = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<Flow>;
    return typeof v.state === "string" && typeof v.nonce === "string" && typeof v.verifier === "string" && typeof v.next === "string" ? (v as Flow) : null;
  } catch {
    return null;
  }
}

let remoteKeys: JWTVerifyGetKey | null = null;
const googleKeys = () => (remoteKeys ??= createRemoteJWKSet(new URL(GOOGLE_JWKS_URL)));

export type GoogleIdentity = { sub: string; email: string; name: string | null };

export class GoogleSignInError extends Error {
  constructor(readonly reason: "token_exchange" | "bad_token" | "nonce" | "email_unverified") {
    super(reason);
  }
}

/**
 * Exchanges the authorization code (with the PKCE verifier) for tokens and
 * verifies the ID token: Google's signature, issuer, audience, expiry and our
 * nonce. Only a Google-verified email is accepted.
 */
export async function exchangeCode(code: string, flow: Flow, origin: string, keys: JWTVerifyGetKey = googleKeys()): Promise<GoogleIdentity> {
  const cfg = googleConfig();
  if (!cfg) throw new Error("Google sign-in is not configured.");
  let idToken: unknown;
  try {
    const res = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        redirect_uri: redirectUri(origin),
        grant_type: "authorization_code",
        code_verifier: flow.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!res.ok) throw new GoogleSignInError("token_exchange");
    idToken = ((await res.json()) as { id_token?: unknown }).id_token;
  } catch (e) {
    if (e instanceof GoogleSignInError) throw e;
    throw new GoogleSignInError("token_exchange");
  }
  if (typeof idToken !== "string") throw new GoogleSignInError("token_exchange");

  let payload: Record<string, unknown>;
  try {
    ({ payload } = await jwtVerify(idToken, keys, { issuer: ISSUERS, audience: cfg.clientId, algorithms: ["RS256"] }));
  } catch {
    throw new GoogleSignInError("bad_token");
  }
  if (payload.nonce !== flow.nonce) throw new GoogleSignInError("nonce");
  if (payload.email_verified !== true || typeof payload.email !== "string" || typeof payload.sub !== "string") {
    throw new GoogleSignInError("email_unverified");
  }
  return { sub: payload.sub, email: normalizeEmail(payload.email), name: typeof payload.name === "string" ? payload.name.slice(0, 100) : null };
}

/**
 * The account for a Google identity: the one already linked to this Google
 * account; else the account with the same (Google-verified) email, which gets
 * linked; else a new account with no password. Signing in this way confirms
 * the email.
 */
export async function findOrCreateGoogleOwner(id: GoogleIdentity): Promise<{ ownerId: string; outcome: "linked_existing" | "returning" | "created" }> {
  const bySub = await prisma.owner.findUnique({ where: { googleSub: id.sub }, select: { id: true, emailVerifiedAt: true } });
  if (bySub) {
    if (!bySub.emailVerifiedAt) await prisma.owner.update({ where: { id: bySub.id }, data: { emailVerifiedAt: new Date() } });
    return { ownerId: bySub.id, outcome: "returning" };
  }
  const byEmail = await prisma.owner.findUnique({ where: { email: id.email }, select: { id: true, emailVerifiedAt: true } });
  if (byEmail) {
    // An unconfirmed account was never proven to belong to this inbox: whoever
    // created it may have set a password. Google has now proven ownership, so
    // that password is dropped rather than inherited.
    const unconfirmed = !byEmail.emailVerifiedAt;
    await prisma.owner.update({
      where: { id: byEmail.id },
      data: { googleSub: id.sub, emailVerifiedAt: byEmail.emailVerifiedAt ?? new Date(), ...(unconfirmed ? { passwordHash: null, passwordChangedAt: new Date() } : {}) },
    });
    return { ownerId: byEmail.id, outcome: "linked_existing" };
  }
  try {
    const created = await prisma.owner.create({
      data: { email: id.email, passwordHash: null, emailVerifiedAt: new Date(), googleSub: id.sub, profile: { create: { name: id.name } } },
      select: { id: true },
    });
    return { ownerId: created.id, outcome: "created" };
  } catch (e) {
    // A parallel sign-in created it first: use that one.
    if (typeof e === "object" && e && "code" in e && e.code === "P2002") {
      const again = await prisma.owner.findFirst({ where: { OR: [{ googleSub: id.sub }, { email: id.email }] }, select: { id: true } });
      if (again) return { ownerId: again.id, outcome: "returning" };
    }
    throw e;
  }
}
