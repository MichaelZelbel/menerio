import { useEffect, useRef } from "react";

/**
 * The back button (a phone's most of all) closes the dialog that is open
 * instead of leaving the page, where whatever was typed in it is lost.
 *
 * An open dialog adds one history entry of the same address. Back removes that
 * entry and closes the top dialog. When the dialog closes any other way (its
 * cross, Escape, Save) its entry is taken off again, if nothing was opened on
 * top of it in the meantime.
 */
type Open = { id: number; close: () => void };

const stack: Open[] = [];
let nextId = 1;
let ignore = 0;
let listening = false;

function onPop() {
  if (ignore > 0) {
    ignore -= 1;
    return;
  }
  const top = stack.pop();
  top?.close();
}

function listen() {
  if (listening || typeof window === "undefined") return;
  window.addEventListener("popstate", onPop);
  listening = true;
}

export function useBackClosesDialog(open: boolean, close: () => void): void {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    listen();
    const entry: Open = { id: nextId++, close: () => closeRef.current() };
    stack.push(entry);
    try {
      window.history.pushState({ ...(window.history.state ?? {}), __dialog: entry.id }, "");
    } catch {
      stack.splice(stack.indexOf(entry), 1);
      return;
    }
    return () => {
      const at = stack.indexOf(entry);
      if (at === -1) return; // back already took it off
      stack.splice(at, 1);
      if (window.history.state?.__dialog === entry.id) {
        ignore += 1;
        window.history.back();
      }
    };
  }, [open]);
}

/** Test helper: forget everything. */
export function resetBackClosesDialog(): void {
  stack.length = 0;
  ignore = 0;
}
