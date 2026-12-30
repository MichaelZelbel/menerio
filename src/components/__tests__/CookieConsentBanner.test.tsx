import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CookieConsentBanner } from "../CookieConsentBanner";
import { CONSENT_KEY } from "@/lib/consent";

// jsdom has no layout, so the banner reports a height we choose.
let height = 120;
let observed: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  document.body.style.paddingBottom = "";
  height = 120;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ height, width: 300, top: 0, left: 0, right: 300, bottom: height, x: 0, y: 0, toJSON() {} }) as DOMRect,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(cb: () => void) {
        observed = cb;
      }
      observe() {}
      disconnect() {
        observed = null;
      }
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("CookieConsentBanner", () => {
  it("leaves room at the foot of the page while it is open, so nothing stays under it", () => {
    render(<CookieConsentBanner />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(document.body.style.paddingBottom).toBe("120px");
    height = 90;
    act(() => observed?.());
    expect(document.body.style.paddingBottom).toBe("90px");
  });

  it("gives the room back once a choice is made, and stores the choice as before", () => {
    render(<CookieConsentBanner />);
    fireEvent.click(screen.getByText("Just the essentials"));
    expect(document.body.style.paddingBottom).toBe("");
    expect(localStorage.getItem(CONSENT_KEY)).toBe("essential");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("adds nothing when a choice was already made", () => {
    localStorage.setItem(CONSENT_KEY, "all");
    render(<CookieConsentBanner />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.paddingBottom).toBe("");
  });
});
