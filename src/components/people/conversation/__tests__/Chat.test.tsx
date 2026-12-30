import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// A refused answer (out of credits) used to read "Chat failed / Please try
// again." and the typed question was gone.

const toastMock = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: toastMock }) }));
vi.mock("@/integrations/supabase/client", () => {
  const history: any = { select: () => history, eq: () => history, order: async () => ({ data: [], error: null }) };
  return {
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }), getSession: async () => ({ data: { session: { access_token: "t" } } }) },
      from: () => history,
      functions: { invoke: async () => ({ data: null, error: Object.assign(new Error("Edge Function returned a non-2xx status code"), { name: "FunctionsHttpError" }) }) },
    },
  };
});

import { Chat } from "../Chat";

afterEach(cleanup);

describe("person chat when the answer fails", () => {
  it("gives the typed question back and tells the person why", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Chat personId="p1" personName="Nora" conversationContext={{ context: "", intent: "", presetTone: "", customTone: "" }} />
      </QueryClientProvider>,
    );
    const box = await screen.findByPlaceholderText(/ask/i);
    fireEvent.change(box, { target: { value: "What should I say?" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(toastMock).toHaveBeenCalled());
    expect((box as HTMLTextAreaElement).value).toBe("What should I say?");
    expect(screen.queryByText("What should I say?", { selector: "p, div" })).toBeNull();
  });
});
