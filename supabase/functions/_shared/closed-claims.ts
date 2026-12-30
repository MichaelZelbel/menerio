// Values a new fact ended, and how a Revert opens them again. Used by the
// server (review-queue-bulk) and by the app (src/lib/review-fact-revert.ts), so
// one item and "Roll back all" behave alike. No imports: the app bundles it.

/** A value that ended because a new one took its place, and the day it was ended on. */
export interface ClosedClaim { id: string; on: string }

/** What a payload says was closed. Anything that is not such an entry is ignored. */
export function closedClaimsOf(payload: Record<string, unknown> | null | undefined): ClosedClaim[] {
  const list = payload?.closed_claims;
  if (!Array.isArray(list)) return [];
  return list.filter((c): c is ClosedClaim =>
    !!c && typeof (c as ClosedClaim).id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String((c as ClosedClaim).on)));
}

/**
 * Open again the values a reverted fact had ended. "London" was wrong and is
 * gone; the "Berlin" it had closed would otherwise stay history and the person
 * would live nowhere (open item of docs/AUDIT_2026-09-30.md).
 *
 * Only a value nobody has touched since: it still ends on the day it was
 * closed, and no other value of the attribute is current. `db` is a user's own
 * client or the service role; `userId` is checked either way.
 */
export async function reopenClosedClaims(db: any, userId: string, closed: ClosedClaim[]): Promise<void> {
  for (const { id, on } of closed) {
    const { data: old, error } = await db.from("claims").select("id, subject_type, subject_id, attribute, valid_to")
      .eq("id", id).eq("user_id", userId).maybeSingle();
    if (error) throw new Error(`fact-store reopen: ${error.code ?? "error"}`);
    if (!old || old.valid_to !== on) continue;
    let current = db.from("claims").select("id").eq("user_id", userId).eq("subject_type", old.subject_type)
      .eq("attribute", old.attribute).is("valid_to", null);
    current = old.subject_id === null ? current.is("subject_id", null) : current.eq("subject_id", old.subject_id);
    const { data: live, error: liveError } = await current.limit(1);
    if (liveError) throw new Error(`fact-store reopen: ${liveError.code ?? "error"}`);
    if (live && live.length > 0) continue;
    const { error: openError } = await db.from("claims").update({ valid_to: null }).eq("id", id).eq("user_id", userId).eq("valid_to", on);
    if (openError) throw new Error(`fact-store reopen: ${openError.code ?? "error"}`);
  }
}
