import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// The database answers at most 1,000 rows per request. A plain select on the
// Actions page stopped there without a word: with 1,500 items it showed
// "500 open · 500 done" and no way to reach the rest.

const tables = vi.hoisted(() => ({ rows: {} as Record<string, any[]> }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/components/SEOHead", () => ({ SEOHead: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    let lo = 0;
    let hi = Infinity;
    const b: any = {
      select: () => b,
      eq: () => b,
      neq: () => b,
      order: () => b,
      range: (a: number, z: number) => { lo = a; hi = Math.min(z, a + 999); return b; },
      then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
        Promise.resolve({ data: (tables.rows[table] ?? []).slice(lo, hi === Infinity ? 1000 : hi + 1), error: null }).then(ok, bad),
    };
    return b;
  };
  return { supabase: { from } };
});

import Actions from "@/pages/Actions";

describe("Actions with more than 1,000 items", () => {
  it("counts and shows every item, not the first 1,000", async () => {
    tables.rows.action_items = Array.from({ length: 1500 }, (_, i) => ({
      id: `a${i}`,
      content: `Task ${i}`,
      status: i < 1100 ? "open" : "done",
      priority: "normal",
      created_at: "2026-12-01T10:00:00Z",
      updated_at: new Date().toISOString(),
      contact_id: null,
      source_note_id: null,
      metadata: null,
    }));
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Actions /></MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByText("1100 open · 400 done")).toBeInTheDocument());
  });
});
