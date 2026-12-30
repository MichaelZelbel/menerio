/**
 * Is this note about someone the owner marked sensitive?
 *
 * The app promises that everything linked to such a person stays out of all AI
 * features. The link (`metadata.matched_people`) is written while the note is
 * processed, so a new note has none yet: its text went to the model first and
 * was linked afterwards. This reads the names in the text before any model does.
 *
 * Which people count, and the owner's switch for it, is decided in the database
 * (`ai_sensitive_people`, the same source as the `ai_readable` column).
 *
 * No Deno APIs, so the Node test runner can import this directly.
 */

// deno-lint-ignore no-explicit-any
type Db = any;

export interface NamedPerson { id: string; name: string; aliases?: string[] | null }
export interface PersonMatch { name: string; contact_id: string; canonical_name: string }

/** The first of `names` that stands in `text` as a whole word or a [[link]], or null. */
export function nameInText(names: Array<string | null | undefined>, text: string): string | null {
  const lower = text.toLowerCase();
  const links = new Set(Array.from(text.matchAll(/\[\[([^\]|]+?)(?:\|[^\]]+)?\]\]/g), (m) => m[1].trim().toLowerCase()));
  for (const name of names) {
    const wanted = (name ?? "").trim().toLowerCase();
    if (!wanted) continue;
    if (links.has(wanted)) return name!;
    // Letters of every alphabet: with a-z only, "Ann" was found in "Annê".
    const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(lower)) return name!;
  }
  return null;
}

/** Fails closed: an unread error must not read as "nobody is sensitive". */
export async function loadSensitivePeople(db: Db, userId: string): Promise<NamedPerson[]> {
  const { data, error } = await db.rpc("ai_sensitive_people", { _user_id: userId });
  if (error) throw new Error(`Could not load who is sensitive: ${error.message ?? "error"}`);
  return Array.isArray(data) ? data as NamedPerson[] : [];
}

/**
 * The sensitive people this text is about: named in full or by an alias, or
 * linked to the note earlier by a shorter name that is still in the text.
 */
export function sensitivePeopleIn(people: NamedPerson[], text: string, earlier?: unknown): PersonMatch[] {
  const links = Array.isArray(earlier) ? earlier as Array<{ name?: unknown; contact_id?: unknown } | null> : [];
  const found: PersonMatch[] = [];
  for (const person of people) {
    const before = links.filter((l) => l?.contact_id === person.id && typeof l.name === "string").map((l) => l!.name as string);
    const hit = nameInText([person.name, ...(person.aliases ?? []), ...before], text);
    if (hit) found.push({ name: hit, contact_id: person.id, canonical_name: person.name });
  }
  return found;
}
