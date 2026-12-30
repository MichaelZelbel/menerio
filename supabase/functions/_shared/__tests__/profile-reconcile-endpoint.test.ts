// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fakeClient, loadFunction, type Row } from "./entrypoint-harness";

/**
 * The sweep that runs over every account every two hours and folds a contact
 * that is really the owner into the owner, then deletes it.
 */
const USER = "00000000-0000-4000-8000-000000000001";
const ENV = { SUPABASE_URL: "https://synthetic.invalid", SUPABASE_SERVICE_ROLE_KEY: "service-key", SUPABASE_ANON_KEY: "anon" };

async function sweep(displayName: string, aliases: string[], names: string[]) {
  const tables: Record<string, Row[]> = {
    profiles: [{ id: USER, display_name: displayName }],
    user_self_aliases: aliases.map((alias) => ({ user_id: USER, alias })),
    contacts: names.map((name, i) => ({ id: `c${i}`, user_id: USER, name, merged_into: null, ai_visibility: "visible", is_sensitive: false })),
  };
  const fake = fakeClient({ tables, user: { id: USER }, rpcs: { fold_contact_into_self: () => ({ data: "folded", error: null }) } });
  const running: Promise<unknown>[] = [];
  const handler = await loadFunction("profile-reconcile", fake.client, ENV, { globals: { EdgeRuntime: { waitUntil: (p: Promise<unknown>) => running.push(p) } } });
  await handler(new Request("https://synthetic.invalid/profile-reconcile", { method: "POST", headers: { Authorization: "Bearer user-token" }, body: "{}" }));
  await Promise.all(running);
  expect(tables.profile_reconcile_runs[0]).toMatchObject({ status: "completed" });
  return tables.contacts.map((c) => c.name);
}

describe("profile-reconcile", () => {
  it("keeps a friend who shares the owner's first name", async () => {
    expect(await sweep("Michael", [], ["Michael", "Anna"])).toEqual(["Michael", "Anna"]);
    expect(await sweep("Michael", ["Mike"], ["Mike"])).toEqual(["Mike"]);
  });

  it("still folds the owner's own full name, from the display name or an alias", async () => {
    expect(await sweep("Michael Berg", ["Mike Berg"], ["michael berg", "Mike Berg", "Michael"])).toEqual(["Michael"]);
  });
});
