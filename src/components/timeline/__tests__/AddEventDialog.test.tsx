import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// The dialog saved a moment that ended before it began.

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, session: { access_token: "t" } }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/hooks/useAICreditsGate", () => ({ useAICreditsGate: () => ({ checkCredits: () => true }) }));
vi.mock("../PeopleMultiSelect", () => ({ default: () => null }));

import AddEventDialog from "../AddEventDialog";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

describe("Add Moment dates", () => {
  it("will not save an end before the start, and says why", () => {
    render(<AddEventDialog people={[]} onCreated={vi.fn()} open onOpenChange={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText("Short title for this moment"), { target: { value: "Trip" } });
    const [start, end] = Array.from(document.querySelectorAll("input[type=date]")) as HTMLInputElement[];
    fireEvent.change(start, { target: { value: "2026-12-10" } });
    fireEvent.change(end, { target: { value: "2026-12-05" } });
    expect(screen.getByText("The end can not be before the start.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create Moment" })).toBeDisabled();
    fireEvent.change(end, { target: { value: "2026-12-12" } });
    expect(screen.queryByText("The end can not be before the start.")).toBeNull();
    expect(screen.getByRole("button", { name: "Create Moment" })).toBeEnabled();
  });
});
