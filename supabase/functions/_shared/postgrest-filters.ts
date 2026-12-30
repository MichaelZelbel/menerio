/**
 * Helpers for safely embedding user input into PostgREST filters.
 *
 * This is the edge-function twin of `src/lib/postgrest.ts`. The two cannot be
 * one file: the frontend builds through Vite with `@/` aliases, and the edge
 * functions are Deno modules resolved by relative URL. Keep them in step — if
 * you change one, change the other and both test files.
 *
 * Two distinct hazards:
 *  1. LIKE/ILIKE wildcards — `%` and `_` in user text are pattern
 *     metacharacters. escapeLike() makes them match literally (PostgreSQL uses
 *     `\` as the LIKE escape character by default).
 *  2. The `.or()` / `.and()` filter *grammar* — `,` separates conditions and
 *     `(` `)` group them, so a value containing those breaks parsing. A search
 *     for "Smith, John" became two conditions and returned a 400.
 *
 * The two compose correctly for an ILIKE inside an `.or()`: escapeLike() first
 * (adds `\` before wildcards), then pgOrValue() quotes and escapes the `\`
 * again — PostgREST unquotes one layer, then LIKE consumes the other.
 */

/** Escape LIKE/ILIKE wildcards so user input matches literally within a pattern. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Quote a value for safe embedding inside a PostgREST `.or()`/`.and()` filter
 * string. Wrapping in double quotes lets the value contain `,` `.` `:` `(` `)`
 * and spaces; internal backslashes and double quotes are escaped.
 */
export function pgOrValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/** Build a safe `column.ilike.<quoted>` fragment matching text that CONTAINS `q`. */
export function ilikeContains(column: string, q: string): string {
  return `${column}.ilike.${pgOrValue(`%${escapeLike(q)}%`)}`;
}

/**
 * Join `ilikeContains` fragments for several columns into one `.or()` argument.
 * The comma here is the filter grammar's separator, which is exactly why the
 * values either side of it have to be quoted first.
 */
export function ilikeAnyColumn(columns: string[], q: string): string {
  return columns.map((c) => ilikeContains(c, q)).join(",");
}

/** The separate words of a search, at most eight, without repeats. */
function searchWords(q: string): string[] {
  return [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);
}

/**
 * Text search the way a person expects it: rows holding the exact text first,
 * then rows holding all of its words in any order and column.
 *
 * Only the first half existed. "Budget Bertil" found nothing although both
 * words stood in the note, and the searches that have no meaning-based half
 * (Lexicon, moments, any search without AI credit) missed almost everything
 * asked for with more than one word.
 *
 * `run` builds the query around the filters it is given and must select `key`.
 * The second query is only sent when the exact text left room.
 */
export async function textSearch<R extends Record<string, unknown>>(
  columns: string[],
  q: string,
  limit: number,
  // deno-lint-ignore no-explicit-any -- the Supabase builder's generics do not survive a callback
  run: (where: (query: any) => any) => PromiseLike<{ data: R[] | null; error: { message: string } | null }>,
  key: keyof R & string = "id",
): Promise<{ data: R[]; error: { message: string } | null }> {
  const exact = await run((query) => query.or(ilikeAnyColumn(columns, q)));
  if (exact.error) return { data: [], error: exact.error };
  const rows = exact.data ?? [];
  const words = searchWords(q);
  if (words.length < 2 || rows.length >= limit) return { data: rows, error: null };
  const loose = await run((query) => words.reduce((acc, word) => acc.or(ilikeAnyColumn(columns, word)), query));
  if (loose.error) return { data: rows, error: null };
  const seen = new Set(rows.map((r) => r[key]));
  return { data: [...rows, ...(loose.data ?? []).filter((r) => !seen.has(r[key]))].slice(0, limit), error: null };
}
