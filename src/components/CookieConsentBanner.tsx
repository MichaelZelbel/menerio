import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Cookie } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { CONSENT_EVENT, CONSENT_KEY, readConsent, saveConsent, type Consent } from "@/lib/consent";

// Two equal choices on the first screen, and nothing optional runs before one is
// made: the gate in <head> (src/lib/consent.ts) holds the host's statistics until
// "Accept all". "Cookie settings" in the footer reopens this banner.
export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!readConsent()) setVisible(true);
    const reopen = () => setVisible(true);
    // a choice made in another tab of this site closes the banner here too
    const synced = (e: StorageEvent) => {
      if (e.key === CONSENT_KEY) setVisible(!readConsent());
    };
    window.addEventListener(CONSENT_EVENT, reopen);
    window.addEventListener("storage", synced);
    return () => {
      window.removeEventListener(CONSENT_EVENT, reopen);
      window.removeEventListener("storage", synced);
    };
  }, []);

  // The banner is fixed, so it would sit on top of whatever is at the bottom of
  // the page (the Sign In button on a phone) and the page could not scroll
  // clear of it. While it is open, the page gets the same room at its foot.
  useEffect(() => {
    if (!visible) return;
    const box = boxRef.current;
    if (!box) return;
    const body = document.body;
    const before = body.style.paddingBottom;
    const apply = () => {
      body.style.paddingBottom = `${Math.ceil(box.getBoundingClientRect().height)}px`;
    };
    apply();
    const watcher = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(apply);
    watcher?.observe(box);
    window.addEventListener("resize", apply);
    return () => {
      watcher?.disconnect();
      window.removeEventListener("resize", apply);
      if (before) body.style.paddingBottom = before;
      else body.style.removeProperty("padding-bottom");
    };
  }, [visible]);

  const choose = (choice: Consent) => {
    saveConsent(choice);
    setVisible(false);
  };

  if (!visible) return null;

  // Cherishly keeps its original playful banner (ported 1:1 from the old
  // app), with the same two equal choices.
  if (BRAND.id === "cherishly") {
    return (
      <div ref={boxRef} role="dialog" aria-live="polite" aria-label="Cookie choice" className="fixed bottom-0 left-0 right-0 z-50 animate-fade-in">
        <div className="max-w-3xl mx-auto px-2 pb-2 sm:px-4 sm:pb-4">
          <div
            className="bg-background/70 backdrop-blur-xl rounded-lg shadow-sm border border-border/20 px-4 py-2.5"
            style={{ backdropFilter: "blur(10px)" }}
          >
            <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4">
              <p className="text-xs sm:text-sm text-foreground/90 text-center sm:text-left flex-1">
                A few cookies keep this site running. With "Accept all" we also count your visit. 💗{" "}
                <a href="/cookies" className="underline">Details</a>
              </p>
              <div className="flex gap-2 shrink-0">
                <Button size="sm" onClick={() => choose("essential")} className="h-8 px-3 text-xs">
                  Just the essentials
                </Button>
                <Button size="sm" onClick={() => choose("all")} className="h-8 px-3 text-xs">
                  Accept all
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={boxRef} role="dialog" aria-live="polite" aria-label="Cookie choice" className="fixed bottom-0 left-0 right-0 z-50 p-2 animate-fade-in sm:p-4">
      <div className="container px-0 sm:px-4">
        <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 shadow-xl sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5">
          <div className="flex items-start gap-3 sm:items-center">
            <Cookie className="hidden h-5 w-5 shrink-0 text-primary sm:block" />
            <p className="text-xs text-muted-foreground sm:text-sm">
              A few cookies keep this site working. With "Accept all" we also
              count your visit, so we know which pages people read. No ads, nothing sold. Details
              in our <a href="/cookies" className="text-primary hover:underline">Cookie Policy</a>.
            </p>
          </div>
          <div className="flex shrink-0 gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
            <Button size="sm" onClick={() => choose("essential")}>
              Just the essentials
            </Button>
            <Button size="sm" onClick={() => choose("all")}>
              Accept all
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
