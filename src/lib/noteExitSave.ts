import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/integrations/supabase/client";

// When a tab is closed, reloaded or left for another address, the browser cancels
// every request that is still being prepared, so the last words typed in the
// 800 ms before that never reached the server. A request marked `keepalive`
// outlives the page. It cannot wait for the session lookup the normal client does
// first, so the access token is kept here, up to date, and read without waiting.

// A keepalive request may carry at most 64 KiB in all, headers included.
const KEEPALIVE_BODY_LIMIT = 60_000;

let accessToken: string | null = null;
let tracking = false;

export function trackAccessToken(): void {
  if (tracking) return;
  tracking = true;
  void supabase.auth.getSession().then(({ data }) => {
    accessToken ??= data.session?.access_token ?? null;
  }, () => {});
  supabase.auth.onAuthStateChange((_event, session) => {
    accessToken = session?.access_token ?? null;
  });
}

/** Sends the unsaved words of a note so that they survive the page going away.
 *  Returns false when nothing was sent (no session, or too much text for this
 *  kind of request); the normal save path still runs in that case. */
export function saveNoteOnExit(noteId: string, updates: { content?: string; title?: string }): boolean {
  if (!accessToken || (updates.content === undefined && updates.title === undefined)) return false;
  const body = JSON.stringify(updates);
  if (new TextEncoder().encode(body).length > KEEPALIVE_BODY_LIMIT) return false;
  try {
    void fetch(`${SUPABASE_URL}/rest/v1/notes?id=eq.${encodeURIComponent(noteId)}`, {
      method: "PATCH",
      keepalive: true,
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body,
    }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}
