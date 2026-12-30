import { afterEach, describe, expect, it } from "vitest";
import type { Editor } from "@tiptap/core";
import { loadIntoEditor } from "./editor-roundtrip-harness";

// Copied HTML can carry a hidden wrapper (data-pm-slice) that asks the editor
// for any block with any values, past the parse rules (GHSA-c8x8-7fp4-3x9w).
// Whatever it asks for, no block may turn it into script.

let editor: Editor | null = null;
afterEach(() => { editor?.destroy(); editor = null; });

const pasteEvent = () => new Event("paste", { cancelable: true }) as unknown as ClipboardEvent;
const JS = "window.__ran = true";
const HOSTILE: unknown[] = [
  ["img", { src: "x", onerror: JS }],
  [["img", { src: "x", onerror: JS }]],
  `javascript:${JS}`,
  `"><img src=x onerror="${JS}">`,
  { onerror: JS, src: "x" },
  ["iframe", { srcdoc: `<script>${JS}</script>` }],
];

function unsafeParts(root: HTMLElement): string[] {
  const bad: string[] = [];
  for (const el of [root, ...root.querySelectorAll<HTMLElement>("*")]) {
    if (el.tagName === "SCRIPT") bad.push("script element");
    for (const a of el.attributes) {
      if (/^on/i.test(a.name) || a.name === "srcdoc") bad.push(`${el.tagName} ${a.name}`);
      if (a.name === "href" && /^\s*javascript:/i.test(a.value)) bad.push(`${el.tagName} href`);
      if (a.name === "src" && el.tagName === "IFRAME" && !/^(https?:|about:blank)/i.test(a.value)) bad.push(`IFRAME src ${a.value}`);
    }
  }
  return bad;
}

describe("pasting into a note", () => {
  it("never turns a hostile wrapper into script, for any block and any value", () => {
    const names = Object.entries(loadAndList());
    expect(names.length).toBeGreaterThan(15);
    for (const [node, attrs] of names) {
      for (const attr of [...attrs, "extra"]) {
        for (const value of HOSTILE) {
          editor = loadIntoEditor("Hello");
          const context = JSON.stringify([node, { [attr]: value }]).replace(/&/g, "&amp;").replace(/'/g, "&#39;");
          try {
            editor.view.pasteHTML(`<p data-pm-slice='0 0 ${context}'>pasted</p>`, pasteEvent());
          } catch {
            // Refused by the editor, which is as good as rendered safely.
          }
          expect({ node, attr, value, bad: unsafeParts(editor.view.dom as HTMLElement) }).toEqual({ node, attr, value, bad: [] });
          editor.destroy();
          editor = null;
        }
      }
    }
  }, 60_000); // every block type times every hostile value: slow on a busy machine
});

function loadAndList(): Record<string, string[]> {
  const e = loadIntoEditor("Hello");
  const out: Record<string, string[]> = {};
  for (const [name, type] of Object.entries(e.schema.nodes)) {
    if (name === "text" || name === "doc") continue;
    out[name] = Object.keys(type.spec.attrs ?? {});
  }
  e.destroy();
  return out;
}
