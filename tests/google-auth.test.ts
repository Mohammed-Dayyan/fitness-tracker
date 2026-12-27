import { createHash } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as start } from "@/app/api/auth/google/start/route";
import { GET as callback } from "@/app/api/auth/google/callback/route";
import { prisma } from "@/lib/server/db";
import { GOOGLE_JWKS_URL, GOOGLE_TOKEN_URL } from "@/lib/server/auth/google";
import { createBareOwner, createOwner, EMAIL, request } from "./helpers/factory";

const CLIENT_ID = "test-client.apps.googleusercontent.com";
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: Record<string, unknown>;

beforeAll(async () => {
  keys = await generateKeyPair("RS256");
  jwk = { ...(await exportJWK(keys.publicKey)), kid: "k1", alg: "RS256", use: "sig" };
});

function enable() {
  vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT_ID);
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Starts a flow; returns the flow cookie, the state and nonce Google would echo, and the redirect. */
async function begin(next = "/history") {
  const res = await start(request(`/api/auth/google/start?next=${encodeURIComponent(next)}`, { origin: null }));
  const location = new URL(res.headers.get("location")!);
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("ft_google_flow="))!;
  const value = cookie.split(";")[0];
  const flow = JSON.parse(Buffer.from(value.slice("ft_google_flow=".length), "base64url").toString());
  return { res, location, cookie, value, flow };
}

async function idToken(claims: Record<string, unknown>, opts: { aud?: string; key?: CryptoKey } = {}) {
  return new SignJWT({ email_verified: true, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer("https://accounts.google.com")
    .setAudience(opts.aud ?? CLIENT_ID)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(opts.key ?? keys.privateKey);
}

/** Stands in for Google's token endpoint and key set. Records what the token request sent. */
function fakeGoogle(token: string | (() => Promise<string>)) {
  const sent: URLSearchParams[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === GOOGLE_TOKEN_URL) {
        sent.push(new URLSearchParams(String(init?.body)));
        return Response.json({ id_token: typeof token === "string" ? token : await token(), access_token: "x" });
      }
      if (url === GOOGLE_JWKS_URL) return Response.json({ keys: [jwk] });
      throw new Error(`unexpected fetch ${url}`);
    }),
  );
  return sent;
}

async function finish(value: string, params: Record<string, string>) {
  return callback(request(`/api/auth/google/callback?${new URLSearchParams(params)}`, { cookie: value, origin: null }));
}

describe("Sign in with Google", () => {
  it("is off (404) until both credentials are set", async () => {
    expect((await start(request("/api/auth/google/start", { origin: null }))).status).toBe(404);
    vi.stubEnv("GOOGLE_CLIENT_ID", CLIENT_ID);
    expect((await start(request("/api/auth/google/start", { origin: null }))).status).toBe(404);
  });

  it("sends the person to Google with PKCE (S256), state and nonce in a short-lived, HttpOnly cookie", async () => {
    enable();
    const { res, location, cookie, flow } = await begin();
    expect(res.status).toBe(303);
    expect(location.origin + location.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const q = location.searchParams;
    expect(q.get("client_id")).toBe(CLIENT_ID);
    expect(q.get("redirect_uri")).toBe("http://localhost:3000/api/auth/google/callback");
    expect(q.get("scope")).toBe("openid email profile");
    expect(q.get("state")).toBe(flow.state);
    expect(q.get("nonce")).toBe(flow.nonce);
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("code_challenge")).toBe(createHash("sha256").update(flow.verifier).digest("base64url"));
    expect(flow.next).toBe("/history");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/auth\/google/);
    expect(cookie).toMatch(/Max-Age=600/);
    expect(cookie).toMatch(/SameSite=lax/i);
  });

  it("a new Google user gets a confirmed account with no password and is signed in at the page they wanted", async () => {
    enable();
    const { value, flow } = await begin("/history");
    const sent = fakeGoogle(await idToken({ sub: "g-1", email: "New.User@Gmail.com", name: "New User", nonce: flow.nonce }));
    const res = await finish(value, { code: "auth-code", state: flow.state });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost:3000/history");
    expect(res.headers.getSetCookie().some((c) => c.startsWith("ft_access="))).toBe(true);
    // The code was exchanged with the PKCE verifier and our redirect URI.
    expect(sent[0].get("code")).toBe("auth-code");
    expect(sent[0].get("code_verifier")).toBe(flow.verifier);
    expect(sent[0].get("redirect_uri")).toBe("http://localhost:3000/api/auth/google/callback");
    const owner = await prisma.owner.findUniqueOrThrow({ where: { email: "new.user@gmail.com" }, include: { profile: true } });
    expect(owner).toMatchObject({ googleSub: "g-1", passwordHash: null });
    expect(owner.emailVerifiedAt).toBeInstanceOf(Date);
    expect(owner.profile?.name).toBe("New User");
  });

  it("links to an existing confirmed account with the same email and keeps its password", async () => {
    enable();
    const ownerId = await createOwner();
    const before = await prisma.owner.findUniqueOrThrow({ where: { id: ownerId } });
    const { value, flow } = await begin("/");
    fakeGoogle(await idToken({ sub: "g-2", email: EMAIL, nonce: flow.nonce }));
    expect((await finish(value, { code: "c", state: flow.state })).headers.get("location")).toBe("http://localhost:3000/");
    const after = await prisma.owner.findUniqueOrThrow({ where: { id: ownerId } });
    expect(after.googleSub).toBe("g-2");
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(await prisma.owner.count()).toBe(1);
  });

  it("an unconfirmed account someone else created for that email loses its password when Google proves who owns it", async () => {
    enable();
    const squatter = await prisma.owner.create({ data: { email: "victim@gmail.com", passwordHash: "argon-hash-of-squatter", profile: { create: {} } } });
    const { value, flow } = await begin();
    fakeGoogle(await idToken({ sub: "g-3", email: "victim@gmail.com", nonce: flow.nonce }));
    await finish(value, { code: "c", state: flow.state });
    const after = await prisma.owner.findUniqueOrThrow({ where: { id: squatter.id } });
    expect(after).toMatchObject({ googleSub: "g-3", passwordHash: null });
    expect(after.emailVerifiedAt).toBeInstanceOf(Date);
  });

  it("finds a returning Google user by their Google ID even if their email changed", async () => {
    enable();
    const ownerId = await createBareOwner("old-address");
    await prisma.owner.update({ where: { id: ownerId }, data: { googleSub: "g-4" } });
    const { value, flow } = await begin();
    fakeGoogle(await idToken({ sub: "g-4", email: "new-address@example.test", nonce: flow.nonce }));
    await finish(value, { code: "c", state: flow.state });
    expect(await prisma.owner.count()).toBe(1);
    expect(await prisma.refreshToken.count({ where: { ownerId } })).toBe(1);
  });

  it("refuses a forged state, a missing flow cookie, a wrong nonce, another app's token, a forged signature and an unverified email", async () => {
    enable();
    const cases: [string, () => Promise<Response>][] = [];
    {
      const { value, flow } = await begin();
      fakeGoogle(await idToken({ sub: "x", email: "a@example.test", nonce: flow.nonce }));
      cases.push(["state", () => finish(value, { code: "c", state: "forged" })]);
      cases.push(["no cookie", () => finish("", { code: "c", state: flow.state })]);
    }
    for (const [label, run] of cases) expect((await run()).headers.get("location"), label).toBe("http://localhost:3000/login?error=google");

    const bad = async (claims: Record<string, unknown>, opts: { aud?: string; key?: CryptoKey } = {}, expected = "google") => {
      const { value, flow } = await begin();
      fakeGoogle(await idToken({ sub: "x", email: "a@example.test", nonce: flow.nonce, ...claims }, opts));
      expect((await finish(value, { code: "c", state: flow.state })).headers.get("location")).toBe(`http://localhost:3000/login?error=${expected}`);
    };
    await bad({ nonce: "replayed" });
    await bad({}, { aud: "someone-else.apps.googleusercontent.com" });
    await bad({}, { key: (await generateKeyPair("RS256")).privateKey });
    await bad({ email_verified: false }, {}, "google_unverified");
    expect(await prisma.owner.count()).toBe(0);
  });

  it("a cancelled Google screen comes back to sign-in quietly", async () => {
    enable();
    const { value } = await begin();
    const res = await finish(value, { error: "access_denied" });
    expect(res.headers.get("location")).toBe("http://localhost:3000/login?error=google_cancelled");
  });
});
