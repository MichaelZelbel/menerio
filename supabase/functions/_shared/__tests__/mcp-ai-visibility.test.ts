// @vitest-environment node
import { describe, expect, it } from "vitest";
import { applyVisibility, enterVisibilityScope, filterVisibleNotes, getSensitivePersonIds } from "../../menerio-mcp/_ai_visibility";
import type { Row } from "./memory-db";

/**
 * The MCP server's visibility gate. Notes, moments and action items go through
 * the database's `ai_readable` (scripts/test-ai-readable.sql). What is left here
 * once treated a failed read of the sensitive list as "nobody is sensitive".
 */
const USER = "00000000-0000-4000-8000-000000000001";
const SENSITIVE = "00000000-0000-4000-8000-0000000000aa";

/** A client that answers the two settings reads, or fails them. */
function settingsClient(fail = false): Row {
  const answer = (data: unknown) => (fail ? { data: null, error: { message: "statement timeout" } } : { data, error: null });
  return {
    from(table: string) {
      const data = table === "contacts" ? [{ id: SENSITIVE }] : { hide_sensitive_from_ai: true };
      const q: Row = {
        select: () => q, eq: () => q, is: () => q, maybeSingle: () => q,
        then: (ok: (v: unknown) => unknown) => Promise.resolve(ok(answer(data))),
      };
      return q;
    },
  };
}

/** Records the filters a tool query was given. Like the real builder, it runs when it is awaited. */
function recordingQuery() {
  const calls: string[] = [];
  const q: Row = {
    eq: (k: string, v: unknown) => { calls.push(`eq ${k}=${v}`); return q; },
    or: (f: string) => { calls.push(`or ${f}`); return q; },
    limit: (n: number) => { calls.push(`limit ${n}`); return q; },
    then: (ok: (v: unknown) => unknown) => { calls.push("sent"); return Promise.resolve(ok({ data: [], error: null })); },
  };
  return { q, calls };
}

describe("applyVisibility", () => {
  it("asks the database's one question for rows about people, and the own flag for the rest", async () => {
    for (const table of ["notes", "moments", "action_items"] as const) {
      const { q, calls } = recordingQuery();
      await enterVisibilityScope(() => applyVisibility(q, table, settingsClient(), USER));
      expect(calls).toEqual(["eq ai_readable=true"]);
    }
    for (const table of ["contacts", "collection_items"] as const) {
      const { q, calls } = recordingQuery();
      await enterVisibilityScope(() => applyVisibility(q, table, settingsClient(), USER));
      expect(calls).toEqual(["eq ai_visibility=visible"]);
    }
  });

  it("hands the query back unsent, so the caller can still add to it", async () => {
    for (const table of ["notes", "contacts", "moments", "action_items"] as const) {
      const { q, calls } = recordingQuery();
      const { query } = await enterVisibilityScope(() => applyVisibility(q, table, settingsClient(), USER));
      expect(calls).not.toContain("sent");
      await query.limit(51);
      expect(calls.slice(-2)).toEqual(["limit 51", "sent"]);
    }
  });

  it("fails closed when the sensitive list cannot be read", async () => {
    await expect(
      enterVisibilityScope(() => getSensitivePersonIds(settingsClient(true), USER)),
    ).rejects.toThrow(/Could not load AI visibility settings/);
  });
});

// Review 2026-09-29: matched_people entries are objects in the live data
// ({ name, contact_id, canonical_name }), and filterVisibleNotes compared them
// as plain ids, so a note about a sensitive person reached every MCP note tool.
describe("filterVisibleNotes", () => {
  it("leaves out a note whose matched people include a sensitive person, in the stored shape", async () => {
    const notes = [
      { id: "about-sam", ai_visibility: "visible", metadata: { matched_people: [{ name: "Me", is_self: true }, { name: "Sam", contact_id: SENSITIVE, canonical_name: "Sam" }] } },
      { id: "plain-id", ai_visibility: "visible", metadata: { matched_people: [SENSITIVE] } },
      { id: "about-anna", ai_visibility: "visible", metadata: { matched_people: [{ name: "Anna", contact_id: "anna", canonical_name: "Anna" }] } },
      { id: "hidden", ai_visibility: "hidden", metadata: {} },
    ];
    const kept = await enterVisibilityScope(() => filterVisibleNotes(notes, settingsClient(), USER));
    expect(kept.map((n: Row) => n.id)).toEqual(["about-anna"]);
  });
});
