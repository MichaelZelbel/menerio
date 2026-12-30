/**
 * The database's `ai_readable` (migration 20261230130000) for the in-memory
 * databases of the tests. The function itself is tested in
 * scripts/test-ai-readable.sql; this only has to give the same answers.
 */
type Row = Record<string, any>;
type Tables = Record<string, Row[]>;

/** For fixtures that state only the row's own flag: adds the column a query asks for. */
export function withAiReadable<R>(data: R): R {
  if (Array.isArray(data)) return data.map(withAiReadable) as R;
  if (!data || typeof data !== "object" || "ai_readable" in data || !("ai_visibility" in data)) return data;
  return { ...data, ai_readable: (data as Row).ai_visibility === "visible" };
}

export function sensitivePeople(userId: unknown, tables: Tables): Row[] {
  const prefs = (tables.mcp_preferences ?? []).find((p) => p.user_id === userId);
  if (prefs && prefs.hide_sensitive_from_ai === false) return [];
  return (tables.contacts ?? []).filter((c) => c.user_id === userId && c.is_sensitive === true && !c.merged_into);
}

export function aiReadable(table: string, row: Row, tables: Tables): boolean {
  const people = sensitivePeople(row.user_id, tables);
  if (table === "wiki_pages") {
    const title = String(row.title ?? "").trim().toLowerCase();
    return !people.some((c) => [c.name, ...(c.aliases ?? [])].some((n) => String(n).trim().toLowerCase() === title));
  }
  if ((row.ai_visibility ?? "visible") !== "visible") return false;
  const ids = new Set(people.map((c) => c.id));
  if (table === "notes") {
    const linked = row.metadata?.matched_people;
    return !(Array.isArray(linked) && linked.some((p) => ids.has(typeof p === "string" ? p : p?.contact_id)));
  }
  if (table === "action_items") {
    if (ids.has(row.contact_id)) return false;
    const source = (tables.notes ?? []).find((n) => n.id === row.source_note_id);
    return !source || aiReadable("notes", source, tables);
  }
  if (ids.has(row.person_id)) return false;
  return !(tables.moment_participants ?? []).some((mp) => mp.moment_id === row.id && ids.has(mp.person_id));
}
