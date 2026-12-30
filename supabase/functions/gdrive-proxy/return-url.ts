// Where Google may send a Drive authorization code: the app's own callback
// page, on a site that serves the app. Pure, so vitest can import it.

const APP_HOSTS = new Set(["menerio.com", "www.menerio.com", "cherishly.ai", "www.cherishly.ai"]);
// This project on Lovable: its published site and its editor previews. Not any
// address there: everybody can publish a page of their own on lovable.app, and
// one with this path would have been sent the code of whoever opened its link.
const PROJECT_HOST = /^(menerio|preview--menerio|(id-preview(-[0-9a-f]+)?--)?d90589e3-d781-4fdd-bcab-2f98807b83a6)\.(lovable\.app|lovableproject\.com)$/;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function isAllowedReturnUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (url.pathname !== "/gdrive-callback") return false;
  const host = url.hostname.toLowerCase();
  if (url.protocol === "http:") return LOCAL_HOSTS.has(host);
  if (url.protocol !== "https:") return false;
  return APP_HOSTS.has(host) || PROJECT_HOST.test(host) || LOCAL_HOSTS.has(host);
}
