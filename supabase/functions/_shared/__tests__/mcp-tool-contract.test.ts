// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * What the MCP server promises an assistant has to exist. Found on 2026-12-30
 * by using every tool the way an assistant does:
 *  - "Call again with contact_id" from a tool that had no contact_id;
 *  - a link to a collection item in a form the app does not know, which opened
 *    the list instead of the item.
 */
const server = readFileSync("supabase/functions/menerio-mcp/index.ts", "utf8");
const app = readFileSync("src/App.tsx", "utf8");

/** The source of every tool registration in index.ts, by tool name. */
function tools(): Map<string, string> {
  const parts = server.split(/server\.registerTool\(\s*"/).slice(1);
  return new Map(parts.map((p) => [p.slice(0, p.indexOf('"')), p]));
}

describe("the MCP server's promises", () => {
  it("offers contact_id in every tool that can ask for it", () => {
    const asking = [...tools()].filter(([, src]) => /resolveContact(ByName)?\(/.test(src));
    expect(asking.length).toBeGreaterThanOrEqual(3);
    for (const [name, src] of asking) {
      // The claim tools rename it to their own subject_id in the refusal.
      const field = src.includes("subject_name") ? "subject_id" : "contact_id";
      expect({ name, offered: src.includes(`${field}: z.string()`) }).toEqual({ name, offered: true });
    }
  });

  it("links a collection item to the page the app has for it", () => {
    expect(app).toContain('path="/collections"');
    expect(app).toContain('path=":slug/:itemId"');
    expect(server).toContain("https://menerio.com/collections/${collectionSlug}/${itemId}");
    expect(server).not.toContain("?item=");
  });

  it("takes every query back from applyVisibility unsent", () => {
    for (const line of server.split("\n").filter((l) => l.includes("await applyVisibility("))) {
      expect(line.trim()).toMatch(/^\(\{ query: \w+ \} = await applyVisibility\(/);
    }
  });
});
