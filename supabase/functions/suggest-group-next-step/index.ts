import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { callJson, corsHeaders, ensureCredits, getAuthedAdmin, isUuid, jsonResponse, noteText, taggedPrompt } from "../_shared/group-ai.ts";
import { personIsOpen } from "../_shared/mc-visibility.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const { membership_id } = await req.json().catch(() => ({}));
    if (!isUuid(membership_id)) return jsonResponse({ error: "Invalid membership_id" }, 400);
    const { userId, admin } = await getAuthedAdmin(req);
    await ensureCredits(admin, userId, "group_next_step");

    const { data: membership, error: membershipError } = await admin
      .from("contact_group_memberships")
      .select("*, contact_groups:group_id(*), contacts:contact_id(*)")
      .eq("id", membership_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (membershipError) throw membershipError;
    if (!membership) return jsonResponse({ error: "Membership not found" }, 404);
    if (!(await personIsOpen(admin, userId))(membership)) {
      return jsonResponse({ error: "This person is hidden from AI, so no next step is suggested.", code: "PERSON_HIDDEN_FROM_AI" }, 403);
    }

    const [{ data: interactions, error: interactionsError }, { data: notes, error: notesError }] = await Promise.all([
      admin.from("contact_interactions").select("type, summary, interaction_date, group_id, action_items").eq("user_id", userId).eq("contact_id", membership.contact_id).order("interaction_date", { ascending: false }).limit(5),
      // Not trashed and not hidden from AI: these bodies go into the prompt.
      admin.from("notes").select("title, content, created_at, metadata").eq("user_id", userId).eq("is_trashed", false).eq("ai_readable", true).contains("metadata", { people: [membership.contacts?.name] }).order("created_at", { ascending: false }).limit(3),
    ]);
    if (interactionsError) throw interactionsError;
    if (notesError) throw notesError;

    const result = await callJson(admin, userId, "group-ai.next_step", [
      { role: "system", content: "" },
      // `today`: the due date is an offset from today and the interactions carry
      // dates; without it "last spoke a year ago" and "yesterday" read the same.
      { role: "user", content: taggedPrompt({ today: new Date().toISOString().slice(0, 10), group: membership.contact_groups, person: membership.contacts, interactions: interactions || [], notes: (notes || []).map(noteText) }) },
    ]);

    // runChat inside callJson already billed the real usage; no second fixed deduction.
    return jsonResponse({
      title: String(result.title || "Follow up"),
      due_date_offset_days: Number(result.due_date_offset_days || 3),
      priority: ["low", "normal", "high", "urgent"].includes(result.priority) ? result.priority : "normal",
      reasoning: String(result.reasoning || ""),
    });
  } catch (error) {
    console.error("suggest-group-next-step failed", error);
    const status = (error as { status?: number }).status || 500;
    return jsonResponse({ error: error instanceof Error ? error.message : "Failed to suggest next step" }, status);
  }
});