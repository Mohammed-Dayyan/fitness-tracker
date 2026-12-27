import "server-only";

/**
 * Minimal client for Cloudflare Workers AI (REST). Credentials come only from
 * the environment (CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN); the token needs
 * the "Workers AI - Read" and "Workers AI - Edit" permissions and nothing else.
 * When either is missing, AI parsing is switched off and the app falls back to
 * the plain-rules parser.
 */

export const DEFAULT_AI_MODEL = "@cf/qwen/qwen3-30b-a3b-fp8";
const TIMEOUT_MS = 20_000;

const ACCOUNT_RE = /^[a-f0-9]{32}$/;
const MODEL_RE = /^@(cf|hf)\/[a-z0-9._-]+\/[a-z0-9._-]+$/i;

export function aiModel(): string {
  const m = process.env.AI_MODEL?.trim();
  return m && MODEL_RE.test(m) ? m : DEFAULT_AI_MODEL;
}

function credentials(): { account: string; token: string } | null {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_AI_TOKEN?.trim();
  if (!account || !token || !ACCOUNT_RE.test(account)) return null;
  return { account, token };
}

export const aiConfigured = () => credentials() !== null;

export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: "not_configured" | "timeout" | "http" | "shape",
    readonly status?: number,
  ) {
    super(message);
  }
}

type ChatMessage = { role: "system" | "user"; content: string };

/**
 * Runs one chat completion and returns the reply text. Handles both response
 * shapes Workers AI uses (OpenAI-style `choices`, or `response`).
 */
export async function runChat(messages: ChatMessage[], opts: { maxTokens: number }): Promise<string> {
  const creds = credentials();
  if (!creds) throw new AiError("Workers AI is not configured.", "not_configured");
  const url = `https://api.cloudflare.com/client/v4/accounts/${creds.account}/ai/run/${aiModel()}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${creds.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages, max_tokens: opts.maxTokens, temperature: 0.1 }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new AiError(timedOut ? "Workers AI timed out." : "Workers AI request failed.", timedOut ? "timeout" : "http");
  }
  if (!res.ok) throw new AiError(`Workers AI returned HTTP ${res.status}.`, "http", res.status);
  const body = (await res.json().catch(() => null)) as { success?: boolean; result?: unknown } | null;
  const result = body?.result as
    | { choices?: { message?: { content?: unknown } }[]; response?: unknown }
    | undefined;
  const content = result?.choices?.[0]?.message?.content ?? result?.response;
  if (typeof content === "string") return content;
  if (content && typeof content === "object") return JSON.stringify(content);
  throw new AiError("Workers AI reply had no text.", "shape");
}
