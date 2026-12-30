import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SuggestedLinksPanel } from "../SuggestedLinksPanel";

// A failed request used to read "No suggestions right now. Add more content...",
// and a note closed to AI said the same. Neither is true.

const invokeMock = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke: (...a: unknown[]) => invokeMock(...a) }, from: vi.fn() },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SuggestedLinksPanel noteId="n1" onInsertWikilink={vi.fn()} />
    </QueryClientProvider>,
  );

beforeEach(() => invokeMock.mockReset());
afterEach(cleanup);

describe("SuggestedLinksPanel", () => {
  it("says the lookup failed, with a retry, not that there is nothing to suggest", async () => {
    invokeMock.mockResolvedValue({ data: null, error: { name: "FunctionsFetchError", message: "Failed to fetch" } });
    mount();
    fireEvent.click(screen.getByText("Suggested Links"));
    expect(await screen.findByText("Try again")).toBeInTheDocument();
    expect(screen.queryByText(/No suggestions right now/)).toBeNull();
  });

  it("says a note closed to AI gets no suggestions", async () => {
    invokeMock.mockResolvedValue({ data: { suggestions: [], skipped: "ai_hidden" }, error: null });
    mount();
    fireEvent.click(screen.getByText("Suggested Links"));
    expect(await screen.findByText(/hidden from AI/)).toBeInTheDocument();
    expect(screen.queryByText(/No suggestions right now/)).toBeNull();
  });
});
