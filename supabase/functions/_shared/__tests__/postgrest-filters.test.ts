import { describe, expect, it } from "vitest";
import {
  escapeLike,
  pgOrValue,
  ilikeContains,
  ilikeAnyColumn,
  textSearch,
} from "../postgrest-filters.ts";
import { memoryDb } from "./memory-db";

describe("escapeLike", () => {
  it("escapes LIKE metacharacters", () => {
    expect(escapeLike("50%")).toBe("50\\%");
    expect(escapeLike("a_b")).toBe("a\\_b");
    expect(escapeLike("c:\\path")).toBe("c:\\\\path");
  });

  it("leaves ordinary text alone", () => {
    expect(escapeLike("hello world")).toBe("hello world");
  });
});

describe("pgOrValue", () => {
  it("quotes values containing the or() grammar", () => {
    expect(pgOrValue("a,b")).toBe('"a,b"');
    expect(pgOrValue("Q1 (draft)")).toBe('"Q1 (draft)"');
  });

  it("escapes quotes and backslashes", () => {
    expect(pgOrValue('a"b')).toBe('"a\\"b"');
    expect(pgOrValue("a\\b")).toBe('"a\\\\b"');
  });
});

describe("ilikeContains", () => {
  it("survives a search term containing a comma", () => {
    // Unquoted, this became two conditions and PostgREST 400'd the request.
    expect(ilikeContains("title", "Smith, John")).toBe('title.ilike."%Smith, John%"');
  });

  it("survives brackets, which used to be silently stripped instead", () => {
    expect(ilikeContains("title", "Q1 (draft)")).toBe('title.ilike."%Q1 (draft)%"');
  });

  it("does not let a term's own wildcards change the match", () => {
    expect(ilikeContains("title", "100%")).toBe('title.ilike."%100\\\\%%"');
  });
});

describe("ilikeAnyColumn", () => {
  it("joins one fragment per column", () => {
    expect(ilikeAnyColumn(["title", "content"], "hi")).toBe(
      'title.ilike."%hi%",content.ilike."%hi%"',
    );
  });

  it("keeps the separator unambiguous when the term contains one", () => {
    const filter = ilikeAnyColumn(["title", "content"], "a,b");
    // Three commas in the string, but only the middle one separates conditions;
    // the other two are inside quoted values.
    expect(filter).toBe('title.ilike."%a,b%",content.ilike."%a,b%"');
  });
});

// "Budget Bertil" found nothing although both words stood in the note: every
// text search asked for the words side by side.
describe("textSearch", () => {
  const db = memoryDb({
    notes: [
      { id: "newest", title: "Bertil", content: "the budget for the trip", n: 4 },
      { id: "exact", title: "Trip", content: "Our Budget Bertil list", n: 1 },
      { id: "one-word", title: "Budget", content: "nothing else", n: 3 },
      { id: "percent", title: "100% wool", content: "", n: 2 },
    ],
  });
  let sent = 0;
  const search = (q: string, limit = 10) => {
    sent = 0;
    return textSearch<{ id: string }>(["title", "content"], q, limit, (where) => {
      sent++;
      return where(db.from("notes").select("id")).order("n", { ascending: false }).limit(limit);
    });
  };
  const ids = async (q: string, limit?: number) => (await search(q, limit)).data.map((r) => r.id);

  it("puts the exact text first and adds rows that hold all the words", async () => {
    expect(await ids("budget bertil")).toEqual(["exact", "newest"]);
  });
  it("does not add rows that hold only some of the words", async () => {
    expect(await ids("budget wool")).toEqual([]);
  });
  it("asks once for a single word, and once when the exact text already fills the list", async () => {
    expect(await ids("bertil")).toEqual(["newest", "exact"]);
    expect(sent).toBe(1);
    expect(await ids("budget bertil", 1)).toEqual(["exact"]);
    expect(sent).toBe(1);
  });
  it("takes % in a word literally", async () => {
    expect(await ids("100% wool")).toEqual(["percent"]);
    expect(await ids("1% wool")).toEqual([]);
  });
  it("hands a database error on", async () => {
    const r = await textSearch(["title"], "a b", 5, () => Promise.resolve({ data: null, error: { message: "timeout" } }));
    expect(r).toEqual({ data: [], error: { message: "timeout" } });
  });
});
