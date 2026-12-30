import { describe, expect, it } from "vitest";
import {
  OFFLINE_MESSAGE,
  OUT_OF_CREDITS_MESSAGE,
  actionErrorMessage,
  dbErrorMessage,
  functionErrorMessage,
  isNetworkError,
  userErrorMessage,
  readFunctionError,
} from "../function-error";

// What supabase-js hands back for a non-2xx function answer.
function httpError(status: number, body: unknown) {
  const err = new Error("Edge Function returned a non-2xx status code") as Error & { context: Response };
  err.name = "FunctionsHttpError";
  err.context = new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  return err;
}

describe("function-error", () => {
  it("reads the status, code and message a function sent", async () => {
    const details = await readFunctionError(httpError(402, { error: "Insufficient AI credits", code: "INSUFFICIENT_CREDITS" }));
    expect(details).toMatchObject({ status: 402, code: "INSUFFICIENT_CREDITS", message: "Insufficient AI credits" });
  });

  it("leaves the body readable for a caller that reads it afterwards", async () => {
    const err = httpError(403, { error: "Invalid password" });
    await readFunctionError(err);
    expect(await err.context.json()).toEqual({ error: "Invalid password" });
  });

  it("names an empty allowance instead of the generic non-2xx text", async () => {
    expect(await functionErrorMessage(httpError(402, { error: "Insufficient AI credits" }), "fallback")).toBe(OUT_OF_CREDITS_MESSAGE);
  });

  it("shows a function's own sentence, such as a wrong password", async () => {
    expect(await functionErrorMessage(httpError(403, { error: "Invalid password" }), "fallback")).toBe("Invalid password");
  });

  it("never shows database or runtime internals", async () => {
    const err = httpError(500, { error: 'new row for relation "user_mcp_servers" violates check constraint "user_mcp_servers_name_length"' });
    expect(await functionErrorMessage(err, "Could not save the server.")).toBe("Could not save the server.");
    expect(await functionErrorMessage(new Error("Edge Function returned a non-2xx status code"), "Could not load.")).toBe("Could not load.");
  });

  it("says the server could not be reached when there was no answer", async () => {
    const offline = new Error("Failed to send a request to the Edge Function");
    offline.name = "FunctionsFetchError";
    expect(isNetworkError(offline)).toBe(true);
    expect(await functionErrorMessage(offline, "fallback")).toBe(OFFLINE_MESSAGE);
    expect(dbErrorMessage(new TypeError("Failed to fetch"), "fallback")).toBe(OFFLINE_MESSAGE);
  });

  it("uses the fallback for database errors", () => {
    expect(dbErrorMessage({ message: "JWT expired", code: "PGRST301" }, "Could not save.")).toBe("Could not save.");
  });
});

describe("actionErrorMessage", () => {
  it("never prints a database answer as [object Object]", () => {
    const fromDatabase = { code: "500", message: "boom", details: null };
    expect(actionErrorMessage(fromDatabase, "creating the note")).toBe("Something went wrong while creating the note. Please try again.");
  });
  it("keeps the sentence of an Error and names a network failure", () => {
    expect(actionErrorMessage(new Error("A folder with this name exists"), "creating the folder")).toBe("A folder with this name exists");
    expect(actionErrorMessage(new TypeError("Failed to fetch"), "creating the note")).toContain("reach the server");
  });
});

describe("userErrorMessage", () => {
  const fallback = "Could not save. Please try again.";

  it("shows our own plain sentences", () => {
    expect(userErrorMessage(new Error("A value is required"), fallback)).toBe("A value is required");
    expect(userErrorMessage(new Error("The start has to be before the day it ended (2026-01-02)."), fallback)).toBe(
      "The start has to be before the day it ended (2026-01-02).",
    );
  });

  it("never shows what the database said", () => {
    const rows = [
      { message: 'new row for relation "contacts" violates check constraint "contacts_name_check"', code: "23514", details: null, hint: null },
      { message: "permission denied for table person_documents", code: "42501" },
      { message: 'duplicate key value violates unique constraint "contacts_pkey"' },
      { message: 'Could not find the "foo" column of "notes" in the schema cache' },
      { message: "JWT expired" },
      { message: "invalid input syntax for type uuid: \"abc\"" },
      { message: "Edge Function returned a non-2xx status code" },
    ];
    for (const row of rows) expect(userErrorMessage(row, fallback)).toBe(fallback);
  });

  it("uses the fallback for anything that is not an error with text", () => {
    expect(userErrorMessage(null, fallback)).toBe(fallback);
    expect(userErrorMessage("boom", fallback)).toBe(fallback);
    expect(userErrorMessage(new Error(""), fallback)).toBe(fallback);
    expect(userErrorMessage(new Error("x".repeat(300)), fallback)).toBe(fallback);
  });

  it("says offline when there was no connection", () => {
    expect(userErrorMessage(new TypeError("Failed to fetch"), fallback)).toBe(OFFLINE_MESSAGE);
  });
});
