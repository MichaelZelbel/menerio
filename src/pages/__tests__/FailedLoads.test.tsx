import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// A list that failed to load must say so. It used to fall through to the empty
// text ("Nothing matches.", "All caught up!"), which tells a person that their
// data is gone.

const failed = (refetch = vi.fn()) => ({ data: undefined, isLoading: false, isError: true, refetch });
const loaded = (data: unknown[]) => ({ data, isLoading: false, isError: false, refetch: vi.fn() });
const worldState = vi.hoisted(() => ({ entities: null as any, events: null as any, claims: null as any }));
const reviewState = vi.hoisted(() => ({ value: null as any }));

vi.mock("@/hooks/useWorld", () => ({
  useWorldEntities: () => worldState.entities,
  useWorldEvents: () => worldState.events,
  useWorldClaims: () => worldState.claims,
}));
vi.mock("@/hooks/useEntities", () => ({
  ENTITY_TYPE_SUGGESTIONS: ["place"],
  useEntities: () => ({ data: [] }),
  useCreateEntity: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/components/world/EntityDetail", () => ({ EntityDetail: () => null }));
vi.mock("@/components/SEOHead", () => ({ SEOHead: () => null }));
vi.mock("@/hooks/useReviewQueue", () => ({ useReviewQueue: () => reviewState.value }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ order: () => Promise.resolve({ data: [], error: null }) }) }) }), rpc: vi.fn() },
}));
vi.mock("@/hooks/useClaims", () => ({ useAddClaim: () => ({ mutateAsync: vi.fn() }) }));

import World from "@/pages/World";
import ReviewQueue from "@/pages/ReviewQueue";

const wrap = (ui: JSX.Element) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>
);

describe("a failed load is not an empty list", () => {
  beforeEach(() => {
    worldState.entities = loaded([]);
    worldState.events = loaded([]);
    worldState.claims = loaded([]);
  });

  it("World says the things could not be loaded, and offers a retry", () => {
    const refetch = vi.fn();
    worldState.entities = failed(refetch);
    render(wrap(<World />));
    expect(screen.getByText("Your things could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing matches.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(refetch).toHaveBeenCalled();
  });

  it("World still says 'Nothing matches.' when the load worked and there is nothing", () => {
    render(wrap(<World />));
    expect(screen.getByText("Nothing matches.")).toBeInTheDocument();
  });

  it("Review queue does not say 'All caught up!' when the queue could not be loaded", () => {
    const retryLoad = vi.fn();
    reviewState.value = { items: [], wikiRevisions: [], isLoading: false, loadFailed: true, retryLoad, pendingCount: 0, updateStatus: { isPending: false, mutateAsync: vi.fn() } };
    render(wrap(<ReviewQueue />));
    expect(screen.getByText("Your AI changes could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByText("All caught up!")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(retryLoad).toHaveBeenCalled();
  });

  it("Review queue still says 'All caught up!' when it loaded and is empty", () => {
    reviewState.value = { items: [], wikiRevisions: [], isLoading: false, loadFailed: false, retryLoad: vi.fn(), pendingCount: 0, updateStatus: { isPending: false, mutateAsync: vi.fn() } };
    render(wrap(<ReviewQueue />));
    expect(screen.getByText("All caught up!")).toBeInTheDocument();
  });
});
