import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NOTHING_TO_IMPORT_MESSAGE } from "@/lib/import-file";
import { ImportMigrate } from "../ImportMigrate";

const toast = vi.fn();
const invoke = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: "t" } } }) },
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
  },
}));

function setup() {
  const qc = new QueryClient();
  const view = render(
    <QueryClientProvider client={qc}>
      <ImportMigrate />
    </QueryClientProvider>,
  );
  // Radix tabs open on a mouse press, not a click.
  fireEvent.mouseDown(screen.getByRole("tab", { name: /file/i }), { button: 0 });
  const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { input };
}

// jsdom's File has no text().
const file = (name: string, text: string) =>
  Object.assign(new File([text], name, { type: "text/markdown" }), { text: async () => text });

beforeEach(() => {
  toast.mockReset();
  invoke.mockReset();
  invoke.mockResolvedValue({ data: { message: "ok" }, error: null });
});

describe("file import", () => {
  it("says so when the file has no text", async () => {
    const { input } = setup();
    fireEvent.change(input, { target: { files: [file("empty.md", "")] } });
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Empty file" })));
    expect(invoke).not.toHaveBeenCalled();
  });

  it("says so when every paragraph is too short to become a note", async () => {
    const { input } = setup();
    fireEvent.change(input, { target: { files: [file("short.md", "hi\n\nok")] } });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Nothing to import", description: NOTHING_TO_IMPORT_MESSAGE })),
    );
    expect(invoke).not.toHaveBeenCalled();
  });

  it("takes a file whose extension is in capitals", async () => {
    const { input } = setup();
    fireEvent.change(input, { target: { files: [file("NOTES.MD", "A paragraph long enough to be a note.")] } });
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("quick-capture", expect.anything()));
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Invalid file" }));
  });
});
