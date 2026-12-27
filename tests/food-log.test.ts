import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as demoParse } from "@/app/api/demo/parse/route";
import { POST as logParse } from "@/app/api/log/parse/route";
import { POST as logSave } from "@/app/api/log/save/route";
import { PATCH as patchFood, DELETE as deleteFood } from "@/app/api/food/[id]/route";
import { prisma } from "@/lib/server/db";
import { extractJson, itemsFromReply, parseMeal, saneEstimate } from "@/lib/server/ai/parse-meal";
import { createParse, deleteFoodEntries, saveParse, updateFoodEntry } from "@/lib/server/food/log-service";
import { findDish } from "@/lib/server/food/match";
import { parseByRules } from "@/lib/server/food/rule-parser";
import { issueSession } from "@/lib/server/auth/session";
import { createBareOwner, ctx, request } from "./helpers/factory";

const DATE = "2026-12-20";

async function sessionCookie(ownerId: string) {
  const { NextResponse } = await import("next/server");
  const res = NextResponse.json({});
  const { setAuthCookies } = await import("@/lib/server/auth/session");
  setAuthCookies(res, await issueSession(ownerId, "test"));
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

function aiReply(json: unknown, wrap = (s: string) => s) {
  return new Response(JSON.stringify({ success: true, result: { choices: [{ message: { content: wrap(JSON.stringify(json)) } }] } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("dish matching", () => {
  it("finds dishes by name, alias and Hinglish, and prefers the most specific alias", () => {
    expect(findDish("Rotis")?.id).toBe("roti");
    expect(findDish("chawal")?.id).toBe("rice");
    expect(findDish("hot jeera rice")?.id).toBe("jeera-rice");
    expect(findDish("masala dosa")?.id).toBe("masala-dosa");
    expect(findDish("chaas")?.id).toBe("chaas");
  });

  it("strict matching refuses names with extra foods, so nothing is silently dropped", () => {
    expect(findDish("dosa with chutney", { strict: true })).toBeNull();
    expect(findDish("dosa with chutney")?.id).toBe("dosa");
  });
});

describe("plain-rules parser", () => {
  it("reads a typical lunch line with amounts, units and the meal", () => {
    const r = parseByRules("2 roti, dal, half katori rice and chai for lunch");
    expect(r.complete).toBe(true);
    expect(r.items.map((i) => [i.dishId, i.quantity, i.unit, i.meal])).toEqual([
      ["roti", 2, "piece", "Lunch"],
      ["dal", 1, "katori", "Lunch"],
      ["rice", 0.5, "katori", "Lunch"],
      ["chai", 1, "cup", "Lunch"],
    ]);
    expect(r.items[1].quantityGiven).toBe(false);
  });

  it("reads Hinglish numbers, glued units and trailing amounts", () => {
    const r = parseByRules("do roti aur ek katori dal\nrice 200g; 3 eggs");
    expect(r.complete).toBe(true);
    expect(r.items.map((i) => [i.dishId, i.quantity, i.unit])).toEqual([
      ["roti", 2, "piece"],
      ["dal", 1, "katori"],
      ["rice", 200, "g"],
      ["egg-boiled", 3, "piece"],
    ]);
  });

  it("hands anything it can't place to the model, and says what", () => {
    const r = parseByRules("dosa with coconut chutney, 2 idli");
    expect(r.complete).toBe(false);
    expect(r.items.map((i) => i.dishId)).toEqual(["idli"]);
    expect(r.unparsed).toEqual(["dosa with coconut chutney"]);
  });

  it("refuses absurd amounts instead of saving them", () => {
    expect(parseByRules("500 roti").complete).toBe(false);
  });
});

describe("reading the model's reply", () => {
  it("strips reasoning tags and code fences", () => {
    expect(extractJson('<think>hmm {"x":1}</think>```json\n{"items":[]}\n```')).toEqual({ items: [] });
    expect(extractJson("no json here")).toBeNull();
  });

  it("validates, cleans and matches items; unmatched items keep a per-unit estimate", () => {
    const items = itemsFromReply(
      JSON.stringify({
        items: [
          { name: "Roti", quantity: 3, unit: "pieces", meal: "lunch", time: "13:30", span: "3 roti" },
          { name: "Coconut chutney<script>", quantity: 2, unit: "tablespoons", meal: "Lunch", time: "25:00", span: "chutney", estimate: { calories: 120, protein_g: 1, carbs_g: 4, fat_g: 11, fiber_g: 2 } },
          { name: "Mystery", quantity: 0, unit: "spaceships", meal: "brunch", estimate: { calories: 100, protein_g: 50, carbs_g: 50, fat_g: 50 } },
          { name: "   ", quantity: 1 },
        ],
      }),
    )!;
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ dish_id: "roti", quantity: 3, unit: "piece", meal: "Lunch", time: "13:30" });
    expect(items[1]).toMatchObject({ dish_id: null, name: "Coconut chutney script", unit: "tbsp", time: null });
    expect(items[1].estimate_per_unit?.calories).toBe(60);
    // Zero quantity becomes 1; an unknown unit falls back; macros that contradict calories are dropped (calories kept).
    expect(items[2]).toMatchObject({ quantity: 1, unit: "piece", meal: null });
    expect(items[2].estimate_per_unit).toEqual({ calories: 100, protein_g: null, carbs_g: null, fat_g: null, fiber_g: null });
  });

  it("rejects implausible estimates rather than storing them; unknown is null, never 0", () => {
    expect(saneEstimate({ calories: 99999 })).toBeNull();
    expect(saneEstimate({ calories: 200, protein_g: -1 })?.protein_g).toBeNull();
    expect(saneEstimate(null)).toBeNull();
  });

  it("returns null for a reply that isn't the expected JSON", () => {
    expect(itemsFromReply('{"foods": []}')).toBeNull();
  });
});

describe("parseMeal with the model", () => {
  it("only calls the model when the rules can't read everything, and retries one bad reply", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "0123456789abcdef0123456789abcdef");
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "test-token");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, result: { response: "sorry, no" } }), { status: 200 }))
      .mockResolvedValueOnce(aiReply({ items: [{ name: "Masala dosa", quantity: 1, unit: "piece", span: "dosa" }, { name: "Coconut chutney", quantity: 2, unit: "tbsp", estimate: { calories: 80, protein_g: 1, carbs_g: 3, fat_g: 7, fiber_g: 1 } }] }, (s) => `<think>ok</think>${s}`));
    vi.stubGlobal("fetch", fetchMock);

    const simple = await parseMeal("2 idli, sambar", { allowAi: true });
    expect(simple.parsedBy).toBe("rules");
    expect(fetchMock).not.toHaveBeenCalled();

    const out = await parseMeal("masala dosa with coconut chutney", { allowAi: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(out.status).toBe("ok");
    expect(out.parsedBy).toBe("ai");
    expect(out.items.map((i) => i.dish_id)).toEqual(["masala-dosa", null]);
    // The token is sent as a header, never in the URL.
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/run/@cf/qwen/qwen3-30b-a3b-fp8");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-token");
  });

  it("reports the model being down without inventing items", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "0123456789abcdef0123456789abcdef");
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "test-token");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("busy", { status: 503 })));
    const out = await parseMeal("dosa with chutney", { allowAi: true });
    expect(out).toMatchObject({ status: "failed", reason: "unavailable", items: [] });
  });
});

describe("saving, editing and deleting", () => {
  it("saves reviewed items with nutrition computed on the server, once", async () => {
    const ownerId = await createBareOwner("a");
    const parsed = await createParse(ownerId, "2 roti, dal", DATE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { draft } = parsed;
    expect(draft.parsed_by).toBe("rules");
    expect(draft.items.map((i) => i.dish?.id)).toEqual(["roti", "dal"]);
    expect(draft.items[0].nutrition.calories).toBe(240);
    const record = await prisma.foodLogParse.findUniqueOrThrow({ where: { id: draft.parse_id! } });
    expect(record).toMatchObject({ ownerId, rawText: "2 roti, dal", model: "rules", status: "ok" });

    // The person changes roti to 3; extra fields (like made-up calories) are ignored.
    const items = draft.items.map((i) => ({ ref: i.ref, name: i.name, quantity: i.ref === 0 ? 3 : i.quantity, unit: i.unit, meal: "Lunch", time: null, dish_id: i.dish?.id ?? null, calories: 1 }));
    const saved = await saveParse(ownerId, { parse_id: draft.parse_id, date: DATE, items });
    expect(saved.ok).toBe(true);
    const rows = await prisma.foodEntry.findMany({ where: { ownerId }, orderBy: { name: "asc" } });
    expect(rows.map((r) => [r.dishId, r.quantity, r.calories, r.source, r.parseId, r.estimated])).toEqual([
      ["dal", 1, 165, "ai_text", draft.parse_id, true],
      ["roti", 3, 360, "ai_text", draft.parse_id, true],
    ]);
    expect((await saveParse(ownerId, { parse_id: draft.parse_id, date: DATE, items })).ok).toBe(false);
    expect(await prisma.foodEntry.count({ where: { ownerId } })).toBe(2);
  });

  it("never lets one owner use or change another owner's records", async () => {
    const a = await createBareOwner("a");
    const b = await createBareOwner("b");
    const parsed = await createParse(a, "2 roti", DATE);
    if (!parsed.ok) throw new Error("parse failed");
    const items = [{ ref: 0, name: "Roti", quantity: 2, unit: "piece", meal: "Lunch", time: null, dish_id: "roti" }];
    expect(await saveParse(b, { parse_id: parsed.draft.parse_id, date: DATE, items })).toMatchObject({ ok: false, status: 404 });
    const saved = await saveParse(a, { parse_id: parsed.draft.parse_id, date: DATE, items });
    if (!saved.ok) throw new Error("save failed");
    const id = saved.ids[0];
    expect(await updateFoodEntry(b, id, { quantity: 5 })).toMatchObject({ ok: false, status: 404 });
    expect(await deleteFoodEntries(b, [id])).toBe(0);
    expect(await prisma.foodEntry.count({ where: { ownerId: a } })).toBe(1);
  });

  it("edits recompute nutrition and mark AI entries as edited", async () => {
    const ownerId = await createBareOwner("a");
    const parsed = await createParse(ownerId, "2 roti", DATE);
    if (!parsed.ok) throw new Error("parse failed");
    const saved = await saveParse(ownerId, { parse_id: parsed.draft.parse_id, date: DATE, items: [{ ref: 0, name: "Roti", quantity: 2, unit: "piece", meal: "Lunch", time: null, dish_id: "roti" }] });
    if (!saved.ok) throw new Error("save failed");
    const id = saved.ids[0];
    expect(await updateFoodEntry(ownerId, id, { quantity: 4 })).toEqual({ ok: true });
    let row = await prisma.foodEntry.findUniqueOrThrow({ where: { ownerId_id: { ownerId, id } } });
    expect([row.quantity, row.calories, row.editedAt instanceof Date]).toEqual([4, 480, true]);
    expect(await updateFoodEntry(ownerId, id, { dish_id: "paratha", quantity: 1 })).toEqual({ ok: true });
    row = await prisma.foodEntry.findUniqueOrThrow({ where: { ownerId_id: { ownerId, id } } });
    expect([row.name, row.calories]).toEqual(["Plain paratha", 264]);
    expect(await updateFoodEntry(ownerId, id, { quantity: 500 })).toMatchObject({ ok: false, status: 400 });
    expect(await updateFoodEntry(ownerId, id, { calories: 5 })).toMatchObject({ ok: false, status: 400 });
  });
});

describe("API routes", () => {
  it("parse and save need a session; edit and delete work through the routes", async () => {
    expect((await logParse(request("/api/log/parse", { body: { text: "2 roti", date: DATE } }), ctx)).status).toBe(401);
    const ownerId = await createBareOwner("a");
    const cookie = await sessionCookie(ownerId);
    const tooLong = await logParse(request("/api/log/parse", { body: { text: "roti ".repeat(120), date: DATE }, cookie }), ctx);
    expect(tooLong.status).toBe(400);
    const res = await logParse(request("/api/log/parse", { body: { text: "2 roti", date: DATE }, cookie }), ctx);
    expect(res.status).toBe(200);
    const draft = await res.json();
    const save = await logSave(request("/api/log/save", { body: { parse_id: draft.parse_id, date: DATE, items: [{ ref: 0, name: "Roti", quantity: 2, unit: "piece", meal: "Lunch", time: null, dish_id: "roti" }] }, cookie }), ctx);
    const { ids } = await save.json();
    const params = { params: Promise.resolve({ id: ids[0] }) };
    expect((await patchFood(request(`/api/food/${ids[0]}`, { method: "PATCH", body: { quantity: 1 }, cookie }), params)).status).toBe(200);
    expect((await patchFood(request(`/api/food/${ids[0]}`, { method: "PATCH", body: { quantity: 1 }, cookie, origin: "https://evil.example" }), params)).status).toBe(403);
    expect((await deleteFood(request(`/api/food/${ids[0]}`, { method: "DELETE", cookie }), params)).status).toBe(200);
    expect(await prisma.foodEntry.count()).toBe(0);
  });

  it("the public demo stores nothing, rejects other sites, and is rate-limited per visitor", async () => {
    const headers = { "x-forwarded-for": "203.0.113.9" };
    const ok = await demoParse(request("/api/demo/parse", { body: { text: "2 roti, dal" }, headers }));
    expect(ok.status).toBe(200);
    const draft = await ok.json();
    expect(draft.parse_id).toBeNull();
    expect(draft.items).toHaveLength(2);
    expect(await prisma.foodLogParse.count()).toBe(0);
    expect((await demoParse(request("/api/demo/parse", { body: { text: "2 roti" }, headers, origin: "https://evil.example" }))).status).toBe(403);
    expect((await demoParse(request("/api/demo/parse", { body: { text: "x".repeat(301) }, headers }))).status).toBe(400);
    let last = 200;
    for (let i = 0; i < 6; i++) last = (await demoParse(request("/api/demo/parse", { body: { text: "1 roti" }, headers }))).status;
    expect(last).toBe(429);
  });
});
