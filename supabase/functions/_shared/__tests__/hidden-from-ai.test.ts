import { beforeEach, describe, expect, it, vi } from "vitest";

const getEmbedding = vi.fn();
vi.mock("../llm-credits.ts", () => ({ getEmbeddingWithCredits: (...a: unknown[]) => getEmbedding(...a) }));

import { buildEmbeddingInput, smartChunkMarkdown } from "../chunking.ts";
import { embedAndStoreNoteChunks } from "../chunk-embeddings.ts";
import { createNoteAIJobs, NoteAIJobError, classifyNoteAIError } from "../note-ai-jobs";
import { handleNoteAIRequest } from "../note-ai-processing";
import { sha256Hex } from "../sha256.ts";
import { fakeDb, loadEndpoint, postJson } from "./edge-harness";
import { loadProcessor } from "./note-ai-processing-harness";

// "Hidden from AI" used to stop the lexicon and the assistants only. The note
// itself still went to a chat model and an embedding service: on every edit,
// and once more because the click on the button queued it (found 2026-12-30).
const TEXT = "My doctor told me something today that is for me alone.";
beforeEach(() => getEmbedding.mockReset().mockResolvedValue({ embedding: [0.5], credits: null }));

async function processNote(note: Record<string, unknown>, indexedText: string | null) {
  const lease = {
    id: "job", user_id: "u", note_id: "n", lease_id: "l", pipeline: "analysis", desired_generation: 1, captured_generation: 1, fingerprint: "f",
    snapshot: { id: "n", user_id: "u", title: "Fixture", media: [], ...note },
  };
  const rpcs: Array<{ name: string; args: any }> = [];
  const deletes: string[] = [];
  const text = (t: string) => `Fixture\n\n${t}`;
  const index = indexedText === null ? [] : await Promise.all(smartChunkMarkdown(text(indexedText)).map(async (c) => ({
    content_hash: await sha256Hex(buildEmbeddingInput("Fixture", c)), embedding: [0.1],
  })));
  const db = {
    rpc: async (name: string, args: any) => {
      rpcs.push({ name, args });
      return { data: name === "get_note_ai_job_snapshot" ? lease : name === "begin_note_ai_stage" ? { status: "started" } : true, error: null };
    },
    from: (table: string) => {
      const q: any = new Proxy({}, { get: (_t, key) => key === "then"
        ? (resolve: any) => Promise.resolve({ data: table === "note_chunks" ? index : [], error: null }).then(resolve)
        : () => { if (key === "delete") deletes.push(table); return q; } });
      return q;
    },
  };
  const runChat = vi.fn(async () => ({ content: '{"topics":[]}' }));
  const checkBalance = vi.fn(async () => ({ allowed: true }));
  const processor = loadProcessor({
    Deno: { env: { get: () => "" }, serve: () => {} }, createClient: () => db, createNoteAIJobs, NoteAIJobError, classifyNoteAIError, handleNoteAIRequest,
    checkBalance, runChat, parseModelJson: JSON.parse,
    // A visible note goes the short way (index only), a hidden one could go the long way.
    shouldExtractFacts: () => note.ai_visibility === "hidden", embedAndStoreNoteChunks,
    PROCESS_NOTE_METADATA_PROMPT: "fixture", metadataFieldContract: () => "", sourceLanguageRule: () => "",
    console: { log: () => {}, warn: () => {}, error: () => {} },
  });
  await processor.processInBackground(lease, "Bearer service");
  const stored = rpcs.filter((r) => r.name === "replace_note_ai_chunks").map((r) => r.args._chunks.length);
  return { runChat, checkBalance, stored, deletes, finished: rpcs.some((r) => r.name === "apply_note_ai_output" && r.args._finish) };
}

describe("a note hidden from AI", () => {
  it("is sent to no model, and unchanged text stays findable by meaning", async () => {
    const r = await processNote({ content: TEXT, ai_visibility: "hidden" }, TEXT);
    expect(r.runChat).not.toHaveBeenCalled();
    expect(getEmbedding).not.toHaveBeenCalled();
    expect(r).toMatchObject({ stored: [1], deletes: [], finished: true });
  });

  it("drops the search index of a text that was changed while hidden, and forgets the finished versions", async () => {
    const r = await processNote({ content: "Something new and private is here.", ai_visibility: "hidden" }, TEXT);
    expect(r.runChat).not.toHaveBeenCalled();
    expect(getEmbedding).not.toHaveBeenCalled();
    expect(r).toMatchObject({ stored: [0], deletes: ["note_ai_completions"], finished: true });
  });

  it("needs no AI credit", async () => {
    expect((await processNote({ content: TEXT, ai_visibility: "hidden" }, null)).checkBalance).not.toHaveBeenCalled();
  });

  it("a visible note is still indexed", async () => {
    const r = await processNote({ content: TEXT, ai_visibility: "visible" }, null);
    expect(getEmbedding).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ stored: [1], finished: true });
  });

  it("an emptied note loses its search index: deleted text no longer answers", async () => {
    const r = await processNote({ content: "", ai_visibility: "visible" }, TEXT);
    expect(r).toMatchObject({ stored: [0], finished: true });
  });
});

const env = { SUPABASE_URL: "https://fixture.invalid", SUPABASE_SERVICE_ROLE_KEY: "service", OPENROUTER_API_KEY: "k" };

describe("a picture in a hidden note", () => {
  const analyze = (visibility: string) => {
    const db = fakeDb((q) => q.table === "notes" ? { data: { id: "n", user_id: "user-a", ai_visibility: visibility } } : { data: [] });
    const background: Promise<unknown>[] = [];
    const handler = loadEndpoint("supabase/functions/analyze-media/index.ts", {
      "https://esm.sh/@supabase/supabase-js@2": { createClient: () => db.client },
      "../_shared/note-ai-jobs.ts": { createNoteAIJobs },
      "../_shared/llm-credits.ts": { checkBalance: async () => ({ allowed: false }), getEmbeddingWithCredits: getEmbedding },
      "../_shared/llm-router.ts": {}, "../_shared/pdf-page-count.ts": {},
    }, env, { waitUntil: (p) => background.push(p) });
    return { background, response: handler(postJson("https://fixture.invalid/analyze-media", { note_id: "n", storage_path: "user-a/x.png", media_type: "image" })) };
  };

  it("is not read", async () => {
    const { background, response } = analyze("hidden");
    expect((await response).status).toBe(403);
    expect((await (await response).json()).code).toBe("NOTE_HIDDEN_FROM_AI");
    expect(background).toHaveLength(0);
  });

  it("in a visible note is", async () => {
    const { background, response } = analyze("visible");
    expect((await response).status).toBe(200);
    expect(background).toHaveLength(1);
  });
});

describe("a document about a hidden person", () => {
  it.each([
    [{ is_sensitive: true, ai_visibility: "visible" }, 0],
    [{ is_sensitive: false, ai_visibility: "hidden" }, 0],
    [{ is_sensitive: false, ai_visibility: "visible" }, 1],
  ])("%j: sent to the embedding service %i times", async (person, times) => {
    const db = fakeDb((q) => q.table === "contacts" ? { data: person }
      : { data: { id: "d", title: "T", content: "About them", user_id: "user-a", memory_type: "long_term", person_id: "p" } });
    const handler = loadEndpoint("supabase/functions/embed-document/index.ts", {
      "https://esm.sh/@supabase/supabase-js@2": { createClient: () => db.client },
      "../_shared/llm-credits.ts": { getEmbeddingWithCredits: getEmbedding, isBalanceUnavailable: () => false },
    }, env);
    const res = await handler(postJson("https://fixture.invalid/embed-document", { documentId: "d" }));
    expect(res.status).toBe(200);
    expect(getEmbedding).toHaveBeenCalledTimes(times);
    expect(db.on("contacts")[0].has("eq", "user_id", "user-a")).toBe(true);
    if (times === 0) expect(db.on("person_documents").some((q) => q.has("update", { embedding: null, embedding_updated_at: null }))).toBe(true);
  });
});
