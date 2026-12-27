# Authentication

Anyone can create an account with an email address and a password. Each account
sees only its own data (every record carries the account's `ownerId`; see
[security](security.md#authorization-and-data-ownership)). Email addresses must
be confirmed before the first sign-in. There is no username, no social login
and no Supabase Auth.

## How it fits together

| Piece | What it is |
|---|---|
| Access token | A signed JWT (HS256), valid **15 minutes**, holding the account id. Checked by verifying the signature, with no database lookup |
| Refresh token | 256 random bits, valid **30 days** (`SESSION_TTL_DAYS`), stored in the database only as a SHA-256 hash (`refresh_tokens`). **Rotated** on every use |
| Cookies | Both live in `HttpOnly`, `SameSite=Lax`, `Path=/` cookies, `Secure` in production. Production names: `__Host-ft_access` and `__Host-ft_refresh`; development: `ft_access` and `ft_refresh` |
| Passwords | Argon2id (19 MiB, 2 iterations, 1 lane). 8–128 characters. Only the hash is stored |
| Email confirmation | A 6-digit code emailed over SMTP, valid **10 minutes**, 5 wrong guesses allowed. Stored only as a keyed hash (`email_otps`) |

## Configuration

```bash
JWT_ACCESS_SECRET="…at least 32 random characters…"   # openssl rand -base64 48
SMTP_USER="you@gmail.com"
SMTP_PASSWORD="xxxx xxxx xxxx xxxx"                   # a Google App Password
# optional: SMTP_HOST (default smtp.gmail.com), SMTP_PORT (default 465), MAIL_FROM
```

- **Gmail App Password:** turn on 2-step verification for the Google account,
  then create one at <https://myaccount.google.com/apppasswords>. Use that, not
  the account password.
- Without `SMTP_USER`/`SMTP_PASSWORD`, development **prints the email
  (including the code) to the server console** instead of sending it. Production
  refuses to send. Emails are sent after the response, so a send failure is
  logged on the server and the person simply taps **Resend code**.
- Changing `JWT_ACCESS_SECRET` invalidates every access token; browsers just
  fetch a new one with their refresh token.

## Signing up and signing in (no password)

The default way in is an emailed code. `/login` and `/register` show the same
two steps; only the heading differs.

1. **Email.** Type an address and select **Continue with email**
   (`POST /api/auth/email-code`).
   - A **new** address gets an account with no password, stored as
     **unconfirmed**, and a *confirmation* code.
   - An **existing** account gets a *sign-in* code ("Your sign-in code").
   - The reply and its timing are the same for both, so the form can't be used
     to find out who has an account.
2. **Check your email.** Enter the 6-digit code (one field: typing, pasting
   `123 456` and the phone's code suggestion all work). A correct code confirms a
   new address **and signs the person in** (`POST /api/auth/verify-email`).

Accounts that have a password can still use it: **Sign in with a password
instead** opens `/login?with=password`. An emailed code also works for them; it
changes nothing about the account.

## Signing in with Google

When `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, `/login` and
`/register` show **Continue with Google** above the email form. Without them the
button is hidden and the Google routes answer 404.

- The flow is OpenID Connect with PKCE (S256), a random `state` (checked on the
  way back, so nobody can sign you into their account) and a `nonce` (checked in
  the ID token). They travel in a 10-minute HttpOnly cookie scoped to
  `/api/auth/google`.
- The ID token is verified against Google's published keys: signature, issuer,
  audience (your client ID) and expiry. Only emails Google marks as verified are
  accepted.
- Which account: the one already linked to that Google account; otherwise the
  account with the same email, which gets linked (its password, if any, keeps
  working; an *unconfirmed* account's password is dropped, because nobody had
  proven they own that inbox); otherwise a new account with no password, named
  from the Google profile.
- Failures return to `/login` with a plain message (cancelled, unverified email,
  too many attempts, or "didn't work").

### Setting up the Google client

1. Google Cloud Console → **APIs & Services → OAuth consent screen**: app name,
   support email, scopes `openid`, `email`, `profile`. Publish it (an app in
   *Testing* only lets listed test users in).
2. **Credentials → Create credentials → OAuth client ID → Web application.**
   Authorised redirect URIs:
   - `http://localhost:3000/api/auth/google/callback` (development)
   - `https://<your-domain>/api/auth/google/callback` (production; set
     `APP_ORIGIN` to the same origin)
3. Put the client ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
   (Vercel: Production environment variables).

Timers on the code screen:

| Timer | Value |
|---|---|
| Code lifetime | 10 minutes (counted down on screen) |
| Resend | Not before 60 seconds after the last code (counted down on the button) |
| Codes per address | 3 per 15 minutes. After the third, the button shows the time left until another is allowed |
| Gap | Asking again within a minute of a code is **not an error**: the code screen opens with "A code was sent a moment ago" and the earlier code stays valid. It still counts against the per-client limit |
| Wrong guesses | 5 per code, then it is burned and a new one is needed |
| Code submissions | 10 per address and 20 per client IP per 15 minutes; the wait is shown |

Details worth knowing:

- A new code replaces the old one. Codes are stored only as an HMAC (keyed with
  the server secret and bound to the account), so a database copy cannot reveal
  them.
- Nobody can take over an address by signing up first: an account only becomes
  usable once someone enters a code sent to that inbox.
- The older password sign-up (`POST /api/auth/register`) still works for API
  clients; the app no longer shows it.
- Trying to sign in with a password before confirming (with the right password) sends a fresh
  code and opens the same code screen, showing how long the code really has
  left. A correct password never counts as a failed sign-in, and confirming the
  address clears any earlier failed sign-ins for it.
- **Wrong email? Change it** goes back to the email step with the address still filled in.
- A pasted code may contain spaces, dashes or text (`123 456`): only the digits are used.
- Accounts still unconfirmed after **24 hours** are deleted automatically (with
  their profile and code), as part of the same cleanup that runs on auth
  requests, but never while a code for them is still valid.

## Password rules

Length 8–128 characters. Nothing else is required: no symbols, digits or
"complexity" rules. The sign-up form shows `8–128 characters` under the field and
ticks it when it is met; the server checks the same rule
(`lib/shared/password-rules.ts`).

## Signing in and out

- **Sign in with a password** at `/login?with=password`. A wrong password and an
  unknown email give the same message, `Invalid email or password.`, and cost the
  same hashing time. Email addresses are case-insensitive.
- **Sign out** deletes the whole refresh-token family on the server and clears
  both cookies, then reloads the page so nothing signed-in is shown from the
  browser cache. The access token already issued stops being accepted when its
  cookie is cleared; a copy someone saved would work for at most 15 minutes.

## How tokens behave

1. Every page (`requireOwner`) and API route (`withOwner`) verifies the access
   token's signature and expiry.
2. When it has expired, the refresh token is exchanged for a **new pair**:
   - for an API request, `withOwner` does it in place and the new cookies ride
     on the response;
   - for a page request, `proxy.ts` redirects through `GET /api/auth/refresh`,
     which rotates the pair and sends the browser back to the page it asked for.
     (Server Components can't set cookies, a Route Handler can.)
3. Each refresh token is **single use**. Presenting an already-used one more than
   10 seconds later is treated as theft: the whole token family (that one
   sign-in) is deleted and the user must sign in again. Within the 10 seconds a
   parallel request from the same browser (two tabs, a page load plus the
   keep-alive ping) simply gets a new access token.
4. The refresh token's 30 days slide: each rotation issues a fresh 30 days. Open
   the app at least once every 30 days on a device to stay signed in. Each
   device has its own family.

## Rate limits and lockout

| Limit | Value |
|---|---|
| Failed sign-ins per client IP | 20 per 15 minutes |
| Failed sign-ins per email address | 5 per 15 minutes, from any client |
| Response when limited | HTTP 429 with the minutes left and a `Retry-After` header. The sign-in page shows a live countdown and disables the button |

Attempts are counted in PostgreSQL, so the limits hold across restarts and
serverless instances. A successful sign-in clears that account's failures but not
the client's, so signing in to your own account doesn't reset the budget for
guessing others. How the "client IP" is determined depends on `TRUST_PROXY`; see
[security](security.md#rate-limiting-and-trusted-proxies).

The per-account limit means someone who knows your address can lock that one
account out for up to 15 minutes at a time. Other accounts are unaffected.

### If someone is locked out

Wait 15 minutes, or clear the lockout now:

```bash
npm run unlock-login
# production:
DATABASE_URL="postgresql://…production…" npm run unlock-login
```

This deletes recorded failed attempts only. It changes no password and signs
nobody out. It needs database access.

Attempts over the limit are refused but not stored, so hammering neither fills
the database nor extends the lockout.

## Administration from the command line

```bash
npm run set-password -- user@example.com
```

Creates an account that is **already confirmed** (no code), or changes an existing
account's password and revokes all of its refresh tokens. Reads the password
from a hidden prompt (or the first line of stdin when piped). Use it to create
the first account without email, or to reset a password; there is no
self-service password reset yet.

## Forgotten password

Not a problem any more: sign in with an emailed code from `/login`. To set a new
password, an administrator with database access runs
`npm run set-password -- <email>`.
