import { describe, expect, it } from "vitest";
import { replaceInsightsSection } from "../wiki-structure.ts";

describe("replaceInsightsSection", () => {
  it("keeps amounts of money as they are written", () => {
    const page = "## Purpose\nInvestors\n\n## Insights\nold\n\n## Members\n- [[anna]]\n";
    const next = replaceInsightsSection(page, "Anna offered $100, Ben $1,000 & more ($& $').");
    expect(next).toContain("## Insights\nAnna offered $100, Ben $1,000 & more ($& $').\n");
    expect(next).toContain("## Purpose\nInvestors");
    expect(next).toContain("## Members\n- [[anna]]");
    expect(next).not.toContain("old");
  });
});
