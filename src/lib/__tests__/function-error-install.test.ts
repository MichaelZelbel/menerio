import { describe, it, expect } from "vitest";
import { installFunctionsOwnSentence } from "../function-error-install";
import { userErrorMessage, OUT_OF_CREDITS_MESSAGE } from "../function-error";

// The library says "Edge Function returned a non-2xx status code" for every
// refused call. Screens that show error.message turned out-of-credits and
// hidden-from-AI answers into "Please try again."

const httpError = (status: number, body: unknown) => {
  const e: any = new Error("Edge Function returned a non-2xx status code");
  e.name = "FunctionsHttpError";
  e.context = new Response(JSON.stringify(body), { status });
  return e;
};

class FakeClient {
  next: unknown = null;
  get functions() {
    const next = this.next;
    return { invoke: async () => ({ data: null, error: next }) };
  }
}

const call = async (error: unknown) => {
  const client = new FakeClient();
  installFunctionsOwnSentence(client);
  client.next = error;
  return (await (client as any).functions.invoke("x")).error;
};

describe("a refused function call carries its own sentence", () => {
  it("out of credits", async () => {
    const err = await call(httpError(402, { error: "Insufficient AI credits", code: "INSUFFICIENT_CREDITS" }));
    expect(userErrorMessage(err, "Please try again.")).toBe(OUT_OF_CREDITS_MESSAGE);
  });

  it("a note hidden from AI", async () => {
    const err = await call(httpError(403, { error: "This note is hidden from AI, or about a person marked sensitive, so the chat cannot read it.", code: "NOTE_HIDDEN_FROM_AI" }));
    expect(userErrorMessage(err, "Please try again.")).toMatch(/hidden from AI/);
  });

  it("a person hidden from AI", async () => {
    const err = await call(httpError(403, { error: "This person is hidden from AI, so no next step is suggested.", code: "PERSON_HIDDEN_FROM_AI" }));
    expect(userErrorMessage(err, "Please try again.")).toBe("This person is hidden from AI, so no next step is suggested.");
  });

  it("any other failure keeps its message", async () => {
    const err = await call(httpError(500, { error: "Internal error" }));
    expect(err.message).toBe("Edge Function returned a non-2xx status code");
    expect(userErrorMessage(err, "Please try again.")).toBe("Please try again.");
  });

  it("a network error is left alone", async () => {
    const e: any = new Error("Failed to send a request to the Edge Function");
    e.name = "FunctionsFetchError";
    expect((await call(e)).message).toBe("Failed to send a request to the Edge Function");
  });
});
