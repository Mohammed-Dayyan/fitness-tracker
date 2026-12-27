import { NextResponse } from "next/server";
import { jsonError, readJsonBody, requireJsonContentType, withOwner } from "@/lib/server/http";
import { deleteFoodEntries } from "@/lib/server/food/log-service";
import { ID_PATTERN } from "@/lib/server/import/spec";

/** Deletes several entries at once (Undo after saving a meal). Body: { "ids": string[] } (max 30). */
export const POST = withOwner(async (req, { ownerId }) => {
  if (!requireJsonContentType(req)) return jsonError(415, "Expected application/json.");
  const body = await readJsonBody(req, 8 * 1024);
  if (!body.ok) return jsonError(body.status, body.error);
  const ids = (body.value as { ids?: unknown } | null)?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 30 || !ids.every((i) => typeof i === "string" && ID_PATTERN.test(i))) {
    return jsonError(400, 'Expected { "ids": [...] } with 1-30 entry IDs.');
  }
  const deleted = await deleteFoodEntries(ownerId, ids as string[]);
  return NextResponse.json({ ok: true, deleted });
});
