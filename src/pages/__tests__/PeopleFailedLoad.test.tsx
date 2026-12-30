import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";

// When the people could not be loaded the page said so, and in the same
// breath "0 of 0 people" and "No people yet", which are claims about the data.

const treeProps = vi.hoisted(() => ({ last: null as any }));
const peopleState = vi.hoisted(() => ({ value: null as any }));
const idle = { mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false };

vi.mock("@/hooks/usePeople", () => ({
  usePeople: () => peopleState.value,
  usePinnedPeople: () => ({ data: [] }),
  usePerson: () => ({ data: undefined }),
  useCreatePerson: () => idle,
  useToggleFavoritePerson: () => idle,
  useDeletePerson: () => idle,
}));
vi.mock("@/hooks/useGroups", () => ({
  useGroups: () => ({ data: [] }), useCreateGroup: () => idle, useUpdateGroup: () => idle, useArchiveGroup: () => idle, useRestoreGroup: () => idle,
}));
vi.mock("@/hooks/useGroupMemberships", () => ({
  useAllMemberships: () => ({ data: [] }), useAddMembership: () => idle, useRemoveMembership: () => idle,
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/components/people/PeopleTree", () => ({ PeopleTree: (props: any) => { treeProps.last = props; return null; } }));
vi.mock("@/components/people/PersonDetail", () => ({ PersonDetail: () => null }));
vi.mock("@/components/people/MergePersonDialog", () => ({ MergePersonDialog: () => null }));
vi.mock("@/components/SEOHead", () => ({ SEOHead: () => null }));

import People from "@/pages/People";

describe("People page when the load fails", () => {
  it("does not claim 0 of 0 people, and keeps the tree from saying 'No people yet'", () => {
    peopleState.value = { data: [], total: 0, isError: true, isPending: false, isFetching: false, refetch: vi.fn(), hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() };
    render(<MemoryRouter><People /></MemoryRouter>);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load people.");
    expect(screen.queryByText(/0 of 0/)).toBeNull();
    expect(treeProps.last.loading).toBe(true);
  });

  it("still shows the count when the load worked", () => {
    peopleState.value = { data: [], total: 0, isError: false, isPending: false, isFetching: false, refetch: vi.fn(), hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() };
    render(<MemoryRouter><People /></MemoryRouter>);
    expect(screen.getByText("0 of 0 people")).toBeInTheDocument();
    expect(treeProps.last.loading).toBe(false);
  });
});
