import { describe, expect, it, vi } from "vitest";
import { PERSON_LEFTOVERS, removePersonLeftovers, type Deleter } from "./person-leftovers";

function fakeClient(failTable?: string) {
  const calls: string[] = [];
  const client: Deleter = {
    from: (table: string) => ({
      delete: () => {
        const filters: string[] = [];
        const q: ReturnType<ReturnType<Deleter["from"]>["delete"]> = {
          eq: (c: string, v: string) => {
            filters.push(`${c}=${v}`);
            return q;
          },
          then: ((res: (v: { error: unknown }) => unknown) => {
            calls.push(`${table}:${filters.join("&")}`);
            return Promise.resolve(res({ error: table === failTable ? { message: "permission denied for table" } : null }));
          }) as PromiseLike<{ error: unknown }>["then"],
        };
        return q;
      },
    }),
  };
  return { client, calls };
}

describe("removePersonLeftovers", () => {
  it("clears every table that joins to a person by a plain id", async () => {
    const { client, calls } = fakeClient();
    await expect(removePersonLeftovers(client, "p1")).resolves.toEqual([]);
    expect(calls).toEqual([
      "person_documents:person_id=p1",
      "conversation_messages:person_id=p1",
      "moment_participants:person_id=p1",
      "review_queue:target_entity_id=p1&status=pending",
    ]);
  });

  it("keeps going when one table refuses, and says which", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { client, calls } = fakeClient("conversation_messages");
    await expect(removePersonLeftovers(client, "p1")).resolves.toEqual(["conversation_messages"]);
    expect(calls).toHaveLength(PERSON_LEFTOVERS.length);
    warn.mockRestore();
  });
});
