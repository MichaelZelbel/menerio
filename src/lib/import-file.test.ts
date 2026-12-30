import { describe, expect, it } from "vitest";
import { IMPORT_MAX_BYTES, importFileProblem } from "./import-file";

describe("importFileProblem", () => {
  it("accepts .txt and .md in any letter case", () => {
    for (const name of ["a.txt", "a.md", "NOTES.MD", "Notes.Txt", "über uns.md"]) {
      expect(importFileProblem({ name, size: 10 })).toBeNull();
    }
  });

  it("refuses other types and names that only contain the extension", () => {
    expect(importFileProblem({ name: "a.pdf", size: 10 })?.title).toBe("Invalid file");
    expect(importFileProblem({ name: "md", size: 10 })?.title).toBe("Invalid file");
    expect(importFileProblem({ name: "a.md.exe", size: 10 })?.title).toBe("Invalid file");
  });

  it("tells people an empty file has nothing to import", () => {
    expect(importFileProblem({ name: "a.md", size: 0 })?.title).toBe("Empty file");
  });

  it("refuses a file over 5 MB but takes exactly 5 MB", () => {
    expect(importFileProblem({ name: "a.md", size: IMPORT_MAX_BYTES })).toBeNull();
    expect(importFileProblem({ name: "a.md", size: IMPORT_MAX_BYTES + 1 })?.title).toBe("File too large");
  });
});
