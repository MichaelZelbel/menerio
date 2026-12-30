import { OUT_OF_CREDITS_MESSAGE, isOutOfCredits, readFunctionError } from "@/lib/function-error";

/**
 * Many screens show `error.message` (or hand it to `userErrorMessage`) when a
 * function call fails. For a refused call that message is always "Edge Function
 * returned a non-2xx status code", which is thrown away as unreadable, so the
 * person saw "Please try again." for answers that mean something else and
 * cannot be cured by trying again: out of credits, or a note or person that is
 * hidden from AI.
 *
 * This puts the real sentence into the error's message, for those two cases
 * only. Everything else keeps its message, so no screen changes its behaviour
 * for any other failure.
 */
const HIDDEN_TEXT = /hidden from AI|marked sensitive/i;

export async function putFunctionsOwnSentence(error: unknown): Promise<void> {
  if (!error || typeof error !== "object") return;
  const e = error as { message?: string; name?: string };
  if (e.name !== "FunctionsHttpError") return;
  const details = await readFunctionError(error);
  let sentence: string | null = null;
  if (isOutOfCredits(details)) sentence = OUT_OF_CREDITS_MESSAGE;
  else if (
    (details.status === 400 || details.status === 403) &&
    details.message &&
    details.message.length <= 200 &&
    (HIDDEN_TEXT.test(details.message) || (details.code ?? "").endsWith("_HIDDEN_FROM_AI"))
  ) sentence = details.message;
  if (!sentence) return;
  try {
    e.message = sentence;
  } catch {
    /* read-only: leave it */
  }
}

type FunctionsLike = { invoke: (...args: any[]) => Promise<{ data: unknown; error: unknown }> };

/** `client.functions` builds a new object on every read, so the read is wrapped. */
export function installFunctionsOwnSentence(client: object): void {
  const read = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(client), "functions")?.get;
  if (!read) return;
  Object.defineProperty(client, "functions", {
    configurable: true,
    get() {
      const functions = read.call(this) as FunctionsLike;
      const invoke = functions.invoke.bind(functions);
      functions.invoke = async (...args: any[]) => {
        const result = await invoke(...args);
        if (result?.error) await putFunctionsOwnSentence(result.error);
        return result;
      };
      return functions;
    },
  });
}
