import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AiVisibilityButton } from "../AiVisibilityButton";

// A note about a person marked sensitive is closed to AI whatever its own
// setting says (the database column ai_readable). The button said "AI" (visible).

const state = vi.hoisted(() => ({ readable: true }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { ai_readable: state.readable }, error: null }) }) }) }),
  },
}));
vi.mock("@/hooks/useAiFootprint", () => ({ fetchAiFootprint: vi.fn() }));
vi.mock("@/components/common/AiFootprintDialog", () => ({ AiFootprintDialog: () => null }));

const mount = (hidden = false) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AiVisibilityButton kind="note" id="n1" hidden={hidden} />
    </QueryClientProvider>,
  );
afterEach(cleanup);

describe("AiVisibilityButton on a note", () => {
  it("shows Hidden, and cannot be pressed, when the note is closed by a sensitive person", async () => {
    state.readable = false;
    mount();
    const button = await screen.findByRole("button", { name: /hidden/i });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("still shows AI for an ordinary visible note", async () => {
    state.readable = true;
    mount();
    expect(await screen.findByRole("button", { name: "AI" })).toBeEnabled();
  });
});
