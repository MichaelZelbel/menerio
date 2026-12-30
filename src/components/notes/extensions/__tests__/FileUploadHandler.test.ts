import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { FileUploadHandler } from "../FileUploadHandler";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }) } } }));
vi.mock("@/lib/upload-attachment", async (orig) => ({
  ...(await orig<typeof import("@/lib/upload-attachment")>()),
  uploadAttachment: vi.fn(async () => ({ url: "u", mediaType: "image", storagePath: "p", filename: "f.png" })),
}));

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

function setup() {
  const errors: string[] = [];
  editor = new Editor({
    extensions: [StarterKit, FileUploadHandler.configure({ userId: "u1", noteId: "n1", onUploadError: (m: string) => errors.push(m) })],
  });
  return { view: editor.view, errors };
}

const file = (name: string, type: string, size = 5) => new File([new Uint8Array(size)], name, { type });
const dropEvent = (files: File[]) => {
  const e = new Event("drop", { cancelable: true }) as Event & { dataTransfer: unknown };
  e.dataTransfer = { files };
  return e as unknown as DragEvent;
};
const pasteEvent = (files: File[], text = "") => {
  const e = new Event("paste", { cancelable: true }) as Event & { clipboardData: unknown };
  e.clipboardData = { files, getData: (t: string) => (t === "text/plain" ? text : "") };
  return e as unknown as ClipboardEvent;
};

describe("files dropped or pasted into a note", () => {
  it("keeps the browser from opening an unsupported dropped file, and says why", () => {
    const { view, errors } = setup();
    const ev = dropEvent([file("notes.txt", "text/plain"), file("a.zip", "application/zip")]);
    const handled = view.someProp("handleDrop", (f) => f(view, ev, null as never, false));
    expect(handled).toBe(true);
    expect(ev.defaultPrevented).toBe(true);
    expect(errors).toEqual(["Unsupported file type: text/plain", "Unsupported file type: application/zip"]);
  });

  it("names a file whose type the browser did not report", () => {
    const { view, errors } = setup();
    view.someProp("handleDrop", (f) => f(view, dropEvent([file("x.heic", "")]), null as never, false));
    expect(errors).toEqual(["Unsupported file type: unknown"]);
  });

  it("still lets text that came with an unsupported pasted file through", () => {
    const { view, errors } = setup();
    const ev = pasteEvent([file("a.zip", "application/zip")], "some text");
    const handled = view.someProp("handlePaste", (f) => f(view, ev, null as never));
    expect(handled).toBeFalsy();
    expect(ev.defaultPrevented).toBe(false);
    expect(errors).toEqual([]);
  });

  it("says why when only an unsupported file was pasted", () => {
    const { view, errors } = setup();
    const ev = pasteEvent([file("a.zip", "application/zip")]);
    expect(view.someProp("handlePaste", (f) => f(view, ev, null as never))).toBe(true);
    expect(errors).toEqual(["Unsupported file type: application/zip"]);
  });

  it("still takes a supported picture", () => {
    const { view, errors } = setup();
    const ev = dropEvent([file("a.png", "image/png")]);
    expect(view.someProp("handleDrop", (f) => f(view, ev, null as never, false))).toBe(true);
    expect(errors).toEqual([]);
  });
});
