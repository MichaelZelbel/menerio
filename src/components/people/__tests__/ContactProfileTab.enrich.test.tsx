import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// For a sensitive person the functions read nothing and still answer "started".
// The button used to say "Enrichment started. New facts will appear shortly."

const state = vi.hoisted(() => ({ hide: true as boolean | null, invoke: vi.fn(), info: vi.fn(), success: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => state.invoke(...a) },
    from: () => {
      const b: any = { select: () => b, eq: () => b, in: () => b, contains: () => b,
        maybeSingle: async () => ({ data: state.hide === null ? null : { hide_sensitive_from_ai: state.hide }, error: null }),
        then: (ok: any) => Promise.resolve({ data: [], count: 0, error: null }).then(ok) };
      return b;
    },
  },
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/toast", () => ({ showToast: { info: (m: string) => state.info(m), success: (m: string) => state.success(m), error: vi.fn() } }));
vi.mock("@/hooks/useContactProfile", () => ({ useContactProfile: () => ({ categories: [], isLoading: false, upsertCategory: vi.fn(), deleteCategory: vi.fn() }) }));
vi.mock("@/hooks/useFacts", () => ({ useFacts: () => ({ facts: [], isLoading: false, actions: {}, addFact: vi.fn() }) }));
vi.mock("@/components/profile/ProfileSections", () => ({ ProfileSections: () => null }));
vi.mock("@/components/people/profile/QuickAddFact", () => ({ QuickAddFact: () => null }));
vi.mock("@/components/profile/ProfileCompleteness", () => ({ ProfileCompleteness: () => null }));
vi.mock("@/components/people/RelationshipsSection", () => ({ RelationshipsSection: () => null }));
vi.mock("@/components/people/LifeEventsStrip", () => ({ LifeEventsStrip: () => null }));

import { ContactProfileTab } from "../ContactProfileTab";

const mount = (isSensitive: boolean) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><ContactProfileTab contactId="c1" contactName="Nora" isSensitive={isSensitive} /></MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  state.hide = true;
  state.invoke.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
  state.info.mockReset();
  state.success.mockReset();
});
afterEach(cleanup);

describe("Enrich from notes & timeline", () => {
  it("does not claim to start for a sensitive person", async () => {
    mount(true);
    fireEvent.click(screen.getByRole("button", { name: /enrich from notes/i }));
    await waitFor(() => expect(state.info).toHaveBeenCalled());
    expect(state.info.mock.calls[0][0]).toMatch(/marked sensitive/);
    expect(state.invoke).not.toHaveBeenCalled();
    expect(state.success).not.toHaveBeenCalled();
  });

  it("runs for a sensitive person when the owner turned the hiding off", async () => {
    state.hide = false;
    mount(true);
    fireEvent.click(screen.getByRole("button", { name: /enrich from notes/i }));
    await waitFor(() => expect(state.success).toHaveBeenCalled());
    expect(state.invoke).toHaveBeenCalledTimes(3);
  });

  it("runs for an ordinary person", async () => {
    mount(false);
    fireEvent.click(screen.getByRole("button", { name: /enrich from notes/i }));
    await waitFor(() => expect(state.success).toHaveBeenCalled());
  });
});
