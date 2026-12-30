import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "../dialog";
import { resetBackClosesDialog } from "@/lib/back-closes-dialog";

// On a phone the back button left the page and threw away what was typed in an
// open dialog. Back now closes the dialog first.

const Controlled = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>open it</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent><DialogTitle>Title</DialogTitle><DialogDescription>d</DialogDescription><input aria-label="typed" /></DialogContent>
      </Dialog>
    </>
  );
};

const Uncontrolled = () => (
  <Dialog>
    <DialogTrigger>open me</DialogTrigger>
    <DialogContent><DialogTitle>Title</DialogTitle><DialogDescription>d</DialogDescription></DialogContent>
  </Dialog>
);

afterEach(() => {
  cleanup();
  resetBackClosesDialog();
});

const back = async () => { await act(async () => { window.history.back(); await new Promise((r) => setTimeout(r, 30)); }); };

describe("the back button and a dialog", () => {
  it("closes a controlled dialog and stays on the page", async () => {
    window.history.replaceState({}, "", "/page");
    render(<Controlled />);
    fireEvent.click(screen.getByText("open it"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await back();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.pathname).toBe("/page");
  });

  it("closes an uncontrolled dialog the same way", async () => {
    window.history.replaceState({}, "", "/page");
    render(<Uncontrolled />);
    fireEvent.click(screen.getByText("open me"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await back();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("takes its history entry off again when closed with Escape, so back still leaves the page once", async () => {
    window.history.replaceState({}, "", "/page");
    const before = window.history.length;
    render(<Controlled />);
    fireEvent.click(screen.getByText("open it"));
    await screen.findByRole("dialog");
    expect(window.history.state?.__dialog).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(window.history.state?.__dialog).toBeUndefined();
    expect(window.history.length).toBeGreaterThanOrEqual(before);
  });
});
