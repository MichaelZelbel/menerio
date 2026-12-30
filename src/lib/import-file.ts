/**
 * Checks for a text file chosen in Settings > Import, kept apart from the
 * screen so that each answer a person can get is tested.
 */

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;

export const NOTHING_TO_IMPORT_MESSAGE =
  "Nothing to import. The text is empty or every line is too short to become a note.";

/** The reason a chosen file cannot be imported, or null when it can. */
export function importFileProblem(file: { name: string; size: number }): { title: string; description: string } | null {
  // Case does not matter: "NOTES.MD" from a phone or an old export is a Markdown file.
  if (!/\.(txt|md)$/i.test(file.name)) {
    return { title: "Invalid file", description: "Only .txt and .md files are supported." };
  }
  if (file.size === 0) {
    return { title: "Empty file", description: "This file has no text in it, so there is nothing to import." };
  }
  if (file.size > IMPORT_MAX_BYTES) {
    return { title: "File too large", description: "Maximum 5MB." };
  }
  return null;
}
