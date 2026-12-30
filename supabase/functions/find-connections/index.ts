import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  checkBalance,
  getEmbeddingWithCredits,
  insufficientCreditsResponse,
  balanceUnavailableResponse,
  type CreditInfo,
} from "../_shared/llm-credits.ts";
import { runChat, sourceLanguageRule } from "../_shared/llm-router.ts";
import { FIND_CONNECTIONS_PROMPT } from "../_shared/llm-defaults.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPENROUTER_API_KEY = Deno.env.get("OPENROUTER_API_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Authenticate
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "unauthorized" }, 401);
    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !user) return json({ error: "unauthorized" }, 401);

    const body = await req.json();
    const { note_id, topic, mode } = body;

    // Pre-check balance before any LLM calls
    const balance = await checkBalance(supabase, user.id);
    if (!balance.allowed) {
      return balance.unavailable
        ? balanceUnavailableResponse(corsHeaders)
        : insufficientCreditsResponse(corsHeaders);
    }

    let embedding: number[] | null = null;
    let sourceNote: { id: string; title: string; content: string; metadata: Record<string, unknown> } | null = null;
    let lastCredits: CreditInfo | null = null;

    if (note_id) {
      const { data: note } = await supabase
        .from("notes")
        .select("id, title, content, metadata, embedding, ai_readable")
        .eq("id", note_id)
        .eq("user_id", user.id)
        .single();

      if (!note) return json({ error: "Note not found" }, 404);
      // Hidden from AI: its title and opening lines went into the insight
      // prompt (and its body to the embedding provider when it had no vector).
      // suggest-connections and compute-connections already skip it.
      if (!(note as any).ai_readable) {
        return json({
          connections: [], related_contacts: [], related_actions: [], insight: null,
          source_note: { id: note.id, title: note.title }, credits: null, skipped: "ai_hidden",
        });
      }
      sourceNote = note;

      if (note.embedding) {
        embedding = JSON.parse(note.embedding);
      } else {
        const embResult = await getEmbeddingWithCredits(
          supabase, OPENROUTER_API_KEY, user.id, "find-connections", note.content || note.title
        );
        embedding = embResult.embedding;
        lastCredits = embResult.credits;
      }
    } else if (topic) {
      const embResult = await getEmbeddingWithCredits(
        supabase, OPENROUTER_API_KEY, user.id, "find-connections", topic
      );
      embedding = embResult.embedding;
      lastCredits = embResult.credits;
    } else if (mode === "daily") {
      const { data: recentNotes } = await supabase
        .from("notes")
        .select("id, title, content, metadata, embedding")
        .eq("user_id", user.id)
        .eq("is_trashed", false)
        .eq("ai_readable", true)
        .order("created_at", { ascending: false })
        .limit(3);

      if (!recentNotes || recentNotes.length < 2) {
        return json({ connections: [], insight: null, message: "Need more notes for daily connections." });
      }

      sourceNote = recentNotes[0];
      if (recentNotes[0].embedding) {
        embedding = JSON.parse(recentNotes[0].embedding);
      } else {
        const embResult = await getEmbeddingWithCredits(
          supabase, OPENROUTER_API_KEY, user.id, "find-connections", recentNotes[0].content || recentNotes[0].title
        );
        embedding = embResult.embedding;
        lastCredits = embResult.credits;
      }
    } else {
      return json({ error: "Provide note_id, topic, or mode=daily" }, 400);
    }

    if (!embedding) return json({ error: "Could not generate embedding" }, 500);

    // Semantic search for related notes
    const { data: relatedNotes } = await supabase.rpc("match_notes", {
      query_embedding: JSON.stringify(embedding),
      match_threshold: 0.3,
      match_count: 10,
      p_user_id: user.id,
    });

    const filtered = (relatedNotes || []).filter(
      (n: { id: string }) => !sourceNote || n.id !== sourceNote.id
    );

    // Cross-reference contacts
    const allPeople = new Set<string>();
    for (const n of filtered) {
      const meta = n.metadata as Record<string, unknown> | null;
      if (meta && Array.isArray(meta.people)) {
        meta.people.forEach((p: string) => allPeople.add(p.toLowerCase()));
      }
    }
    if (sourceNote) {
      const meta = sourceNote.metadata as Record<string, unknown> | null;
      if (meta && Array.isArray(meta.people)) {
        meta.people.forEach((p: string) => allPeople.add(p.toLowerCase()));
      }
    }

    // Shown to the owner as found; only what is not hidden from AI reaches the
    // insight prompt below.
    let relatedContacts: { id: string; name: string; relationship: string | null }[] = [];
    let promptContacts: string[] = [];
    if (allPeople.size > 0) {
      const { data: contacts } = await supabase
        .from("contacts")
        .select("id, name, relationship, ai_visibility, is_sensitive")
        .eq("user_id", user.id);
      const matched = (contacts || []).filter((c) =>
        allPeople.has(c.name.toLowerCase())
      );
      relatedContacts = matched.map(({ id, name, relationship }) => ({ id, name, relationship }));
      promptContacts = matched.filter((c) => c.ai_visibility !== "hidden" && c.is_sensitive !== true).map((c) => c.name);
    }

    const relatedNoteIds = filtered.map((n: { id: string }) => n.id);
    let relatedActions: { id: string; content: string; status: string; source_note_id: string | null }[] = [];
    let promptActions: string[] = [];
    if (relatedNoteIds.length > 0) {
      const { data: actions } = await supabase
        .from("action_items")
        .select("id, content, status, source_note_id, ai_readable")
        .eq("user_id", user.id)
        .in("source_note_id", relatedNoteIds)
        .limit(10);
      relatedActions = (actions || []).map(({ id, content, status, source_note_id }) => ({ id, content, status, source_note_id }));
      promptActions = (actions || []).filter((a) => a.ai_readable).map((a) => a.content);
    }

    // Generate AI insight (with credits)
    let insight: string | null = null;
    if (filtered.length > 0) {
      const insightContext = [
        sourceNote ? `Source note: "${sourceNote.title}" — ${sourceNote.content?.slice(0, 200)}` : "",
        `Related notes (${filtered.length}):`,
        ...filtered.slice(0, 5).map((n: { title: string; similarity: number }) =>
          `- "${n.title}" (similarity: ${(n.similarity * 100).toFixed(0)}%)`
        ),
        promptContacts.length > 0
          ? `Related people: ${promptContacts.join(", ")}`
          : "",
        promptActions.length > 0
          ? `Related action items: ${promptActions.join("; ")}`
          : "",
      ].filter(Boolean).join("\n");

      try {
        const chatResult = await runChat({
          db: supabase,
          userId: user.id,
          callSite: "find-connections.main",
          messages: [{ role: "user", content: insightContext }],
          defaults: {
            provider: "openrouter",
            model: "deepseek/deepseek-v4-flash",
            systemPrompt: FIND_CONNECTIONS_PROMPT,
          },
          // The insight is shown to the user and named no language.
          systemSuffix: sourceLanguageRule(),
        });
        insight = chatResult.content || null;
        lastCredits = chatResult.credits ?? lastCredits;
      } catch (err: any) {
        // The AI insight is optional — never fail the whole request because of it
        // (out of credits, provider 402/429/5xx, timeouts, ...).
        console.warn("[find-connections] insight generation skipped:", err?.message ?? err);
        insight = null;
      }
    }

    return json({
      connections: filtered.map((n: { id: string; title: string; similarity: number; metadata: unknown; created_at: string }) => ({
        id: n.id,
        title: n.title,
        similarity: n.similarity,
        metadata: n.metadata,
        created_at: n.created_at,
      })),
      related_contacts: relatedContacts,
      related_actions: relatedActions,
      insight,
      source_note: sourceNote ? { id: sourceNote.id, title: sourceNote.title } : null,
      credits: lastCredits ? {
        remaining_tokens: lastCredits.remaining_tokens,
        remaining_credits: lastCredits.remaining_credits,
      } : null,
    });
  } catch (err: any) {
    if (err.message === "INSUFFICIENT_CREDITS" || err.message === "NO_ACTIVE_PERIOD") {
      return insufficientCreditsResponse(corsHeaders);
    }
    console.error("find-connections error:", err);
    return json({ error: err.message }, 500);
  }
});
