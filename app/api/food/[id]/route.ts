import { NextResponse, type NextRequest } from "next/server";
import { jsonError, readJsonBody, requireJsonContentType, withOwner } from "@/lib/server/http";
import { deleteFoodEntries, updateFoodEntry } from "@/lib/server/food/log-service";
import { ID_PATTERN } from "@/lib/server/import/spec";

type Ctx = RouteContext<"/api/food/[id]">;

/** Edits one food entry. Body: any of name, quantity, unit, meal, time, dish_id, nutrition. */
export const PATCH = withOwner<Ctx>(async (req: NextRequest, { ownerId }, ctx) => {
  const { id } = await ctx.params;
  if (!ID_PATTERN.test(id)) return jsonError(404, "That entry no longer exists.");
  if (!requireJsonContentType(req)) return jsonError(415, "Expected application/json.");
  const body = await readJsonBody(req, 8 * 1024);
  if (!body.ok) return jsonError(body.status, body.error);
  const result = await updateFoodEntry(ownerId, id, body.value);
  if (!result.ok) return jsonError(result.status, result.error);
  return NextResponse.json({ ok: true });
});

export const DELETE = withOwner<Ctx>(async (_req: NextRequest, { ownerId }, ctx) => {
  const { id } = await ctx.params;
  if (!ID_PATTERN.test(id)) return jsonError(404, "That entry no longer exists.");
  const count = await deleteFoodEntries(ownerId, [id]);
  if (!count) return jsonError(404, "That entry no longer exists.");
  return NextResponse.json({ ok: true });
});
