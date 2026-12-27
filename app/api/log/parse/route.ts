import { NextResponse } from "next/server";
import { beginAttempt } from "@/lib/server/auth/rate-limit";
import { prisma } from "@/lib/server/db";
import { jsonError, readJsonBody, requireJsonContentType, withOwner } from "@/lib/server/http";
import { createParse } from "@/lib/server/food/log-service";
import { dateSchema } from "@/lib/server/import/spec";
import { MAX_LOG_CHARS } from "@/lib/shared/food-log";

/** Parses allowed per owner in 15 minutes, and per rolling day. */
const PER_15_MIN = 30;
const PER_DAY = 150;

/**
 * Body: { "text": "2 roti, dal, rice", "date": "YYYY-MM-DD" }. Returns a
 * draft to review; nothing is added to the food log until /api/log/save.
 */
export const POST = withOwner(async (req, { ownerId }) => {
  if (!requireJsonContentType(req)) return jsonError(415, "Expected application/json.");
  const body = await readJsonBody(req, 4 * MAX_LOG_CHARS + 512);
  if (!body.ok) return jsonError(body.status, body.error);
  const value = body.value as { text?: unknown; date?: unknown } | null;
  const text = typeof value?.text === "string" ? value.text : "";
  const date = dateSchema.safeParse(value?.date);
  if (!date.success) return jsonError(400, "Pick a valid date.");

  const limit = await beginAttempt([{ key: `ai-parse:${ownerId}`, max: PER_15_MIN }]);
  if (limit.limited) return jsonError(429, "You're logging very fast. Wait a few minutes and try again.", { retryAfter: limit.retryAfter });
  const today = await prisma.foodLogParse.count({ where: { ownerId, createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
  if (today >= PER_DAY) return jsonError(429, "You've reached today's limit for AI logging. Try again tomorrow.", { retryAfter: 3600 });

  const result = await createParse(ownerId, text, date.data);
  if (!result.ok) return jsonError(result.status, result.error, result.skipped?.length ? { skipped: result.skipped } : undefined);
  return NextResponse.json(result.draft);
});
