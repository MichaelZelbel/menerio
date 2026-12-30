import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NotesStatsRow } from "../widgets/NotesStatsRow";

const base = { notesCount: 3, aiProcessedCount: 1, creditsLoading: false, role: "free" as const };

describe("NotesStatsRow credits", () => {
  it("does not say 'No allowance yet' when the credits could not be loaded", () => {
    render(<NotesStatsRow {...base} credits={null} creditsFailed />);
    expect(screen.getByText("Could not be loaded")).toBeInTheDocument();
    expect(screen.queryByText("No allowance yet")).toBeNull();
  });
  it("says 'No allowance yet' when the load worked and there is none", () => {
    render(<NotesStatsRow {...base} credits={null} />);
    expect(screen.getByText("No allowance yet")).toBeInTheDocument();
  });
});
