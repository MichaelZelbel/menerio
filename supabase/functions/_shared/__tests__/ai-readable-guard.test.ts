// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadProcessor } from "./note-ai-processing-harness";
import { createNoteAIJobs, NoteAIJobError, classifyNoteAIError } from "../note-ai-jobs";
import { handleNoteAIRequest } from "../note-ai-processing";
import { nameInText, sensitivePeopleIn } from "../sensitive-people";

/**
 * Marking a person sensitive promises to hide everything linked to them from
 * all AI features. About forty reads asked only whether the row itself was
 * hidden. They now ask the database's `ai_readable`; this keeps it that way.
 */
const root = "supabase/functions";
// The owner's own screen, and the key interface with its exception for mirrored files.
const OWN_RULE = ["get-graph-data/index.ts", "mc-api-notes/index.ts", "mc-api-stats/index.ts", "_shared/note-search.ts", "_shared/mc-visibility.ts"];

function sources(dir = root): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replace(/\\/g, "/");
    if (name === "__tests__") return [];
    return statSync(path).isDirectory() ? sources(path) : path.endsWith(".ts") ? [path] : [];
  });
}

describe("who may be read by an AI", () => {
  it("is asked as ai_readable, never as the row's own flag alone", () => {
    const wrong: string[] = [];
    for (const path of sources()) {
      if (OWN_RULE.some((own) => path.endsWith(own))) continue;
      const code = readFileSync(path, "utf8").replace(/\/\/.*$/gm, "");
      for (const m of code.matchAll(/\.from\(\s*"(notes|moments|action_items)"\s*\)/g)) {
        const rest = code.slice(m.index! + m[0].length);
        const chain = rest.slice(0, Math.min(...[rest.indexOf(".from("), rest.indexOf(";"), 1500].filter((i) => i > 0)));
        if (/\.(eq|neq)\(\s*"ai_visibility"/.test(chain)) wrong.push(`${path}: ${m[1]}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("names in a text", () => {
  it("finds whole names in any alphabet, links included, and nothing inside another word", () => {
    expect(nameInText(["Sam Hart"], "Dinner with sam hart, again.")).toBe("Sam Hart");
    expect(nameInText(["Zoë"], "Zoë war da")).toBe("Zoë");
    expect(nameInText(["Zo"], "Zoë war da")).toBeNull();
    expect(nameInText(["Sam"], "The same sample")).toBeNull();
    expect(nameInText(["Sam Hart"], "See [[Sam Hart|him]].")).toBe("Sam Hart");
    expect(nameInText(["", null, undefined, "A+B (x)"], "about A+B (x)")).toBe("A+B (x)");
  });

  it("remembers a shorter name the note was linked by, as long as it is still there", () => {
    const sam = { id: "s", name: "Sam Hart", aliases: ["Sammy"] };
    const earlier = [{ name: "Sam", contact_id: "s" }, { name: "Anna", contact_id: "a" }, null];
    expect(sensitivePeopleIn([sam], "Sammy called")).toEqual([{ name: "Sammy", contact_id: "s", canonical_name: "Sam Hart" }]);
    expect(sensitivePeopleIn([sam], "Sam called")).toEqual([]);
    expect(sensitivePeopleIn([sam], "Sam called", earlier)).toHaveLength(1);
    expect(sensitivePeopleIn([sam], "Anna called", earlier)).toEqual([]);
  });
});

describe("a note about a sensitive person", () => {
  const SAM = { id: "sam-id", name: "Sam Hart", aliases: [] };
  const ANNA = { id: "anna-id", name: "Anna Berg", aliases: [] };

  async function process(content: string, people: string[], metadata: Record<string, unknown> = {}, sensitive = [SAM]) {
    const saved: any[] = [];
    let chats = 0, embeds = 0;
    const later: string[] = [];
    const lease = {
      id: "j", user_id: "u", note_id: "n", lease_id: "l", pipeline: "analysis", desired_generation: 1, captured_generation: 1, fingerprint: "f",
      snapshot: { id: "n", user_id: "u", title: "Fixture", content, media: [], metadata, ai_visibility: "visible" },
    };
    const db = {
      rpc: async (name: string, args: any) => {
        if (name === "ai_sensitive_people") return { data: args._user_id === "u" ? sensitive : [], error: null };
        if (name === "apply_note_ai_output") saved.push(args);
        return { data: name === "get_note_ai_job_snapshot" ? lease : name === "begin_note_ai_stage" ? { status: "started" } : true, error: null };
      },
      from: (table: string) => {
        const q: any = new Proxy({}, { get: (_t, key) => key === "then"
          ? (done: any) => Promise.resolve({ data: table === "contacts" ? [SAM, ANNA] : [], error: null }).then(done)
          : () => q });
        return q;
      },
    };
    const processor = loadProcessor({
      Deno: { env: { get: () => "" }, serve: () => {} }, createClient: () => db, createNoteAIJobs, NoteAIJobError, classifyNoteAIError, handleNoteAIRequest,
      checkBalance: async () => ({ allowed: true }), noteContentHash: () => "h", shouldExtractFacts: () => true, parseModelJson: JSON.parse,
      runChat: async () => { chats++; return { content: JSON.stringify({ topics: [], people }) }; },
      embedAndStoreNoteChunks: async (...args: any[]) => {
        await args[7].runPaid("h", async () => { embeds++; return [1]; });
        return { firstChunkEmbedding: [1], chunkCount: 1, truncated: false, failures: 0 };
      },
      disambiguateMention: (_n: string, _t: string, _s: unknown, candidates: unknown[]) => candidates.length ? { kind: "contact", contactCandidates: candidates } : { kind: "skip" },
      PROCESS_NOTE_METADATA_PROMPT: "fixture", metadataFieldContract: () => "", sourceLanguageRule: () => "",
      fetch: async () => { later.push("connections"); return { ok: true }; }, later, console: { log: () => {}, warn: () => {}, error: () => {} },
    }, `loadSelfContext=async()=>({enabled:false,aliases:new Set()});recordDisambiguation=async()=>{};isFuzzyMatch=(a,b)=>b.startsWith(a.toLowerCase());
        generateReviewItems=async()=>{later.push("review")};generateProfileSuggestions=async()=>{later.push("profile")};generateMomentSuggestions=async()=>{later.push("moment")};`);
    await processor.processInBackground(lease, "Bearer service");
    return { chats, embeds, later, last: saved[saved.length - 1] };
  }

  it("is linked to them and shown to no model", async () => {
    const r = await process("Sam Hart told me about the court date.", []);
    expect(r).toMatchObject({ chats: 0, embeds: 0, later: [] });
    expect(r.last._finish).toBe(true);
    expect(r.last._metadata).toMatchObject({ ai_skipped: "sensitive_person", matched_people: [{ contact_id: "sam-id" }] });
  });

  it("known only by a first name: read once to find out, then nothing is made of it", async () => {
    const r = await process("Sam told me about the court date.", ["Sam"]);
    expect(r.chats).toBe(1);
    expect(r.later).toEqual([]);
    expect(r.last).toMatchObject({ _finish: true, _metadata: { ai_skipped: "sensitive_person", matched_people: [{ name: "Sam", contact_id: "sam-id" }] } });
    // The next version of the note is not read again.
    expect((await process("Sam told me more.", ["Sam"], r.last._metadata)).chats).toBe(0);
  });

  it("no longer about them is read, and loses the old link", async () => {
    const r = await process("Just the shopping list for today.", [], { matched_people: [{ name: "Sam", contact_id: "sam-id" }], ai_skipped: "sensitive_person" });
    expect(r.chats).toBe(1);
    expect(r.later).toContain("profile");
    expect(r.last._metadata).toMatchObject({ matched_people: [], ai_skipped: null });
  });

  it("anyone else's note goes the usual way", async () => {
    const r = await process("Anna Berg told me about her new job.", ["Anna Berg"]);
    expect(r.later).toEqual(expect.arrayContaining(["review", "profile", "moment"]));
    expect(r.last._metadata.matched_people).toMatchObject([{ contact_id: "anna-id" }]);
    expect("ai_skipped" in r.last._metadata).toBe(false);
  });
});
