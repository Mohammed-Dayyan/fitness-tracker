import { NextResponse, type NextRequest } from "next/server";
import { beginAttempt } from "@/lib/server/auth/rate-limit";
import { clientIpKey, isSameOriginRequest, jsonError, readJsonBody, requireJsonContentType } from "@/lib/server/http";
import { parseMeal, toDraftItems } from "@/lib/server/ai/parse-meal";
import { NO_FOOD_MESSAGE } from "@/lib/server/food/log-service";
import { MAX_DEMO_CHARS, mealForTime, type Draft } from "@/lib/shared/food-log";

/** Demo parses per visitor address in 15 minutes. */
const PER_IP = 6;
/** Demo parses across all visitors in 15 minutes (a cost cap). Override with DEMO_MAX_PER_15MIN. */
const ALL_DEFAULT = 300;

/**
 * The public home-page demo. No account, nothing stored: the text is read,
 * the draft returned, and the text forgotten. Simple lines are read by rules
 * (no AI cost); the AI is used only when DEMO_AI is not "off".
 */
export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return jsonError(403, "Cross-origin request rejected.");
  if (!requireJsonContentType(req)) return jsonError(415, "Expected application/json.");
  const body = await readJsonBody(req, 4 * MAX_DEMO_CHARS + 512);
  if (!body.ok) return jsonError(body.status, body.error);
  const value = body.value as { text?: unknown } | null;
  const text = typeof value?.text === "string" ? value.text.trim() : "";
  if (!text) return jsonError(400, "Type what you ate first.");
  if (text.length > MAX_DEMO_CHARS) return jsonError(400, `Keep it under ${MAX_DEMO_CHARS} characters here. Sign up to log longer meals.`);

  const ip = clientIpKey(req);
  const allMax = Number(process.env.DEMO_MAX_PER_15MIN) > 0 ? Number(process.env.DEMO_MAX_PER_15MIN) : ALL_DEFAULT;
  const limit = await beginAttempt([
    { key: `demo-${ip}`, max: PER_IP },
    { key: "demo-all", max: allMax },
  ]);
  if (limit.limited) {
    return jsonError(429, "You've tried a few meals already. Create a free account to keep logging.", { retryAfter: limit.retryAfter });
  }

  const outcome = await parseMeal(text, { allowAi: process.env.DEMO_AI !== "off" });
  if (outcome.status === "no_food") return jsonError(422, NO_FOOD_MESSAGE);
  if (outcome.status === "failed") {
    return jsonError(outcome.reason === "unavailable" ? 503 : 422, "I couldn't read that one. Try one of the examples, or list foods with commas.");
  }
  const hhmm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
  const draft: Draft = {
    parse_id: null,
    date: "",
    items: toDraftItems(outcome.items, { meal: mealForTime(hhmm) }),
    parsed_by: outcome.parsedBy,
    skipped: outcome.skipped,
  };
  return NextResponse.json(draft, { headers: { "Cache-Control": "no-store" } });
}
