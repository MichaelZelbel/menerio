import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { resolveSystemPrompt } from "../_shared/llm-router.ts";
import { openRouterWithCredits } from "../_shared/llm-credits.ts";
import { WIKI_LINT_PROMPT } from "../_shared/llm-defaults.ts";
import { selectAllRows } from "../_shared/paged-select.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPENROUTER_API_KEY = Deno.env.get("OPENROUTER_API_KEY")!;
const OPENROUTER_MODEL = "deepseek/deepseek-v4-flash";
// Metering client: the deduction RPC is granted to service_role only.
const meter = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// Auditor system prompt resolved at runtime from llm_call_configs (call_site: "wiki-lint.main").
// Falls back to WIKI_LINT_PROMPT in llm-defaults.ts.

type WikiPage = {
  id: string;
  slug: string;
  title: string;
  page_type: string;
  content: string;
  updated_at: string;
  ai_readable: boolean;
};

type AuditorResult = {
  contradictions: Array<{ pages: string[]; description: string; severity: string; suggested_fix: string }>;
  drift: Array<{ page: string; section: string; description: string; severity: string; suggested_fix: string }>;
  gaps: Array<{ page: string; missing_link: string; description: string; severity: string; suggested_fix: string }>;
  stale_syntheses: Array<{ page: string; description: string; severity: string; suggested_fix: string }>;
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extractBearer(req: Request) {
  const header = req.headers.get("Authorization") || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

function daysSince(date: string) {
  return Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000);
}

function normalizeAuditorResult(value: unknown): AuditorResult {
  const obj = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    contradictions: Array.isArray(obj.contradictions) ? obj.contradictions as AuditorResult["contradictions"] : [],
    drift: Array.isArray(obj.drift) ? obj.drift as AuditorResult["drift"] : [],
    gaps: Array.isArray(obj.gaps) ? obj.gaps as AuditorResult["gaps"] : [],
    stale_syntheses: Array.isArray(obj.stale_syntheses) ? obj.stale_syntheses as AuditorResult["stale_syntheses"] : [],
  };
}

function extractJson(text: string) {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) throw new Error("No JSON object found");
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

async function callAuditor(userId: string, systemPrompt: string, userContent: string): Promise<{ result: AuditorResult; raw: string }> {
  if (!OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY is not configured");

  const { result: data } = await openRouterWithCredits(meter, OPENROUTER_API_KEY, userId, "wiki-lint.main", "chat/completions", {
    model: OPENROUTER_MODEL,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userContent },
    ],
    temperature: 0.1,
    response_format: { type: "json_object" },
  });
  const raw = data.choices?.[0]?.message?.content || "";
  return { result: normalizeAuditorResult(extractJson(raw)), raw };
}

function formatPagesForAudit(pages: WikiPage[]) {
  return pages.map((page) => [
    `slug: ${page.slug}`,
    `title: ${page.title}`,
    `page_type: ${page.page_type}`,
    "content:",
    page.content || "",
  ].join("\n")).join("\n\n---\n\n");
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const startedAt = Date.now();
  let db: any = null;
  let userId: string | null = null;

  try {
    const internalUserId = req.headers.get("x-menerio-user-id");
    const token = extractBearer(req);
    if (internalUserId) {
      if (token !== SUPABASE_SERVICE_ROLE_KEY) return jsonResponse({ error: "Unauthenticated" }, 401);
      userId = internalUserId;
      db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    } else {
      if (!token) return jsonResponse({ error: "Unauthenticated" }, 401);

      const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      const { data: userData, error: userError } = await authClient.auth.getUser(token);
      if (userError || !userData.user) return jsonResponse({ error: "Unauthenticated" }, 401);
      userId = userData.user.id;

      db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
    }

    // Paged: an unbounded select stops at the server's 1000-row cap, and the
    // orphan and unresolved-link counts are wrong the moment a Lexicon (or its
    // link table, which is always larger) outgrows it.
    const allPages = await selectAllRows<WikiPage>((from, to) => db
      .from("wiki_pages")
      .select("id, slug, title, page_type, content, updated_at, ai_readable")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to));
    const pageById = new Map(allPages.map((page) => [page.id, page]));

    if (allPages.length === 0) {
      const counts = {
        unresolved_wikilinks: 0,
        orphan_pages: 0,
        age_stale_pages: 0,
        contradictions: 0,
        drift: 0,
        gaps: 0,
        stale_syntheses: 0,
      };
      const emptyResult = {
        unresolved_wikilinks: [],
        orphan_pages: [],
        age_stale_pages: [],
        contradictions: [],
        drift: [],
        gaps: [],
        stale_syntheses: [],
        llm_error: null,
      };
      await db.from("wiki_log").insert({ user_id: userId, operation: "lint", details: { counts, duration_ms: Date.now() - startedAt } });
      return jsonResponse({ ok: true, findings: emptyResult, counts });
    }

    const links = await selectAllRows<{ source_page_id: string; target_slug: string; target_page_id: string | null }>((from, to) => db
      .from("wiki_links")
      .select("id, source_page_id, target_slug, target_page_id")
      .eq("user_id", userId)
      .order("id", { ascending: true })
      .range(from, to));

    const unresolvedWikilinks = (links || [])
      .filter((link: any) => link.target_page_id === null)
      .map((link: any) => {
        const source = pageById.get(link.source_page_id);
        return {
          source_page_slug: source?.slug || "unknown",
          source_page_title: source?.title || "Unknown page",
          target_slug: link.target_slug,
        };
      });

    const linkedTargetIds = new Set((links || []).map((link: any) => link.target_page_id).filter(Boolean));
    const orphanPages = allPages
      .filter((page) => !linkedTargetIds.has(page.id))
      .map((page) => ({ slug: page.slug, title: page.title, page_type: page.page_type, updated_at: page.updated_at }));

    const cutoff60 = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const cutoff30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
    const { count: recentNotesCount, error: recentNotesError } = await db
      .from("notes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", cutoff30);
    if (recentNotesError) throw recentNotesError;

    let ageStalePages: Array<{ slug: string; title: string; updated_at: string; days_since_update: number }> = [];
    if ((recentNotesCount || 0) > 0) {
      const staleCandidates = allPages.filter((page) => page.updated_at < cutoff60);
      const candidateIds = staleCandidates.map((page) => page.id);
      if (candidateIds.length > 0) {
        const { data: sources, error: sourcesError } = await db
          .from("wiki_page_sources")
          .select("wiki_page_id, note_id")
          .eq("user_id", userId)
          .in("wiki_page_id", candidateIds);
        if (sourcesError) throw sourcesError;

        const noteIds = [...new Set((sources || []).map((source: any) => source.note_id).filter(Boolean))];
        const { data: sourceNotes, error: sourceNotesError } = noteIds.length > 0
          ? await db.from("notes").select("id, created_at").eq("user_id", userId).in("id", noteIds)
          : { data: [], error: null };
        if (sourceNotesError) throw sourceNotesError;

        const noteCreatedAt = new Map((sourceNotes || []).map((note: any) => [note.id, note.created_at]));
        ageStalePages = staleCandidates.filter((page) => {
          const pageSources = (sources || []).filter((source: any) => source.wiki_page_id === page.id);
          return pageSources.length > 0 && pageSources.every((source: any) => {
            const createdAt = noteCreatedAt.get(source.note_id);
            return createdAt && createdAt < cutoff60;
          });
        }).map((page) => ({
          slug: page.slug,
          title: page.title,
          updated_at: page.updated_at,
          days_since_update: daysSince(page.updated_at),
        }));
      }
    }

    let auditor = normalizeAuditorResult({});
    let llmError: string | null = null;
    // The counts above are arithmetic. Only this step shows pages to a model.
    const pagesForAudit = allPages.filter((page) => page.ai_readable).slice(0, 20);
    try {
      const auditorPrompt = await resolveSystemPrompt(db, "wiki-lint.main", WIKI_LINT_PROMPT);
      const audited = await callAuditor(userId, auditorPrompt, formatPagesForAudit(pagesForAudit));
      auditor = audited.result;
    } catch (error) {
      llmError = error instanceof Error ? error.message : String(error);
      console.error("wiki-lint auditor failed", error);
    }

    const findings = {
      unresolved_wikilinks: unresolvedWikilinks,
      orphan_pages: orphanPages,
      age_stale_pages: ageStalePages,
      contradictions: auditor.contradictions,
      drift: auditor.drift,
      gaps: auditor.gaps,
      stale_syntheses: auditor.stale_syntheses,
      llm_error: llmError,
    };

    const counts = {
      unresolved_wikilinks: unresolvedWikilinks.length,
      orphan_pages: orphanPages.length,
      age_stale_pages: ageStalePages.length,
      contradictions: auditor.contradictions.length,
      drift: auditor.drift.length,
      gaps: auditor.gaps.length,
      stale_syntheses: auditor.stale_syntheses.length,
    };

    await db.from("wiki_log").insert({
      user_id: userId,
      operation: "lint",
      details: { counts, llm_error: llmError, audited_page_count: pagesForAudit.length, duration_ms: Date.now() - startedAt },
    });

    return jsonResponse({ ok: true, findings, counts, duration_ms: Date.now() - startedAt });
  } catch (error) {
    console.error("wiki-lint failed", error);
    if (db && userId) {
      // A PostgREST builder is only thenable: it has no .catch(). Calling one
      // threw a TypeError here, so the failure was never logged and the caller
      // got the runtime's bare 500 without CORS headers instead of this reply.
      try {
        const { error: logError } = await db.from("wiki_log").insert({
          user_id: userId,
          operation: "lint_failed",
          details: { error: error instanceof Error ? error.message : String(error), duration_ms: Date.now() - startedAt },
        });
        if (logError) console.error("failed to log wiki lint failure", logError);
      } catch (logError) {
        console.error("failed to log wiki lint failure", logError);
      }
    }
    return jsonResponse({ error: "Lexicon health check failed" }, 500);
  }
});
