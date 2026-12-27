import { NextResponse } from "next/server";
import { jsonError, readJsonBody, requireJsonContentType, withOwner } from "@/lib/server/http";
import { saveParse } from "@/lib/server/food/log-service";

/** Body: { "parse_id": uuid | null, "date": "YYYY-MM-DD", "items": SaveItem[] }. Returns the new entry IDs (for Undo). */
export const POST = withOwner(async (req, { ownerId }) => {
  if (!requireJsonContentType(req)) return jsonError(415, "Expected application/json.");
  const body = await readJsonBody(req, 32 * 1024);
  if (!body.ok) return jsonError(body.status, body.error);
  const result = await saveParse(ownerId, body.value);
  if (!result.ok) return jsonError(result.status, result.error);
  return NextResponse.json(result);
});
